/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { createHash } from 'node:crypto';
import { RunStatus } from '@chamvi/core-kit';
import type { Run, Step } from '@chamvi/core-kit';
import { fromJsonSchema } from '@modelcontextprotocol/server';
import { EventsError } from '@modelcontextprotocol/server/ext/events';
import { NO_NUL } from '../constants.ts';
import type { RunEventArgs, StepPosition } from './types.ts';

export const RUN_EVENT_INPUT = fromJsonSchema<RunEventArgs>({
    type: 'object',
    properties: {
        runId: {
            type: 'string',
            minLength: 1,
            pattern: NO_NUL,
        },
    },
    required: ['runId'],
    additionalProperties: false,
});

/** Shape only, like `RUN_TOOL_OUTPUT`: the SDK drops an event that does not match. */
export const RUN_PAYLOAD = fromJsonSchema<Record<string, unknown>>({
    type: 'object',
    properties: { id: { type: 'string' }, status: { type: 'string', enum: Object.values(RunStatus) } },
    required: ['id', 'status'],
});

export const STEP_PAYLOAD = fromJsonSchema<Record<string, unknown>>({
    type: 'object',
    properties: {
        runId: { type: 'string' }, 
        index: { type: 'integer' }, 
        kind: { type: 'string' }, 
    },
    required: ['runId', 'index', 'kind'],
});

/** One text for a missing and an unreadable run, so ids are not probed. */
export function unknownRun(): EventsError {
    return new EventsError('notFound', 'Run not found');
}

/** Ends a push stream; not `notFound`, which says the run can not be read. */
export function settledRun(run: Run): EventsError {
    return new EventsError('unsupported', `The run settled (${run.status}), no event follows.`);
}

/** The state `run.updated` compares: all of the payload, since some changes (an approval of a remote run) keep `updatedAt`. */
export function toRunCursor(payload: Record<string, unknown>): string {
    return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

/** The cursor of a position: the index, and `.<count>` once more than one step of it was read (concurrent writers may share one). */
export function toStepCursor({ index, count }: StepPosition): string {
    return count > 1 ? `${index}.${count}` : String(index);
}

export function parseStepCursor(cursor: string): StepPosition {
    const [, index, count = '1'] = /^(-1|\d+)(?:\.(\d+))?$/.exec(cursor) ?? [];
    const position = { index: Number(index ?? NaN), count: Number(count) };

    if (!Number.isSafeInteger(position.index) || !Number.isSafeInteger(position.count)) {
        throw new EventsError('invalidParams', 'The run.step cursor must be one a check returned, a step index, or -1 for every step.');
    }

    return position;
}

/** The position after `step` was read. */
export function advanceStepPosition(position: StepPosition, step: Step): StepPosition {
    return { index: step.index, count: step.index === position.index ? position.count + 1 : 1 };
}

/** What the wire carries: `Date`s and other `toJSON` values as JSON. */
export function toPayload(value: object): Record<string, unknown> {
    return JSON.parse(JSON.stringify(value)) as Record<string, unknown>;
}
