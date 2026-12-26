/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { CheckpointRecord, Run } from '@chamvi/core-kit';
import type { IEntityRepository } from '../entity/types.ts';

/**
 * The checkpoint port: the generic entity port on `CheckpointRecord` (key
 * `id`, `runId` unique and referencing a run: a missing run is
 * `EntityRelationError` naming `run`, labelled `checkpoint`). One row per
 * run; which checkpoint a run keeps is the service's rule.
 */
export interface ICheckpointRepository extends IEntityRepository<CheckpointRecord> {
    /**
     * The run a checkpoint belongs to, or `null`. Inside `transaction()` the
     * row is locked against changes: no claim, renewal or settle of the run
     * commits before the transaction ends, and one in flight is waited for.
     * Read it before the checkpoint row. It decides nothing: the caller
     * compares the status and the owner.
     */
    findRun(runId: string): Promise<Run | null>;
}
