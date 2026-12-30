/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { rewrittenAt } from '../../../checkpoint/helpers.ts';
import { isOutOfTokens } from '../../budget.ts';
import { incompleteOutput } from '../helpers/index.ts';
import type { RunExecution } from '../run/module.ts';
import type { ExecutionStreamResult } from '../run/types.ts';
import { OUTPUT_ASK_MAX } from './constants.ts';
import { isOutputAsk, toOutputAsk } from './message.ts';

/**
 * Asks the model for another final answer when the agent's `output` refuses
 * the one it gave; false when the run settles with what `result` holds. The
 * ask replaces the checkpoint of the last step, so a recovery resumes with
 * it, and the stored asks are the count.
 */
export async function askForOutput(execution: RunExecution, result: ExecutionStreamResult): Promise<boolean> {
    const {
        ctx,
        budget,
        usage,
    } = execution;

    if (
        !ctx.agent.definition.output ||
        execution.fatal ||
        execution.paused ||
        incompleteOutput(result.finishReason)
    ) {
        return false;
    }

    let refused: { error: unknown } | undefined;

    try {
        await result.stream.output;
    } catch (error) {
        refused = { error };
    }

    const messages = [...execution.initial, ...execution.responseMessages];
    const asks = messages.filter((message) => isOutputAsk(message)).length;

    if (
        !refused ||
        execution.signal.aborted ||
        execution.remainingSteps <= 0 ||
        isOutOfTokens(budget, usage) ||
        asks >= OUTPUT_ASK_MAX
    ) {
        return false;
    }

    const ask = toOutputAsk(refused.error);

    try {
        const saved = await execution.saveCheckpoint({
            stepIndex: execution.stepIndex - 1,
            messages: [...messages, ask],
            ...(execution.lastFinishReason !== undefined ? { finishReason: execution.lastFinishReason } : {}),
            createdAt: rewrittenAt(execution.revision!, new Date(ctx.clock.now())),
        });

        // refused only for a lost run, whose execution is aborted
        if (saved) {
            execution.responseMessages.push(ask);
        }

        return saved;
    } catch (error) {
        // like a failed write of a step end: the run settles with it
        execution.fatal = { error };

        return false;
    }
}
