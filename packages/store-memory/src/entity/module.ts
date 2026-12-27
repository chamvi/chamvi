/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    EntityConflictError,
    EntityDeadlockError,
    EntityNotFoundError,
    EntityQueryError,
} from '@chamvi/errors';
import type {
    EntityFindManyResult,
    EntityRecord,
    EntityWhere,
    IEntityRepository,
} from '@chamvi/store';
import { applyQuery } from '@rapiq/adapter-memory';
import {
    FilterCompoundOperator,
    Filters,
    Query,
    Sorts,
} from '@rapiq/core';
import type { IFilters, IQuery } from '@rapiq/core';
import { MemoryEntityRepository as MemoryRows } from '@repoly/memory';
import { isEqual } from 'smob';
import type { MemoryRegistry } from '../registry/module.ts';
import type { MemoryTransaction } from '../registry/types.ts';
import { toRowReference, toStorageError } from './errors.ts';
import {
    applyChanges,
    assertWhere,
    fromSharedBytes,
    matcherOf,
    sortRows,
    toCondition,
    toInstantConditions,
    toSharedBytes,
    withoutUndefined,
} from './helpers.ts';
import type { MemoryEntityOptions } from './types.ts';

/**
 * The base of every memory repository: repoly's memory repository on the
 * shared `MemoryRegistry` with the rules of `@chamvi/store`'s port over it,
 * so memory and the database repositories behave alike: `save` decides by
 * object identity, errors are those of `@chamvi/errors`, and strings sort
 * by code point, as a database's `COLLATE "C"`.
 */
export class MemoryEntityRepository<T extends EntityRecord> implements IEntityRepository<T> {
    protected entity: string;

    protected registry: MemoryRegistry;

    protected keyFields: string[];

    protected uniqueGroups: string[][];

    /** The unique group `upsert` replaces by, if not the key. */
    protected upsertKey: string[] | undefined;

    /** The fields a filter compares as an instant. */
    protected dates: string[];

    /** The stored rows, bound to `tx` inside a transaction. */
    protected rows: MemoryRows<EntityRecord>;

    protected tx: MemoryTransaction | undefined;

    /** Entity objects from `create()` not saved yet: `save` inserts them. */
    protected created: WeakSet<object>;

    /** The values an entity object had when it was read or last saved. */
    protected snapshots: WeakMap<object, EntityRecord>;

    /** Entity objects read with a field selection: `upsert` and `upsertMany` refuse them. */
    protected partial: WeakSet<object>;

    constructor(options: MemoryEntityOptions<T>) {
        const unique = (options.unique ?? []).map((fields) => fields.map(String));

        this.entity = options.entity;
        this.registry = options.registry;
        this.keyFields = options.key.map(String);
        this.uniqueGroups = [this.keyFields, ...unique];
        this.upsertKey = options.upsertKey?.map(String);
        this.dates = (options.dates ?? []).map(String);
        this.created = new WeakSet();
        this.snapshots = new WeakMap();
        this.partial = new WeakSet();
        this.rows = new MemoryRows<EntityRecord>({
            store: options.registry,
            entity: options.entity,
            primaryProperties: this.keyFields,
            uniqueProperties: unique,
            references: (options.references ?? []).map((reference) => toRowReference(options.entity, reference)),
            isId: () => true,
        });
    }

    async findMany(query: IQuery): Promise<EntityFindManyResult<T>> {
        return this.findManyWhere(query);
    }

    /**
     * `findMany` over the rows `filter` keeps (every row without one): a
     * subclass's finder for a condition rapiq cannot express on every
     * driver.
     */
    protected async findManyWhere(query: IQuery, filter: (row: EntityRecord) => boolean = () => true): Promise<EntityFindManyResult<T>> {
        const filters = toInstantConditions(query.filters, this.dates, this.entity) as IFilters;
        const rows = await this.call((repository) => repository.findManyBy(filters));
        // sorted here by code point (rapiq's memory adapter compares UTF-16 units), paged by rapiq
        const output = applyQuery(new Query({
            fields: query.fields,
            filters: new Filters(FilterCompoundOperator.AND, []),
            relations: query.relations,
            pagination: query.pagination,
            sorts: new Sorts(),
        }), sortRows(rows.filter(filter), query.sorts.value), { caseSensitive: true });
        const data = output.data.map((row) => this.toEntity(row));

        // a row of some fields only: an upsert of it would clear the others
        if (query.fields.value.length > 0) {
            for (const entity of data) {
                this.partial.add(entity);
            }
        }

        return { data, meta: { total: output.total, ...output.pagination } };
    }

    async findOneById(id: string): Promise<T | null> {
        // no key matches no row: never the first row of a where without a condition
        if (id === undefined || id === null) {
            throw new EntityQueryError({ entity: this.entity });
        }

        return this.findOneBy({ [this.keyFields[0]!]: id } as EntityWhere<T>);
    }

    async findOneBy(where: EntityWhere<T>): Promise<T | null> {
        assertWhere(this.entity, where);

        const row = await this.call((repository) => repository.findOneBy(toCondition(where)));

        return row && this.toEntity(row);
    }

    async findManyBy(where: EntityWhere<T>): Promise<T[]> {
        assertWhere(this.entity, where);

        // rapiq compares a list value by value, for each row: a long one is looked up here
        const [lists, values] = [true, false].map((isList) => (
            Object.fromEntries(Object.entries(where).filter(([, value]) => Array.isArray(value) === isList))
        ));
        const rows = await this.call((repository) => repository.findManyBy(toCondition(values!)));

        return rows.filter(matcherOf(lists!)).map((row) => this.toEntity(row));
    }

    create(data: Partial<T>): T {
        const entity = structuredClone(data) as T;

        this.created.add(entity);

        return entity;
    }

    merge(entity: T, data: Partial<T>): T {
        return Object.assign(entity, structuredClone(data));
    }

    async save(entity: T): Promise<T> {
        if (!this.tx) {
            return this.transaction((repository) => repository.save(entity));
        }

        if (this.created.has(entity)) {
            return this.write(entity, (repository) => repository.insert(toSharedBytes(withoutUndefined(entity))));
        }

        const key = Object.fromEntries(this.keyFields.map((field) => [field, entity[field]]));
        const stored = await this.call((repository) => repository.findOneBy(toCondition(key)));

        if (!stored) {
            throw new EntityNotFoundError({ entity: this.entity });
        }

        const snapshot = this.snapshots.get(entity);
        const row = snapshot ? applyChanges(stored, snapshot, entity) : withoutUndefined(entity);

        // the whole row: repoly's `save` keeps the stored value of a property that was cleared
        return this.write(entity, (repository) => repository.upsert(toSharedBytes(row)));
    }

    async upsert(entity: T): Promise<T> {
        this.assertWhole([entity]);

        if (!this.tx) {
            return this.transaction((repository) => repository.upsert(entity));
        }

        const row = await this.toRow(entity);

        return this.write(entity, (repository) => repository.upsert(toSharedBytes(row), { by: this.upsertKey }));
    }

    /** The row `upsert` stores for an entity: a subclass adds what the store generates. */
    protected async toRow(entity: T): Promise<EntityRecord> {
        return withoutUndefined(entity);
    }

    async upsertMany(entities: T[]): Promise<T[]> {
        this.assertWhole(entities);

        return this.transaction(async (repository) => {
            const stored: T[] = [];

            for (const entity of entities) {
                stored.push(await repository.upsert(entity));
            }

            return stored;
        });
    }

    async remove(entity: T): Promise<void> {
        await this.change((repository) => repository.remove(entity));
    }

    async removeMany(entities: T[]): Promise<void> {
        await this.change((repository) => repository.removeMany(entities));
    }

    async removeManyBy(where: EntityWhere<T>): Promise<number> {
        assertWhere(this.entity, where, true);

        return this.change((repository) => repository.removeManyBy(toCondition(where)));
    }

    async validateRelations(data: Partial<T>): Promise<void> {
        await this.assertOpen();
        // a copy: repoly attaches the referenced rows
        await this.call((repository) => repository.validateRelations({ ...data }));
    }

    /** As a database's unique index: a group with an unset value never conflicts, unlike repoly's own check. */
    async checkUniqueness(data: Partial<T>, existing?: T): Promise<void> {
        await this.assertOpen();

        for (const fields of this.uniqueGroups) {
            const unset = fields.some((field) => data[field] === undefined || data[field] === null);

            if (unset) {
                continue;
            }

            const where = toCondition(Object.fromEntries(fields.map((field) => [field, data[field]])));
            const rows = await this.call((repository) => repository.findManyBy(where));

            const taken = rows.some((row) => !existing || this.keyFields.some((field) => !isEqual(row[field], existing[field])));

            if (taken) {
                throw new EntityConflictError({ entity: this.entity });
            }
        }
    }

    async transaction<R>(fn: (repository: this) => Promise<R>): Promise<R> {
        if (this.tx) {
            await this.assertOpen();

            return fn(this);
        }

        let transaction: MemoryTransaction | undefined;

        try {
            // the lock of a read holds off no insert of a row referencing it, as `FOR NO KEY UPDATE`
            return await this.rows.transaction(async (rows) => {
                transaction = {
                    rows,
                    undo: [],
                    aborted: Promise.withResolvers<never>(),
                };
                transaction.aborted.promise.catch(() => undefined);

                try {
                    return await fn(this.bind(transaction));
                } finally {
                    // before repoly ends it: what the end refuses is recognized by this
                    transaction.ended = true;
                }
            }, { lock: 'write-non-key' });
        } catch (error) {
            for (const step of transaction?.undo.toReversed() ?? []) {
                step();
            }

            transaction!.rolledBack = true;

            throw toStorageError(error, this.entity);
        }
    }

    /**
     * A copy of this repository bound to the transaction; it shares the
     * identity marks of `create()` and the read snapshots.
     */
    protected bind(transaction: MemoryTransaction): this {
        const bound = Object.create(Object.getPrototypeOf(this)) as this;

        return Object.assign(bound, this, { tx: transaction, rows: this.rows.withTransaction(transaction.rows) });
    }

    /**
     * A child repository of this aggregate (another table of it) bound to
     * the transaction `bind()` binds this repository to: a subclass with
     * child repositories binds each in its `bind()`, so `fn` gets them in
     * the same transaction.
     */
    protected bindChild<R extends MemoryEntityRepository<any>>(child: R, transaction: MemoryTransaction): R {
        return child.bind(transaction);
    }

    /** Refuses a call that may reach no row once the transaction ended or was refused a write: repoly refuses only the others. */
    protected async assertOpen(): Promise<void> {
        if (this.tx?.ended) {
            throw new EntityDeadlockError({ entity: this.entity });
        }

        if (this.tx) {
            await Promise.race([this.tx.aborted.promise, Promise.resolve()]);
        }
    }

    /**
     * Run a call of repoly's repository; its errors become the storage
     * errors, also the refusal of a call that outlived its transaction.
     */
    protected async call<R>(fn: (rows: MemoryRows<EntityRecord>) => Promise<R>): Promise<R> {
        try {
            return await (this.tx ? Promise.race([fn(this.rows), this.tx.aborted.promise]) : fn(this.rows));
        } catch (error) {
            throw this.tx?.ended && error instanceof TypeError ?
                new EntityDeadlockError({ entity: this.entity }) :
                toStorageError(error, this.entity);
        }
    }

    /**
     * `call` for a write: a refused one ends the transaction in repoly, and
     * here also the calls of it that still wait for a lock, which repoly
     * leaves waiting until `fn` settles.
     */
    protected async change<R>(fn: (rows: MemoryRows<EntityRecord>) => Promise<R>): Promise<R> {
        try {
            return await this.call(fn);
        } catch (error) {
            this.tx?.aborted.reject(error);

            throw error;
        }
    }

    /**
     * Run a write of the entity and mark it as read with its current
     * values; a rollback of the transaction restores its marks, so a retry
     * behaves as the first attempt (a created entity inserts, a read entity
     * writes its change).
     */
    protected async write(entity: T, fn: (rows: MemoryRows<EntityRecord>) => Promise<EntityRecord>): Promise<T> {
        const row = await this.change(fn);

        if (!this.tx?.rolledBack) {
            const created = this.created.delete(entity);
            const snapshot = this.snapshots.get(entity);

            this.snapshots.set(entity, structuredClone(entity));
            this.tx?.undo.push(() => {
                if (created) {
                    this.created.add(entity);
                }

                if (snapshot) {
                    this.snapshots.set(entity, snapshot);
                } else {
                    this.snapshots.delete(entity);
                }
            });
        }

        return this.toEntity(row);
    }

    /** The copy of a stored row, remembered as read: its `save` updates. */
    protected toEntity(row: EntityRecord): T {
        const entity = fromSharedBytes(row);

        this.snapshots.set(entity, structuredClone(entity));

        return entity as T;
    }

    /**
     * Refuses an entity read with a field selection (`EntityQueryError`):
     * an upsert writes the whole row, so it would clear the unselected
     * fields.
     */
    protected assertWhole(entities: T[]): void {
        const partial = entities.some((entity) => this.partial.has(entity));

        if (partial) {
            throw new EntityQueryError({ entity: this.entity });
        }
    }
}
