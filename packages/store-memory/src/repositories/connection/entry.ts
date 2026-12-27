/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ConnectionEntryKeyPage, IConnectionEntryRepository } from '@chamvi/store';
import type { ConnectionEntryRecord } from '@chamvi/core-kit';
import { compareCodePoints } from '../../entity/helpers.ts';
import { MemoryEntityRepository } from '../../entity/module.ts';
import type { MemoryRepositoryOptions } from '../../entity/types.ts';

/**
 * Connection entries in the registry (entity `connection_entry`, key `id`,
 * `(connectionId, key)` unique, `connectionId` references `connection`),
 * stored as given; `upsert` replaces by `(connectionId, key)`.
 */
export class MemoryConnectionEntryRepository extends MemoryEntityRepository<ConnectionEntryRecord> implements IConnectionEntryRepository {
    constructor(options: MemoryRepositoryOptions) {
        super({
            entity: 'connection_entry',
            registry: options.registry,
            key: ['id'],
            unique: [['connectionId', 'key']],
            references: [{ field: 'connectionId', entity: 'connection' }],
            upsertKey: ['connectionId', 'key'],
        });
    }

    async findKeys(connectionId: string, page: ConnectionEntryKeyPage): Promise<string[]> {
        const {
            prefix, 
            after, 
            limit, 
        } = page;

        // the rows as repoly copies them: no value is copied (`toSharedBytes`)
        const rows = await this.call((repository) => repository.findManyBy({ connectionId }));

        return rows
            .map((row) => row.key as string)
            .filter((key) => key.startsWith(prefix) && (after === undefined || compareCodePoints(key, after) > 0))
            .toSorted(compareCodePoints)
            .slice(0, limit);
    }
}
