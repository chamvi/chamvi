/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { Checkpoint, CheckpointRecord } from '@chamvi/core-kit';
import type { CheckpointRevision } from './types.ts';

/** A stored checkpoint as the service returns it: no storage id, a property set to `undefined` left out. */
export function readCheckpoint(record: CheckpointRecord): Checkpoint {
    const output: Partial<CheckpointRecord> = { ...record };

    delete output.id;

    for (const key of Object.keys(output) as (keyof Checkpoint)[]) {
        if (output[key] === undefined) {
            delete output[key];
        }
    }

    return output as Checkpoint;
}

/** Whether the run still holds the checkpoint a writer read (`undefined`: it read none). */
export function isCheckpointRevision(stored: CheckpointRevision | null, expected: CheckpointRevision | undefined): boolean {
    if (!stored || !expected) {
        return !stored && !expected;
    }

    return stored.stepIndex === expected.stepIndex && stored.createdAt.getTime() === expected.createdAt.getTime();
}

/**
 * The `createdAt` of a write over `stored`: always later, whatever the writer's
 * clock says, so (`stepIndex`, `createdAt`) names one write and a compaction
 * recorded for `stored` stays before every later checkpoint.
 */
export function rewrittenAt(stored: CheckpointRevision, at: Date): Date {
    return new Date(Math.max(at.getTime(), stored.createdAt.getTime() + 1));
}
