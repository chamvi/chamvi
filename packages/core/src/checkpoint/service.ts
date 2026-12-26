/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { EntityConflictError, EntityRelationError } from '@chamvi/errors';
import { uuidv7 } from 'uuidv7';
import type { ICheckpointRepository } from '@chamvi/store';
import { RunStatus } from '@chamvi/core-kit';
import type { Checkpoint } from '@chamvi/core-kit';
import { LeaseLostError, RepositoryNotFoundError, RunNotFoundError } from '../errors/index.ts';
import { isCheckpointRevision, readCheckpoint, rewrittenAt } from './helpers.ts';
import type { CheckpointFence, CheckpointServiceContext, ICheckpointService } from './types.ts';

/**
 * The latest checkpoint of each run over an `ICheckpointRepository`: a
 * save keeps the highest `stepIndex`, an equal index replaces (approval
 * answers are appended that way). Each save reads the run's checkpoint
 * locked, compares and writes in one transaction; a fenced one locks the
 * run first.
 */
export class CheckpointService implements ICheckpointService {
    protected repository: ICheckpointRepository;

    constructor(ctx: CheckpointServiceContext) {
        this.repository = ctx.repository;
    }

    async save(checkpoint: Checkpoint, fence?: CheckpointFence): Promise<Checkpoint> {
        try {
            return await this.write(checkpoint, fence);
        } catch (error) {
            // two first checkpoints of one run raced and this insert lost: the row exists now
            if (error instanceof EntityConflictError) {
                return this.write(checkpoint, fence);
            }

            throw error;
        }
    }

    async findOne(runId: string): Promise<Checkpoint | undefined> {
        const record = await this.repository.findOneBy({ runId });

        return record ? readCheckpoint(record) : undefined;
    }

    async findOneOrFail(runId: string): Promise<Checkpoint> {
        const checkpoint = await this.findOne(runId);

        if (!checkpoint) {
            throw new RepositoryNotFoundError('checkpoints');
        }

        return checkpoint;
    }

    protected async write(checkpoint: Checkpoint, fence?: CheckpointFence): Promise<Checkpoint> {
        const value: Checkpoint = {
            runId: checkpoint.runId,
            stepIndex: checkpoint.stepIndex,
            messages: checkpoint.messages,
            finishReason: checkpoint.finishReason,
            conversation: checkpoint.conversation,
            createdAt: checkpoint.createdAt,
        };

        try {
            return await this.repository.transaction(async (repository) => {
                if (fence) {
                    // the run before its checkpoint: a takeover waits for this write, or this write for it
                    const run = await repository.findRun(checkpoint.runId);

                    if (!run) {
                        throw new RunNotFoundError(checkpoint.runId);
                    }

                    if (run.status !== RunStatus.RUNNING || run.claim?.owner !== fence.owner) {
                        throw new LeaseLostError(checkpoint.runId);
                    }
                }

                const stored = await repository.findOneBy({ runId: checkpoint.runId });

                // another execution wrote since the writer read
                if (fence && !isCheckpointRevision(stored, fence.expected)) {
                    throw new LeaseLostError(checkpoint.runId);
                }

                if (!stored) {
                    return readCheckpoint(await repository.save(repository.create({ ...value, id: uuidv7() })));
                }

                if (checkpoint.stepIndex < stored.stepIndex) {
                    return readCheckpoint(stored);
                }

                // the whole checkpoint is replaced: a property it leaves out is cleared
                repository.merge(stored, fence && checkpoint.stepIndex === stored.stepIndex ?
                    { ...value, createdAt: rewrittenAt(stored, checkpoint.createdAt) } :
                    value);

                return readCheckpoint(await repository.save(stored));
            });
        } catch (error) {
            if (error instanceof EntityRelationError && error.relation === 'run') {
                throw new RunNotFoundError(checkpoint.runId);
            }

            throw error;
        }
    }
}
