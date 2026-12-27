/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { IStepRepository } from '@chamvi/store';
import type { Step } from '@chamvi/core-kit';

export type StepServiceContext = {
    repository: IStepRepository;
};

export type StepFindOptions = {
    /** Only the steps of this index or a later one. */
    fromIndex?: number;
    /** At most this many steps. Default: all. */
    limit?: number;
};

/**
 * The operations of `StepService`. Anything that satisfies it can stand in
 * for the service: the engine, the channels and the HTTP API take this type.
 */
export interface IStepService {
    /** Appends the step under a new uuid v7 row id; a run the store does not hold is RunNotFoundError and nothing is written. */
    create(step: Step): Promise<void>;

    /** By index, then in the order they were stored. */
    find(runId: string, options?: StepFindOptions): Promise<Step[]>;

    /** As `find`; RepositoryNotFoundError when the run has no step. */
    findOrFail(runId: string): Promise<Step[]>;
}
