/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ModelMessage, StepResult, ToolSet } from 'ai';
import type { CompactionStepOutput, Usage } from '@chamvi/core-kit';
import { DEFAULT_CONTEXT_KEEP_RECENT, DEFAULT_CONTEXT_THRESHOLD_PERCENT } from '../../../agent/constants.ts';
import { rewrittenAt } from '../../../checkpoint/helpers.ts';
import { IncompleteResponseError } from '../../../errors/index.ts';
import { toLanguageModel } from '../../../model/asserts.ts';
import { resolveContextWindow } from '../../../model/module.ts';
import { hasAnthropicReasoning, isAnthropicModel } from '../../../model/provider.ts';
import { retainedToolNames } from '../../../tool/helpers.ts';
import { toRunError } from '../helpers/index.ts';
import type { RunExecution } from '../run/module.ts';
import { splitCompactionTranscript, triggerMessageOf } from './boundary.ts';
import {
    COMPACTION_GROWTH_PERCENT,
    COMPACTION_SUMMARY_MIN_INPUT_TOKENS,
    COMPACTION_SUMMARY_MIN_WINDOW_PERCENT,
} from './constants.ts';
import { estimateMessageTokens } from './estimate.ts';
import { withoutReasoning } from './reasoning.ts';
import { isSummaryMessage, summarizeTranscript, toSummaryMessage } from './summary.ts';
import { trimToolResults } from './trim.ts';
import type { CompactionPass, CompactionSettings } from './types.ts';

/**
 * Keeps one execution's stored messages inside the model's context window
 * (internal). It rewrites what the engine stores (`initial` and
 * `responseMessages`), never the SDK's hydrated copy, and records each
 * compaction as a step.
 */
export class ExecutionCompaction {
    protected readonly execution: RunExecution;

    protected readonly settings: CompactionSettings;

    /** The estimate the run's last compaction left, a failed attempt's too; the next one waits until it grew. */
    protected estimateAtLastCompaction: number | undefined;

    constructor(execution: RunExecution, settings: CompactionSettings) {
        this.execution = execution;
        this.settings = settings;

        // across executions: a resume must not pay a failing summary again
        const last = execution.compactions.at(-1)?.output as CompactionStepOutput | undefined;

        // what fitted a larger (or unknown) window says nothing about this one: waiting for growth could overflow it
        if (last?.contextWindow !== undefined && last.contextWindow <= settings.contextWindow) {
            this.estimateAtLastCompaction = last.tokens.after;
        }
    }

    /** Called before a model call with the stream's steps so far; true when the execution's stored messages were rewritten. */
    async apply(steps: readonly Pick<StepResult<ToolSet>, 'usage' | 'response'>[]): Promise<boolean> {
        const { execution } = this;

        // nothing to compact yet: only the trigger and a (bounded) recall, and no checkpoint to replace
        if (execution.stepIndex === 0) {
            return false;
        }

        const before = this.estimate(steps.at(-1));

        if (!this.isDue(before)) {
            return false;
        }

        execution.signal.throwIfAborted();

        const startedAt = new Date(execution.ctx.clock.now());
        const pass = await this.compact(before);

        if (!pass) {
            return false;
        }

        const writes = this.write(pass, startedAt);

        // like the writes of a step end, they land whole before an abort settles the run
        execution.pendingStepEnd = writes.then(() => {}, () => {});

        return writes;
    }

    /** The input tokens of the next model call: the last reported ones plus what was added since, else all of it estimated. */
    protected estimate(last: Pick<StepResult<ToolSet>, 'usage' | 'response'> | undefined): number {
        if (last?.usage.inputTokens !== undefined) {
            return last.usage.inputTokens + estimateMessageTokens(last.response.messages);
        }

        const {
            configured,
            initial,
            responseMessages,
        } = this.execution;

        return estimateMessageTokens([...configured.instructions, ...configured.messages, ...initial, ...responseMessages]);
    }

    protected isDue(estimate: number): boolean {
        const { contextWindow } = this.settings;
        const last = this.estimateAtLastCompaction;

        return this.isOver(estimate) && (last === undefined || estimate >= last + COMPACTION_GROWTH_PERCENT * contextWindow);
    }

    protected isOver(estimate: number): boolean {
        return estimate >= this.settings.thresholdPercent * this.settings.contextWindow;
    }

    /** Runs the stages without writing; undefined when they change nothing and no summary failed. */
    protected async compact(before: number): Promise<CompactionPass | undefined> {
        const { execution, settings } = this;
        const stored = [...execution.initial, ...execution.responseMessages];
        const storedTokens = estimateMessageTokens(stored);
        const tokensWith = (tokens: number) => Math.max(0, before - storedTokens + tokens);
        const cut = trimToolResults(stored, settings);
        const changed = cut !== stored;
        const dropReasoning = settings.dropReasoning || hasAnthropicReasoning(stored);
        const rewritten = (messages: ModelMessage[]) => (dropReasoning ? withoutReasoning(messages) : messages);
        const trimmed = changed ? rewritten(cut) : stored;
        const trimmedTokens = estimateMessageTokens(trimmed);
        const trim: CompactionPass = {
            stage: 'trim',
            messages: trimmed,
            changed,
            counts: { before: stored.length, after: trimmed.length },
            tokens: { before, after: tokensWith(trimmedTokens) },
        };
        const trimOnly = changed ? trim : undefined;

        if (!this.isOver(trim.tokens.after)) {
            return trimOnly;
        }

        const {
            trigger,
            compactable,
            kept,
            tail,
        } = splitCompactionTranscript(trimmed, settings);

        const minimum = Math.min(COMPACTION_SUMMARY_MIN_INPUT_TOKENS, COMPACTION_SUMMARY_MIN_WINDOW_PERCENT * settings.contextWindow);

        // an earlier summary alone is nothing to summarize again; it still goes into the next one
        const fresh = compactable.filter((message) => !isSummaryMessage(message));

        if (estimateMessageTokens(fresh) < minimum) {
            return trimOnly;
        }

        let usage: Usage | undefined;

        try {
            const summary = await summarizeTranscript({
                model: settings.summaryModel,
                messages: compactable,
                task: triggerMessageOf(trimmed),
                signal: execution.signal,
                onUsage: (spent) => {
                    usage = spent;
                },
            });
            const messages = rewritten([...trigger, toSummaryMessage(summary.text), ...kept, ...tail]);
            const summarizedTokens = estimateMessageTokens(messages);

            // a small window can hold less to replace than the call may write
            if (summarizedTokens >= trimmedTokens) {
                throw new IncompleteResponseError('The summary is not smaller than the history it replaces.');
            }

            return {
                stage: 'summary',
                messages,
                changed: true,
                counts: { before: stored.length, after: messages.length },
                tokens: { before, after: tokensWith(summarizedTokens) },
                usage: summary.usage,
            };
        } catch (error) {
            if (execution.signal.aborted) {
                throw error;
            }

            return {
                ...trim,
                usage,
                error: toRunError(error),
            };
        }
    }

    /**
     * Usage, then the step, then the checkpoint: a crash before the last repeats the
     * compaction and leaves a second step, never a compaction without one. The
     * execution takes the messages only once they are stored.
     */
    protected async write(pass: CompactionPass, startedAt: Date): Promise<boolean> {
        const { execution } = this;
        const { ctx } = execution;

        if (pass.usage && !await this.writeUsage(pass.usage)) {
            return false;
        }

        // later than the checkpoint it replaces, so storedCompactions() can tell whether the replacement landed
        const finishedAt = rewrittenAt(execution.revision!, new Date(ctx.clock.now()));
        const output: CompactionStepOutput = {
            stage: pass.stage,
            messages: pass.counts,
            tokens: pass.tokens,
            contextWindow: this.settings.contextWindow,
            ...(pass.usage ? { usage: pass.usage } : {}),
        };
        const step = await execution.append({
            kind: 'compaction',
            name: pass.stage,
            output,
            ...(pass.error ? { error: pass.error } : {}),
            startedAt,
            finishedAt,
        });

        if (!step) {
            return false;
        }

        // replaces the checkpoint of the last completed step: index N keeps meaning "step N finished"
        if (pass.changed && !await execution.saveCheckpoint({
            stepIndex: execution.stepIndex - 1,
            messages: pass.messages,
            ...(execution.lastFinishReason !== undefined ? { finishReason: execution.lastFinishReason } : {}),
            createdAt: finishedAt,
        })) {
            return false;
        }

        if (pass.changed) {
            execution.initial = pass.messages;
            execution.responseMessages.length = 0;
        }

        this.estimateAtLastCompaction = pass.tokens.after;
        execution.stepStartedAt = new Date(ctx.clock.now());

        // a failed summary that changed nothing is only an appended step
        if (pass.changed) {
            ctx.onCompacted(step);
        }

        return pass.changed;
    }

    /** Adds what a summary call spent to the run's usage and to the tokens the budget check reads. */
    protected writeUsage(spent: Usage): Promise<boolean> {
        const { execution } = this;
        const { ctx, usage } = execution;

        return execution.guarded(async () => {
            usage.inputTokens += spent.inputTokens;
            usage.outputTokens += spent.outputTokens;
            execution.extraTokens += spent.inputTokens + spent.outputTokens;
            await ctx.update({ usage: { ...usage }, updatedAt: new Date(ctx.clock.now()) });
        }, { checkOwner: false });
    }
}

/**
 * The compaction of an execution whose model and tools are resolved;
 * undefined when the agent turned it off or no context window is known.
 * Throws InvalidAgentDefinitionError for a summary model that cannot resolve.
 */
export function createExecutionCompaction(execution: RunExecution, tools: ToolSet): ExecutionCompaction | undefined {
    const {
        agent,
        model,
        models,
    } = execution.ctx;
    const contextWindow = resolveContextWindow(agent, { model, models });

    if (contextWindow === undefined) {
        return undefined;
    }

    const context = agent.definition.context || {};

    return new ExecutionCompaction(execution, {
        contextWindow,
        thresholdPercent: context.thresholdPercent ?? DEFAULT_CONTEXT_THRESHOLD_PERCENT,
        keepRecent: context.keepRecent ?? DEFAULT_CONTEXT_KEEP_RECENT,
        summaryModel: context.summaryModel === undefined ?
            execution.model :
            toLanguageModel(context.summaryModel, models, agent.name),
        retained: retainedToolNames(tools),
        dropReasoning: isAnthropicModel(execution.model),
    });
}
