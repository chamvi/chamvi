/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { InvalidRunStateError } from '../errors/index.ts';
import type { StateSchema } from '../state/types.ts';
import type { ToolContext, ToolPrepare } from '../tool/types.ts';
import { assertFrameActive, currentToolCall, recordInCall } from './frame.ts';
import { stableHash } from './helpers.ts';

/**
 * Runs the tool's `prepare` for the current call, or reads what an earlier run
 * of the call recorded (key `prepare:<runId>:<stepIndex>:<hash(toolCallId)>`,
 * apart from the once() names of the tool), onto the frame (internal).
 */
export async function prepareToolCall(prepare: ToolPrepare, input: unknown, ctx: ToolContext): Promise<void> {
    const frame = currentToolCall()!;

    frame.preparing = true;

    try {
        frame.prepared = await recordInCall(
            frame,
            `prepare:${frame.runId}:${frame.stepIndex}:${stableHash(frame.toolCallId)}`,
            `The prepare of the tool "${frame.toolName}"`,
            () => prepare(input, ctx),
        );
    } finally {
        frame.preparing = false;
    }
}

/**
 * What the `prepare` of the current tool call returned when the call was first
 * made, the same on every replay; undefined for a tool without one. Readable
 * in the agent hooks, the effect hooks, a limit's functions and `execute`.
 * Throws InvalidRunStateError outside a tool call of this run.
 */
export function toolPrepared<T, S extends StateSchema = StateSchema>(ctx: Pick<ToolContext<S>, 'run'>): T | undefined {
    const frame = currentToolCall();

    if (!frame || ctx?.run?.runId !== frame.runId) {
        throw new InvalidRunStateError('toolPrepared() requires the active tool call of this run.');
    }

    assertFrameActive(frame, 'toolPrepared()');

    return frame.prepared as T | undefined;
}
