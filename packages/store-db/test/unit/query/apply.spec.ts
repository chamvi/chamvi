/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { EntityQueryError } from '@chamvi/errors';
import {
    Field,
    Fields,
    Query,
    defineQuery,
    eq,
    gte,
    inArray,
    lt,
    ne,
    regex,
} from '@rapiq/core';
import type { ICondition } from '@rapiq/core';
import {
    afterAll,
    beforeAll,
    beforeEach,
    describe,
    expect,
    it,
} from 'vitest';
import type { EntityContractChild, EntityContractParent } from '@chamvi/test-kit';
import { applyQuery } from '../../../src/query/index.ts';
import { postgres } from '../../utils/database.ts';
import { openFixtureDataSource } from '../../utils/entity/data-source.ts';
import type { FixtureDataSource } from '../../utils/entity/data-source.ts';
import { createFixtureRepositories } from '../../utils/entity/repositories.ts';
import type { FixtureRepositories } from '../../utils/entity/repositories.ts';
import type { FixtureDriver } from '../../utils/entity/schemas.ts';

function uuid(n: number): string {
    return `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
}

function parentOf(n: number, name = `parent-${n}`): EntityContractParent {
    return {
        id: uuid(n),
        name,
        note: null,
        counter: n,
        label: 'label',
        createdAt: new Date(Date.UTC(2026, 0, 1) + n),
    };
}

const drivers: { driver: FixtureDriver; skip: boolean }[] = [
    { driver: 'postgres', skip: !postgres },
    { driver: 'better-sqlite3', skip: false },
];

describe.each(drivers)('list queries on $driver', ({ driver, skip }) => {
    let fixture: FixtureDataSource;
    let repositories: FixtureRepositories;

    beforeAll(async () => {
        if (!skip) {
            fixture = await openFixtureDataSource(driver, { guard: true });
        }
    });

    afterAll(async () => {
        await fixture?.dataSource.destroy();
    });

    beforeEach(async () => {
        if (skip) {
            return;
        }

        await fixture.clear();
        repositories = createFixtureRepositories(fixture);

        const { parents, children } = repositories;

        await parents.save(parents.create(parentOf(1)));
        await parents.save(parents.create(parentOf(2)));

        for (const [n, parent, label] of [[11, 1, 'b'], [12, 2, 'a'], [13, 1, 'b'], [14, 2, 'B']] as const) {
            await children.save(children.create({
                id: uuid(n),
                parentId: uuid(parent),
                label,
            }));
        }
    });

    describe.skipIf(skip)(driver, () => {
        it('findMany with a filter, a sort, pagination and an included relation', async () => {
            const { data, meta } = await repositories.children.findMany(defineQuery<EntityContractChild & { parent: EntityContractParent }>({
                filters: inArray('label', ['a', 'b']),
                sorts: { label: 'DESC', id: 'DESC' },
                pagination: { limit: 2, offset: 1 },
                relations: ['parent'],
            }));

            expect(meta).toEqual({
                total: 3,
                limit: 2,
                offset: 1,
            });
            expect(data.map((child) => child.id)).toEqual([uuid(11), uuid(12)]);
            expect((data[0] as EntityContractChild & { parent?: EntityContractParent }).parent).toMatchObject({ id: uuid(1), name: 'parent-1' });
            expect((data[1] as EntityContractChild & { parent?: EntityContractParent }).parent).toMatchObject({ id: uuid(2), name: 'parent-2' });
        });

        it('applyQuery matches case-sensitively, renames through the field map and drops a non-uuid value on a uuid column', async () => {
            const builder = () => fixture.dataSource.getRepository(fixture.schemas.child).createQueryBuilder('child');

            const exact = builder();

            await applyQuery(exact, defineQuery({ filters: eq('label', 'b') }));
            expect((await exact.getMany()).map((row) => row.id).sort()).toEqual([uuid(11), uuid(13)]);

            const renamed = builder();

            await applyQuery(renamed, defineQuery({ filters: eq('parent', uuid(2)), sorts: { id: 'ASC' } }), { fields: { parent: 'parentId' } });
            expect((await renamed.getMany()).map((row) => row.id)).toEqual([uuid(12), uuid(14)]);

            const foreign = builder();

            await applyQuery(foreign, defineQuery({ filters: inArray('parentId', ['no-uuid', uuid(1)]) }));
            expect((await foreign.getMany()).map((row) => row.id).sort()).toEqual([uuid(11), uuid(13)]);

            const nothing = builder();

            await applyQuery(nothing, defineQuery({ filters: eq('id', 'no-uuid') }));
            expect(await nothing.getMany()).toEqual([]);
        });

        it('applyQuery answers the page it applied', async () => {
            const paged = fixture.dataSource.getRepository(fixture.schemas.child).createQueryBuilder('child');

            expect(await applyQuery(paged, defineQuery({ pagination: { limit: 1, offset: 2 }, sorts: { id: 'ASC' } }))).toMatchObject({ limit: 1, offset: 2 });
            expect((await paged.getMany()).map((row) => row.id)).toEqual([uuid(13)]);
        });

        it('findMany hides a value its field condition denies and the columns only the server reads', async () => {
            const { parents } = repositories;
            const stored = await parents.findMany(defineQuery({ sorts: { id: 'ASC' } }));
            const { data } = await parents.findMany(new Query({
                fields: new Fields([
                    new Field('id'),
                    // `counter` is selected for the condition alone, `note` for the server alone
                    new Field('name', undefined, eq('counter', 1)),
                    new Field('label', undefined, gte('createdAt', stored.data[1]!.createdAt.toISOString())),
                    new Field('note', undefined, undefined, undefined, true),
                ]),
                sorts: defineQuery({ sorts: { id: 'ASC' } }).sorts,
            }));

            expect(data).toEqual([{ id: uuid(1), name: 'parent-1' }, { id: uuid(2), label: 'label' }]);

            // the hidden columns are unknown to the row, not cleared by it
            await parents.save(parents.merge(data[1]!, { label: 'changed' }));
            expect(await parents.findOneById(uuid(2))).toEqual({ ...parentOf(2), label: 'changed' });
        });

        it('applyQuery\'s complete finishes rows of an own fetch: conditions and internal fields on renamed columns', async () => {
            const { claims } = repositories;

            for (const [n, owner] of [[31, 'w1'], [32, 'w2']] as const) {
                await claims.save(claims.create({
                    id: uuid(n),
                    name: `claim-${n}`,
                    claim: { owner, expiresAt: new Date(0) },
                }));
            }

            const builder = fixture.dataSource.getRepository(fixture.schemas.claim).createQueryBuilder('claim');
            const { complete } = await applyQuery(builder, new Query({
                fields: new Fields([
                    new Field('id'),
                    new Field('name', undefined, eq('claim.owner', 'w1')),
                    new Field('claim.expiresAt', undefined, undefined, undefined, true),
                ]),
                sorts: defineQuery({ sorts: { id: 'ASC' } }).sorts,
            }), { fields: { 'claim.owner': 'claimOwner', 'claim.expiresAt': 'claimExpiresAt' } });
            const rows = await builder.getMany();
            const [first] = rows;

            // what the server may still check before the rows are finished
            expect(rows.map((row) => row.claimOwner)).toEqual(['w1', 'w2']);
            expect(rows.every((row) => row.claimExpiresAt !== undefined)).toBe(true);

            await complete(rows);
            expect(rows).toEqual([{ id: uuid(31), name: 'claim-31' }, { id: uuid(32) }]);
            expect(rows[0]).toBe(first);
        });

        it('a field condition no row can be checked against is the client\'s query error, as a filter is', async () => {
            const query = new Query({ fields: new Fields([new Field('id'), new Field('name', undefined, regex('name', '['))]) });

            await expect(repositories.parents.findMany(query)).rejects.toBeInstanceOf(EntityQueryError);
        });

        it('a date filter matches what the driver stored, whatever offset the request writes the instant in', async () => {
            const { parents } = repositories;
            const at = (iso: string) => new Date(iso);

            for (const [n, iso] of [[21, '2026-11-15T23:30:00.000Z'], [22, '2026-11-16T00:30:00.000Z'], [23, '2026-11-16T12:00:00.000Z']] as const) {
                await parents.save(parents.create({ ...parentOf(n), createdAt: at(iso) }));
            }

            const ids = async (filter: ICondition) => (await parents.findMany(defineQuery({
                filters: filter,
                sorts: { id: 'ASC' },
            }))).data.map((parent) => parent.id).filter((id) => id >= uuid(21));

            // 2026-11-16T02:30+02:00 is 00:30Z
            expect(await ids(eq('createdAt', '2026-11-16T02:30:00+02:00'))).toEqual([uuid(22)]);
            expect(await ids(eq('createdAt', at('2026-11-16T00:30:00Z')))).toEqual([uuid(22)]);
            expect(await ids(gte('createdAt', '2026-11-16T02:00:00+02:00'))).toEqual([uuid(22), uuid(23)]);
            expect(await ids(lt('createdAt', '2026-11-16T00:00:00Z'))).toEqual([uuid(21)]);
            expect(await ids(inArray('createdAt', ['2026-11-16T01:30:00+01:00', '2026-11-16T12:00:00Z']))).toEqual([uuid(22), uuid(23)]);
            expect(await ids(ne('createdAt', '2026-11-16T12:00:00.000Z'))).toEqual([uuid(21), uuid(22)]);
        });

        // PostgreSQL's timestamp(6) keeps microseconds, a JavaScript Date does not
        it.skipIf(driver !== 'postgres')('a date filter compares the microseconds of its value', async () => {
            const { parents } = repositories;
            const { tableName } = fixture.dataSource.getMetadata(fixture.schemas.parent);

            for (const [n, stored] of [[21, '2026-11-15T12:00:00.123456Z'], [22, '2026-11-15T12:00:00.123Z']] as const) {
                await parents.save(parents.create(parentOf(n)));
                await fixture.dataSource.query(`UPDATE "${tableName}" SET created_at = $1::timestamptz WHERE id = $2`, [stored, uuid(n)]);
            }

            const ids = async (filter: ICondition) => (await parents.findMany(defineQuery({
                filters: filter,
                sorts: { id: 'ASC' },
            }))).data.map((parent) => parent.id).filter((id) => id >= uuid(21));

            expect(await ids(eq('createdAt', '2026-11-15T12:00:00.123456Z'))).toEqual([uuid(21)]);
            expect(await ids(eq('createdAt', '2026-11-15T14:00:00.123456+02:00'))).toEqual([uuid(21)]);
            expect(await ids(eq('createdAt', '2026-11-15T12:00:00.123Z'))).toEqual([uuid(22)]);
            expect(await ids(lt('createdAt', '2026-11-15T12:00:00.123456Z'))).toEqual([uuid(22)]);
            expect(await ids(inArray('createdAt', ['2026-11-15T12:00:00.123456Z']))).toEqual([uuid(21)]);
        });

        it('a value on a date column that names no instant is EntityQueryError, never a filter', async () => {
            const { parents } = repositories;

            await parents.save(parents.create(parentOf(21)));

            for (const filter of [
                eq('createdAt', 'not-a-date'),
                ne('createdAt', 'not-a-date'),
                gte('createdAt', 'not-a-date'),
                inArray('createdAt', ['not-a-date', '2026-11-16T12:00:00Z']),
                eq('createdAt', true),
            ]) {
                const error = await parents.findMany(defineQuery({ filters: filter })).then(() => undefined, (e: unknown) => e);

                expect(error).toBeInstanceOf(EntityQueryError);
                expect(error).toMatchObject({ entity: 'parent' });
                expect((error as Error).message).not.toContain('not-a-date');
            }

            const builder = fixture.dataSource.getRepository(fixture.schemas.parent).createQueryBuilder('parent');

            await expect(applyQuery(builder, defineQuery({ filters: eq('createdAt', 'not-a-date') }))).rejects.toBeInstanceOf(EntityQueryError);
            // null stays a filter for an absent value
            expect((await parents.findMany(defineQuery({ filters: eq('createdAt', null) }))).meta.total).toBe(0);
        });
    });
});
