/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ICheckpointRepository } from '@chamvi/store';
import type { Checkpoint } from '@chamvi/core-kit';

export type CheckpointServiceContext = {
    repository: ICheckpointRepository;
};

/** What identifies a stored checkpoint: a fenced rewrite of an index always gets a later `createdAt`. */
export type CheckpointRevision = Pick<Checkpoint, 'stepIndex' | 'createdAt'>;

/** What a checkpoint write of an execution is conditional on. */
export type CheckpointFence = {
    /** The engine that must hold the run's claim. */
    owner: string;
    /** The checkpoint the writer read or stored last; absent when the run held none. */
    expected?: CheckpointRevision;
};

/**
 * The operations of `CheckpointService`. Anything that satisfies it can stand in
 * for the service: the engine, the channels and the HTTP API take this type.
 */
export interface ICheckpointService {
    /**
     * Keeps `checkpoint` unless the run holds one with a higher
     * `stepIndex`; resolves the checkpoint the run holds afterwards. A run
     * the store does not hold is RunNotFoundError and nothing is written.
     *
     * With a `fence` it writes only while the run is `running` under
     * `fence.owner` and still holds the `expected` checkpoint, checked in the
     * transaction of the write; else LeaseLostError and nothing is written.
     * It resolves the checkpoint this call stored, whose `createdAt` may be
     * later than the given one: the next `expected`.
     */
    save(checkpoint: Checkpoint, fence?: CheckpointFence): Promise<Checkpoint>;

    findOne(runId: string): Promise<Checkpoint | undefined>;

    /** As `findOne`; RepositoryNotFoundError when the run holds no checkpoint. */
    findOneOrFail(runId: string): Promise<Checkpoint>;
}
