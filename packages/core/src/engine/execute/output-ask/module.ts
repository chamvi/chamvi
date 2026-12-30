/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ModelMessage } from 'ai';
import { rewrittenAt } from '../../../checkpoint/helpers.ts';
import { isOutOfTokens } from '../../budget.ts';
import { incompleteOutput } from '../helpers/index.ts';
import type { RunExecution } from '../run/module.ts';
import type { ExecutionStreamResult } from '../run/types.ts';
import { OUTPUT_ASK_MAX } from './constants.ts';
import { isOutputAsk, toOutputAsk } from './message.ts';

/**
 * Stores an ask for another final answer after the output refused the last one
 * with `error`; undefined when the run has none left (or was lost). The ask
 * replaces the checkpoint of the last step, so a recovery resumes with it, and
 * the stored asks are the count.
 */
export async function saveOutputAsk(execution: RunExecution, error: unknown): Promise<ModelMessage | undefined> {
    const messages = [...execution.initial, ...execution.responseMessages];
    const asks = messages.filter((message) => isOutputAsk(message)).length;

    if (
        execution.remainingSteps <= 0 ||
        isOutOfTokens(execution.budget, execution.usage) ||
        asks >= OUTPUT_ASK_MAX
    ) {
        return undefined;
    }

    const ask = toOutputAsk(error);
    const saved = await execution.saveCheckpoint({
        stepIndex: execution.stepIndex - 1,
        messages: [...messages, ask],
        ...(execution.lastFinishReason !== undefined ? { finishReason: execution.lastFinishReason } : {}),
        createdAt: rewrittenAt(execution.revision!, new Date(execution.ctx.clock.now())),
    });

    // refused only for a lost run, whose execution is aborted
    return saved ? ask : undefined;
}

/**
 * Asks the model for another final answer when the agent's `output` refuses
 * the one it gave; false when the run settles with what `result` holds.
 */
export async function askForOutput(execution: RunExecution, result: ExecutionStreamResult): Promise<boolean> {
    if (
        !execution.ctx.agent.definition.output ||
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

    if (!refused || execution.signal.aborted) {
        return false;
    }

    try {
        const ask = await saveOutputAsk(execution, refused.error);

        if (ask) {
            execution.responseMessages.push(ask);
        }

        return ask !== undefined;
    } catch (error) {
        // like a failed write of a step end: the run settles with it
        execution.fatal = { error };

        return false;
    }
}
