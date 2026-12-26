/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { Checkpoint, CompactionStepOutput, Step } from '@chamvi/core-kit';

/**
 * The compaction steps whose outcome the checkpoint holds. A step is
 * recorded before the checkpoint it belongs to: one whose replacement never
 * landed (a crash, a lost claim) is left out, so the compaction is repeated.
 * A failed summary that changed nothing has no checkpoint and always counts.
 * Once a successor saves a later checkpoint, a step that never landed counts
 * too: harmless, since the next compaction then waits for the same growth
 * over its `tokens.after` as after one that did land.
 */
export function storedCompactions(steps: readonly Step[], checkpoint: Pick<Checkpoint, 'createdAt'> | undefined): Step[] {
    return steps.filter((step) => {
        if (step.kind !== 'compaction' || !checkpoint) {
            return false;
        }

        const { tokens } = step.output as CompactionStepOutput;

        return tokens.after === tokens.before || checkpoint.createdAt.getTime() >= step.finishedAt.getTime();
    });
}
