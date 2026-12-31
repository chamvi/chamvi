/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ValidationError } from '@chamvi/errors';
import type {
    LanguageModel,
    ModelMessage,
    StepResult,
    ToolSet,
} from 'ai';
import { RunStatus } from '@chamvi/core-kit';
import type {
    Budget,
    Checkpoint,
    Step,
    Usage,
} from '@chamvi/core-kit';
import { hydrateMessages } from '../../../artifact/helpers.ts';
import type { CheckpointRevision } from '../../../checkpoint/types.ts';
import type { ClockTimer } from '../../../clock/types.ts';
import { bindConversationRun } from '../../../conversation/context.ts';
import { bindRunSnapshot } from '../../../dispatch/helpers/index.ts';
import { ArtifactNotFoundError, InvalidAgentDefinitionError, LeaseLostError } from '../../../errors/index.ts';
import { assertStoredTranscript, splitInstructions } from '../../../message/helpers.ts';
import { toLanguageModel } from '../../../model/asserts.ts';
import type { RunContext } from '../../../run/types.ts';
import { bindRunUsage } from '../../../run/usage.ts';
import { bindTrust, markUntrusted } from '../../../trust/module.ts';
import { resolveBudget, timeoutSignal } from '../../budget.ts';
import {
    createExecutionCompaction,
    markStoredSummary,
    storedCompactions,
    withoutStoredMarkers,
} from '../compaction/index.ts';
import type { ExecutionCompaction } from '../compaction/index.ts';
import { CONVERSATION_SEND_GRACE_MS } from '../constants.ts';
import {
    assembleTools,
    createToolContext,
    initialMessage,
    pendingToolCalls,
    persistTaint,
    toRunError,
} from '../helpers/index.ts';
import { askForOutput, isOutputAsk } from '../output-ask/index.ts';
import { ExecutionPromptCache, resolveCacheBreakpoint } from '../prompt-cache/index.ts';
import type {
    CallSuspendRequest,
    ExecuteContext,
    ExecutionGate,
    PendingToolCall,
} from '../types.ts';
import { watchExecutionModel } from './model.ts';
import { replayPendingCalls } from './pending.ts';
import {
    holdsFinalAnswer,
    settleExecutionResult,
    settleStepLimit,
    settleStoredAnswer,
} from './settle.ts';
import { handleExecutionStepEnd } from './step.ts';
import { consumeExecutionStream } from './stream.ts';
import type { AssembledTools, ConfiguredInstructions } from './types.ts';

/**
 * One execution of a claimed, `running` run (internal). The locals its phases
 * share are fields: prepare the checkpoint and messages, build the tools,
 * replay the pending calls, consume the model stream (appending steps and
 * checkpoints), in another round after an overflow or a refused answer, settle the run.
 */
export class RunExecution {
    readonly ctx: ExecuteContext;

    readonly gate: ExecutionGate;

    readonly budget: Budget;

    checkpoint: Checkpoint | undefined;

    /** The checkpoint this execution read or stored last; undefined while the run holds none. */
    revision: CheckpointRevision | undefined;

    /** Stored form: file parts hold artifact markers; the model gets a hydrated copy. */
    initial: ModelMessage[] = [];

    prompt: ModelMessage[] = [];

    configured!: ConfiguredInstructions;

    usage!: Usage;

    stepIndex = 0;

    stepSeq = 0;

    /** Calls a suspended approve() left without a result: run before any model call. */
    pending: PendingToolCall[] = [];

    /** The step index this execution stops at. */
    stepLimit = 0;

    timeout: ReturnType<typeof timeoutSignal> | undefined;

    /** Aborted on every exit, so a stream left unread (e.g. a throw while consuming it) is cancelled. */
    local!: AbortController;

    signal!: AbortSignal;

    runContext!: RunContext;

    /** The calls approve() or waitForDispatch() suspended in this execution, in the order they suspended. */
    readonly suspended: CallSuspendRequest[] = [];

    /** While the pending calls run they belong to the checkpoint's step, later ones to the step being made. */
    replaying = false;

    /** The resolved model, its streams watched (see watchExecutionModel()). */
    model!: LanguageModel;

    /** What the last streamed model call failed with, as the provider gave it; undefined while it has not. */
    modelError: { error: unknown } | undefined;

    tools!: AssembledTools['tools'];

    activeTools: AssembledTools['activeTools'];

    toolsContext!: AssembledTools['toolsContext'];

    readonly responseMessages: ModelMessage[] = [];

    /** The compactions of earlier executions the checkpoint holds, in order. */
    compactions: Step[] = [];

    /** Undefined when the agent turned it off. */
    compaction: ExecutionCompaction | undefined;

    /** Undefined when the model gets no cache breakpoints. */
    promptCache: ExecutionPromptCache | undefined;

    /** The finish reason of the last completed step, kept by a checkpoint a compaction replaces. */
    lastFinishReason: string | undefined;

    /** AI SDK swallows onStepEnd errors; a fatal one is kept here and stops the loop. */
    fatal: { error: unknown } | undefined;

    /** Set once the run settles on abort; a still running stream must not write anymore. */
    abandoned = false;

    /** The step-end or compaction writes in flight; never rejects. An abort waits for them before settling. */
    pendingStepEnd: Promise<void> = Promise.resolve();

    stepStartedAt!: Date;

    /** The wait the last step suspended on (the first in call order); the loop stops on it. */
    paused: CallSuspendRequest | undefined;

    /**
     * Set when the provider's finish part arrived for the current step; without
     * it the AI SDK synthesizes a finish ('other') and never runs the step's tools.
     */
    modelCallEnded = false;

    /** The write of the pending call that finished last; an abort waits for it before settling. */
    pendingWrite: Promise<void> = Promise.resolve();

    constructor(ctx: ExecuteContext, gate: ExecutionGate) {
        this.ctx = ctx;
        this.gate = gate;
        this.budget = resolveBudget(ctx.agent, ctx.run.settings);
    }

    /** The steps the budget leaves. */
    get remainingSteps(): number {
        return this.stepLimit - this.stepIndex;
    }

    async run(): Promise<void> {
        this.open();

        try {
            if (!await this.prepare() || !await this.start()) {
                return;
            }

            if (this.pending.length > 0 && !await replayPendingCalls(this)) {
                return;
            }

            while (await this.runRound()) {
                this.startRound();
            }
        } finally {
            this.close();
        }
    }

    /** One stream of the model loop, to its end; false once the run settled or paused. */
    protected async runRound(): Promise<boolean> {
        const result = await consumeExecutionStream(this);

        if (!result) {
            return false;
        }

        if (result === 'overflow' || await askForOutput(this, result)) {
            return true;
        }

        this.close();
        await settleExecutionResult(this, result);

        return false;
    }

    /** Hands what is stored to another stream of the model loop; its first call hydrates the artifacts. */
    protected startRound(): void {
        this.initial = [...this.initial, ...this.responseMessages];
        this.responseMessages.length = 0;
        this.prompt = [...this.configured.messages, ...withoutStoredMarkers(this.initial)];
        this.stepStartedAt = new Date(this.ctx.clock.now());
    }

    /** Starts the timeout and builds the signal: first of all, since a stored answer may be checked before any model work. */
    protected open(): void {
        const { ctx, budget } = this;

        this.timeout = budget.timeoutMs === undefined ? undefined : timeoutSignal(ctx.clock, budget.timeoutMs);
        this.local = new AbortController();
        this.signal = AbortSignal.any([ctx.signal, this.local.signal, ...(this.timeout ? [this.timeout.signal] : [])]);
    }

    /** Ends the model work and the timeout; every exit comes here, before the run settles. */
    close(): void {
        this.local.abort();
        this.timeout?.clear();
    }

    /**
     * Reads the checkpoint, checks the transcript and the instructions, and
     * hydrates the prompt; false once the run settled.
     */
    async prepare(): Promise<boolean> {
        const { ctx } = this;
        const { run, agent } = ctx;

        this.checkpoint = await ctx.checkpointService.findOne(run.id);

        const { checkpoint } = this;

        this.revision = checkpoint && { stepIndex: checkpoint.stepIndex, createdAt: checkpoint.createdAt };
        this.initial = checkpoint?.messages ?? [
            ...(ctx.conversation?.snapshot.messages ?? []),
            initialMessage(run.trigger, ctx.conversation ? run.conversation?.text : undefined),
        ];

        try {
            assertStoredTranscript(this.initial);
            this.configured = splitInstructions(agent.definition.instructions ?? [], ctx.skills?.instructions ?? []);
        } catch (error) {
            if (!(error instanceof ValidationError || error instanceof InvalidAgentDefinitionError)) {
                throw error;
            }

            await ctx.finish({ status: RunStatus.FAILED, error: toRunError(error) });

            return false;
        }

        this.usage = { ...run.usage };
        this.lastFinishReason = checkpoint?.finishReason;
        this.stepIndex = checkpoint ? checkpoint.stepIndex + 1 : 0;

        const steps = await ctx.stepService.find(run.id);

        // a cancel or drain that arrived during the reads comes before anything the checkpoint settles
        if (ctx.signal.aborted) {
            await ctx.finish({ status: RunStatus.CANCELLED });

            return false;
        }

        this.stepSeq = steps.length;
        this.compactions = storedCompactions(steps, checkpoint);
        this.initial = markStoredSummary(this.initial, this.compactions);
        this.pending = checkpoint ? pendingToolCalls(checkpoint.messages) : [];

        // a resumed approval gets exactly one step beyond maxSteps, so an approval
        // granted (or denied) on the last allowed step still runs and is answered
        const extraSteps = this.pending.length > 0 ? 1 : 0;

        this.stepLimit = this.budget.maxSteps + extraSteps;

        // an ask saved at the limit had an approval's extra step left to answer it
        if (this.stepIndex === this.budget.maxSteps && isOutputAsk(this.initial.at(-1)!)) {
            this.stepLimit = this.budget.maxSteps + 1;
        }

        if (this.remainingSteps <= 0) {
            await settleStepLimit(this);

            return false;
        }

        // the process ended between the checkpoint of the final answer and the settle
        if (
            checkpoint &&
            this.pending.length === 0 &&
            holdsFinalAnswer(checkpoint) &&
            await settleStoredAnswer(this, checkpoint)
        ) {
            return false;
        }

        try {
            this.prompt = await hydrateMessages([...this.configured.messages, ...withoutStoredMarkers(this.initial)], ctx.artifactService);
        } catch (error) {
            if (!(error instanceof ArtifactNotFoundError)) {
                throw error;
            }

            await ctx.finish({ status: RunStatus.FAILED, error: toRunError(error) });

            return false;
        }

        return true;
    }

    /**
     * Builds the run's context, marks a recalled conversation,
     * resolves the model and assembles the tools; false once the run settled.
     */
    async start(): Promise<boolean> {
        const { ctx, gate } = this;
        const {
            run,
            agent,
            clock,
        } = ctx;

        this.runContext = {
            runId: run.id,
            agent: run.agent,
            trigger: run.trigger,
            signal: this.signal,
            ...(this.timeout && { expiresAt: this.timeout.expiresAt }),
        };

        const { runContext } = this;

        bindTrust(runContext, {
            taint: run.taint,
            policy: agent.definition.trust,
            now: () => new Date(clock.now()),
            persist: persistTaint(ctx, gate),
            engine: ctx.engine,
        });

        bindRunSnapshot(runContext);
        bindRunUsage(runContext, this.usage);

        if (ctx.conversation) {
            bindConversationRun(runContext, ctx.conversation.capability, run);
        }

        const toolContext = createToolContext(ctx, runContext, gate);

        this.replaying = this.pending.length > 0;

        let assembled: AssembledTools;

        try {
            if (ctx.conversation?.snapshot.messages.length || ctx.conversation?.snapshot.noteKeys.length) {
                await markUntrusted({ run: runContext }, 'conversation:recall');
            }

            this.model = watchExecutionModel(this, toLanguageModel(ctx.model, ctx.models, agent.name));
            assembled = await assembleTools(ctx, runContext, {
                toolContext,
                gate,
                onSuspend: (request) => {
                    this.suspended.push(request);
                },
                stepIndex: () => (this.replaying ? this.checkpoint!.stepIndex : this.stepIndex),
            });
            this.compaction = createExecutionCompaction(this, assembled.tools);
        } catch (error) {
            this.close();

            if (!(error instanceof InvalidAgentDefinitionError)) {
                throw error;
            }

            await ctx.finish({ status: RunStatus.FAILED, error: toRunError(error) });

            return false;
        }

        this.tools = assembled.tools;
        this.activeTools = assembled.activeTools;
        this.toolsContext = assembled.toolsContext;

        const breakpoint = resolveCacheBreakpoint(this.model, agent.definition.promptCache);

        this.promptCache = breakpoint && new ExecutionPromptCache({
            breakpoint,
            configured: this.configured,
            tools: this.tools,
            activeTools: this.activeTools,
        });
        this.stepStartedAt = new Date(clock.now());

        return true;
    }

    /**
     * Runs a store write unless the execution was abandoned meanwhile or lost
     * the run. An abort alone does not stop it: a step that completed before a
     * drain or cancel still lands whole (its tool rows and checkpoint), so a
     * recovery does not re-run it. `checkOwner: false` skips the ownership read
     * for writes that are owner-conditional in the store already (ctx.update,
     * a fenced checkpoint).
     */
    async guarded(write: () => Promise<unknown>, { checkOwner = true } = {}): Promise<boolean> {
        if (this.abandoned) {
            return false;
        }

        if (checkOwner && this.ctx.ownsRun && !await this.ctx.ownsRun()) {
            return false;
        }

        if (this.abandoned) {
            return false;
        }

        await write();

        return true;
    }

    /** The appended step; undefined when the execution may not write any more. */
    async append(step: Omit<Step, 'runId' | 'index'>): Promise<Step | undefined> {
        const full: Step = {
            ...step,
            runId: this.ctx.run.id,
            index: this.stepSeq,
        };

        if (!await this.guarded(() => this.ctx.stepService.create(full))) {
            return undefined;
        }

        this.stepSeq++;
        this.ctx.onStepAppended(full);

        return full;
    }

    /**
     * Saves a checkpoint fenced by the run's claim and the checkpoint this
     * execution read or stored last. False when it was not stored: the
     * execution was abandoned, or the write was refused, which ends it as a
     * lost lease.
     */
    async saveCheckpoint(checkpoint: Omit<Checkpoint, 'runId' | 'conversation'>): Promise<boolean> {
        const { ctx, revision } = this;

        try {
            return await this.guarded(async () => {
                const { stepIndex, createdAt } = await ctx.checkpointService.save({
                    ...checkpoint,
                    runId: ctx.run.id,
                    ...this.checkpointConversation(),
                }, { owner: ctx.owner, ...(revision && { expected: revision }) });

                this.revision = { stepIndex, createdAt };
            }, { checkOwner: false });
        } catch (error) {
            if (!(error instanceof LeaseLostError)) {
                throw error;
            }

            ctx.loseLease();

            return false;
        }
    }

    onStepEnd(step: StepResult<ToolSet>): Promise<void> {
        this.pendingStepEnd = handleExecutionStepEnd(this, step);

        return this.pendingStepEnd;
    }

    /**
     * Conversation sends a tool did not await, bounded: a transport that never settles stops being
     * awaited after a grace, and the execution's abort on exit then ends the send (it stays pending,
     * terminal reconciliation marks it unknown), so pause() and finish() are not held by it.
     */
    async awaitJournal(): Promise<void> {
        const journal = this.ctx.conversation?.capability.idle(this.ctx.run.id);

        if (!journal) {
            return;
        }

        let grace: ClockTimer | undefined;

        try {
            await Promise.race([journal, new Promise<void>((resolve) => {
                grace = this.ctx.clock.setTimeout(resolve, CONVERSATION_SEND_GRACE_MS);
                grace.unref?.();
            })]);
        } finally {
            grace?.clear();
        }
    }

    /** The conversation scope a checkpoint records, when the run has one. */
    protected checkpointConversation(): Pick<Checkpoint, 'conversation'> {
        const { conversation } = this.ctx;

        return conversation ? {
            conversation: {
                scopeId: conversation.snapshot.scope.id,
                generation: conversation.snapshot.scope.generation,
            },
        } : {};
    }
}
