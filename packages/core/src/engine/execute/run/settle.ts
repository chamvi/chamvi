/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { RunStatus } from '@chamvi/core-kit';
import type { Checkpoint } from '@chamvi/core-kit';
import { IncompleteResponseError } from '../../../errors/index.ts';
import { untilAborted } from '../../../run/helpers.ts';
import { isOutOfTokens } from '../../budget.ts';
import {
    budgetExceeded,
    incompleteOutput,
    lastAssistantText,
    outputContext,
    toRunError,
    toValidationError,
    unansweredToolNames,
} from '../helpers/index.ts';
import { saveOutputAsk } from '../output-ask/index.ts';
import type { RunExecution } from './module.ts';
import type { ExecutionStreamResult } from './types.ts';

/**
 * Whether the checkpoint ends in the final answer of an execution that did not
 * settle the run. A step that failed (`error`) or broke off (`other`) is none.
 */
export function holdsFinalAnswer({ messages, finishReason }: Checkpoint): boolean {
    return messages.at(-1)?.role === 'assistant' &&
        (finishReason === 'stop' || finishReason === 'length' || finishReason === 'content-filter');
}

/** Settles the run with the answer its checkpoint holds; false when the output refused it and the model is asked again. */
export async function settleStoredAnswer(execution: RunExecution, checkpoint: Checkpoint): Promise<boolean> {
    const { ctx } = execution;
    const { output } = ctx.agent.definition;
    const text = lastAssistantText(checkpoint.messages);

    // a cancel or drain that arrived while the checkpoint was read
    if (ctx.signal.aborted) {
        await ctx.finish({ status: RunStatus.CANCELLED });

        return true;
    }

    if (!output) {
        await ctx.finish({ status: RunStatus.COMPLETED, output: text });

        return true;
    }

    const incomplete = incompleteOutput(checkpoint.finishReason);

    if (incomplete) {
        await ctx.finish({ status: RunStatus.FAILED, error: toRunError(incomplete) });

        return true;
    }

    let parsed: unknown;
    let refused: { error: unknown } | undefined;

    try {
        // the check is the app's code: one that never settles must not hold a cancel or drain
        parsed = await untilAborted(
            output.parseCompleteOutput({ text }, outputContext(checkpoint, new Date(ctx.clock.now()))),
            ctx.signal,
        );
    } catch (error) {
        refused = { error };
    }

    if (ctx.signal.aborted) {
        await ctx.finish({ status: RunStatus.CANCELLED });

        return true;
    }

    if (!refused) {
        await ctx.finish({ status: RunStatus.COMPLETED, output: parsed });

        return true;
    }

    const ask = await saveOutputAsk(execution, refused.error);

    if (ask) {
        execution.initial = [...execution.initial, ask];

        return false;
    }

    await ctx.finish({ status: RunStatus.FAILED, error: toRunError(toValidationError(refused.error)) });

    return true;
}

/** Settles a run whose step budget is spent before this execution made a step. */
export async function settleStepLimit(execution: RunExecution): Promise<void> {
    const {
        ctx,
        checkpoint,
        budget,
    } = execution;

    if (!checkpoint || checkpoint.finishReason === 'tool-calls') {
        await ctx.finish({ status: RunStatus.FAILED, error: toRunError(budgetExceeded(budget, 'steps')) });

        return;
    }

    // its text is only a part, and no step is left to repeat the call
    if (checkpoint.finishReason === 'error' || checkpoint.finishReason === 'other') {
        await ctx.finish({
            status: RunStatus.FAILED,
            error: toRunError(new IncompleteResponseError(
                `The last model call ended without a complete answer (finish reason ${checkpoint.finishReason}) and no step is left to repeat it.`,
            )),
        });

        return;
    }

    // the step limit was reached by an earlier execution that did not settle the run; no step is left to ask again
    await settleStoredAnswer(execution, checkpoint);
}

/** Settles (or pauses) the run once the model loop ended without an abort. */
export async function settleExecutionResult(execution: RunExecution, result: ExecutionStreamResult): Promise<void> {
    const {
        ctx,
        budget,
        usage,
    } = execution;
    const { agent } = ctx;

    if (execution.fatal) {
        await ctx.finish({
            status: RunStatus.FAILED,
            usage,
            error: toRunError(execution.fatal.error),
        });

        return;
    }

    if (ctx.signal.aborted) {
        await ctx.finish({ status: RunStatus.CANCELLED, usage });

        return;
    }

    if (execution.paused) {
        await ctx.pause(execution.paused, usage);

        return;
    }

    // the loop ended on a budget stop condition while the model still wanted tools
    const outOfSteps = execution.remainingSteps <= 0;

    if (result.finishReason === 'tool-calls' && (outOfSteps || isOutOfTokens(budget, usage))) {
        await ctx.finish({
            status: RunStatus.FAILED,
            usage,
            error: toRunError(budgetExceeded(budget, outOfSteps ? 'steps' : 'tokens')),
        });

        return;
    }

    // a plain agent keeps the text it got (cut, or before a call nothing executed)
    if (!agent.definition.output) {
        await ctx.finish({
            status: RunStatus.COMPLETED,
            usage,
            output: result.text,
        });

        return;
    }

    const incomplete = incompleteOutput(result.finishReason, unansweredToolNames(result.steps.at(-1)));

    if (incomplete) {
        await ctx.finish({
            status: RunStatus.FAILED,
            usage,
            error: toRunError(incomplete),
        });

        return;
    }

    let output: unknown;

    try {
        output = await result.stream.output;
    } catch (error) {
        await ctx.finish({
            status: RunStatus.FAILED,
            usage,
            error: toRunError(toValidationError(error)),
        });

        return;
    }

    await ctx.finish({
        status: RunStatus.COMPLETED,
        usage,
        output,
    });
}
