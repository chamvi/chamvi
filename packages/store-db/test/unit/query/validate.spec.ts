/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    afterAll,
    beforeAll,
    describe,
    expect,
    it,
} from 'vitest';
import { DataSource, EntitySchema } from 'typeorm';
import { DatabaseOptionsError } from '../../../src/error/index.ts';
import { validateEntitySchemas } from '../../../src/query/index.ts';
import type { EntityListSchema } from '../../../src/query/index.ts';
import { openFixtureDataSource } from '../../utils/entity/data-source.ts';
import type { FixtureDataSource } from '../../utils/entity/data-source.ts';

/** A list schema as `defineSchema()` of `@chamvi/http` builds one: the check reads it structurally. */
function schemaOf(overrides: Partial<EntityListSchema>): EntityListSchema {
    return {
        name: 'children',
        entity: 'fixture_child',
        fields: ['id', 'label'],
        filters: ['label', 'parentId'],
        sorts: ['label'],
        sort: { label: 'ASC' },
        key: ['id'],
        relations: ['parent'],
        ...overrides,
    };
}

function failure(fixture: FixtureDataSource, schema: EntityListSchema): string {
    try {
        validateEntitySchemas(fixture.dataSource, [schema]);
    } catch (error) {
        expect(error).toBeInstanceOf(DatabaseOptionsError);

        return (error as Error).message;
    }

    return expect.unreachable('expected a refusal');
}

describe('validateEntitySchemas', () => {
    let fixture: FixtureDataSource;

    beforeAll(async () => {
        fixture = await openFixtureDataSource('better-sqlite3', { guard: true });
    });

    afterAll(async () => {
        await fixture?.dataSource.destroy();
    });

    it('accepts schemas whose fields, filters, sorts, key and relations the entity has, by name or by target', () => {
        expect(() => validateEntitySchemas(fixture.dataSource, [
            schemaOf({}),
            schemaOf({
                entity: fixture.schemas.parent,
                relations: [],
                filters: ['name', 'createdAt'],
                fields: [],
                sorts: ['createdAt'],
                sort: {},
            }),
        ])).not.toThrow();
    });

    it.each([
        ['a field', { fields: ['id', 'secret'] }, 'secret'],
        ['a filter', { filters: ['secret'] }, 'secret'],
        ['a sort', { sorts: ['secret'] }, 'secret'],
        ['a default sort', { sort: { secret: 'DESC' } }, 'secret'],
        ['a key', { key: ['secret'] }, 'secret'],
        ['a relation', { relations: ['other'] }, 'other'],
    ] as const)('a schema naming %s the entity lacks is refused, naming the schema and the field', (_, overrides, field) => {
        const message = failure(fixture, schemaOf(overrides as Partial<EntityListSchema>));

        expect(message).toContain('"children"');
        expect(message).toContain(`"${field}"`);
    });

    it('a relation that is a column, not a relation of the entity, is refused', () => {
        expect(failure(fixture, schemaOf({ relations: ['label'] }))).toContain('"label"');
    });

    it('a filter on the relation itself is refused: a relation filters by its join column', () => {
        expect(failure(fixture, schemaOf({ filters: ['parent'] }))).toContain('"parent"');
    });

    describe('filter types', () => {
        const parents = (types: EntityListSchema['types'], arrays?: string[]) => schemaOf({
            name: 'parents',
            entity: fixture.schemas.parent,
            fields: [],
            filters: Object.keys(types ?? {}),
            sorts: [],
            sort: {},
            relations: [],
            types,
            ...(arrays && { arrays }),
        });

        it.each([
            [{
                name: 'string',
                counter: 'integer',
                createdAt: 'date',
                id: { type: 'string', format: 'uuid' },
            }],
            // narrowing: fewer values than the column holds
            [{
                name: { type: 'string', enum: ['a', 'b'] },
                counter: { type: 'integer', enum: [1, 2] },
                createdAt: { type: 'string', format: 'date-time' },
                // a value that is no uuid matches no row, so a plain string is no contradiction
                id: 'string',
            }],
        ] as const)('accepts types that match or narrow the column (%#)', (types) => {
            expect(() => validateEntitySchemas(fixture.dataSource, [parents(types as unknown as EntityListSchema['types'])])).not.toThrow();
        });

        it.each([
            ['integer', 'name'],
            ['string', 'counter'],
            ['number', 'counter'],
            ['string', 'createdAt'],
            ['integer', 'id'],
        ] as const)('refuses %s on the column of %s, naming the schema, the field and both types', (type, field) => {
            const message = failure(fixture, parents({ [field]: type }));

            expect(message).toContain('"parents"');
            expect(message).toContain(`"${field}"`);
            expect(message).toContain(`${type},`);
        });

        it('checks a column of a related entity too, and json on an array column of text', () => {
            expect(failure(fixture, schemaOf({ filters: ['parent.counter'], types: { 'parent.counter': 'string' } }))).toContain('"parent.counter"');
            expect(() => validateEntitySchemas(fixture.dataSource, [parents({ note: 'json' }, ['note'])])).not.toThrow();
            expect(failure(fixture, parents({ note: 'json' }))).toContain('"note"');
        });

        it('leaves a transformed column and a type no field type describes unchecked', async () => {
            const target = new EntitySchema<{
                id: string; 
                amount: string; 
                tags: string[] 
            }>({
                name: 'typed',
                columns: {
                    id: { type: 'uuid', primary: true },
                    amount: { type: 'numeric' },
                    tags: { type: 'varchar', transformer: { to: (value: string[]) => value.join(), from: (value: string) => value.split(',') } },
                },
            });
            const dataSource = new DataSource({
                type: 'better-sqlite3', 
                database: ':memory:', 
                entities: [target], 
            });

            await dataSource.initialize();

            try {
                expect(() => validateEntitySchemas(dataSource, [schemaOf({
                    entity: target,
                    fields: [],
                    filters: ['amount', 'tags'],
                    sorts: [],
                    sort: {},
                    relations: [],
                    types: { amount: 'string', tags: 'json' },
                })])).not.toThrow();
            } finally {
                await dataSource.destroy();
            }
        });
    });

    it('a schema of an entity the database does not hold, or of none, is refused', () => {
        expect(failure(fixture, schemaOf({ entity: 'unknown_entity' }))).toContain('"children"');

        const unnamed = failure(fixture, schemaOf({ name: undefined, entity: undefined }));

        expect(unnamed).toContain('names no entity');
    });
});
