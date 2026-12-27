/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { IQuery } from '@rapiq/core';
import { isObject } from 'smob';
import type { EntityFindManyResult, IRunRepository } from '@chamvi/store';
import type { Run, WaitPoint } from '@chamvi/core-kit';
import { MemoryEntityRepository } from '../../entity/module.ts';
import type { MemoryRepositoryOptions } from '../../entity/types.ts';

/**
 * Runs in the registry (entity `run`, key `id`, `parentRunId` referencing
 * another run, `conversation.scope.id` a conversation), stored as given.
 * `createdAt` is compared as an instant in filters, as the database's date
 * column.
 */
export class MemoryRunRepository extends MemoryEntityRepository<Run> implements IRunRepository {
    constructor(options: MemoryRepositoryOptions) {
        super({
            entity: 'run',
            registry: options.registry,
            key: ['id'],
            dates: ['createdAt'],
            references: [
                { field: 'parentRunId', entity: 'run' },
                { field: 'conversation.scope.id', entity: 'conversation' },
            ],
        });
    }

    async findByWaitKind(kind: WaitPoint['kind'], query: IQuery): Promise<EntityFindManyResult<Run>> {
        return this.findManyWhere(query, (row) => isObject(row.waiting) && row.waiting.kind === kind);
    }
}
