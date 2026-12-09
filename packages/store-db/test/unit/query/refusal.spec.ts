/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { EntityQueryError } from '@chamvi/errors';
import {
    defineQuery,
    eq,
    isBaseError,
    size,
} from '@rapiq/core';
import type { DataSource } from 'typeorm';
import {
    afterAll,
    beforeAll,
    expect,
    it,
} from 'vitest';
import { CheckpointEntity } from '../../../src/entities/index.ts';
import { applyQuery } from '../../../src/query/index.ts';
import { createTestDataSource, describePostgres } from '../../utils/database.ts';

async function refusalOf(promise: Promise<unknown>): Promise<unknown> {
    return promise.then(() => expect.unreachable('expected a refusal'), (error: unknown) => error);
}

describePostgres('applyQuery refusals of the SQL adapter', () => {
    let dataSource: DataSource;

    beforeAll(async () => {
        dataSource = await createTestDataSource();
    });

    afterAll(async () => {
        await dataSource?.destroy();
    });

    const builder = () => dataSource.getRepository(CheckpointEntity).createQueryBuilder('checkpoint');

    it('a size filter on a JSON array column the adapter cannot render is EntityQueryError, not a rapiq error', async () => {
        const error = await refusalOf(applyQuery(builder(), defineQuery({ filters: size('messages', 2) }), { entity: 'checkpoint' }));

        expect(error).toBeInstanceOf(EntityQueryError);
        expect(isBaseError(error)).toBe(false);
        expect(error).toMatchObject({ entity: 'checkpoint', code: 'entity_query_invalid' });
    });

    it('a malformed value on a related uuid column is EntityQueryError without the value', async () => {
        const error = await refusalOf(applyQuery(
            builder(),
            defineQuery({ filters: eq('run.id', 'x-not-a-uuid'), relations: ['run'] }),
            { entity: 'checkpoint' },
        ));

        expect(error).toBeInstanceOf(EntityQueryError);
        expect(error).toMatchObject({ entity: 'checkpoint' });
        expect((error as Error).message).not.toContain('x-not-a-uuid');
    });
});
