/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { FieldType } from '@rapiq/core';
import type { ObjectLiteral } from 'typeorm';

export type ApplyQueryOptions = {
    /**
     * Public field paths and the entity property each reads, e.g.
     * `{ 'claim.owner': 'claimOwner' }` (a repository's `fields`); a path
     * not listed is the property of the same name.
     */
    fields?: Record<string, string>;
    /** The entity's label in a refusal (`EntityQueryError`); default the entity's metadata name. */
    entity?: string;
};

/** The page `applyQuery` put on the query builder, and the step that finishes the fetched rows. */
export type ApplyQueryResult = {
    limit?: number;
    offset?: number;
    /**
     * Finishes the entities the builder fetched (`getMany()`, never raw
     * rows), in place: removes each value its field condition denies, the
     * internal fields and the columns read only for a condition. Await it
     * before the rows leave the server; a check that needs such a column
     * runs before it.
     */
    complete: (entities: ObjectLiteral[]) => Promise<void>;
};

/**
 * What `validateEntitySchemas` reads of a list schema: the shape
 * `defineSchema()` of `@chamvi/http` builds (`ListSchema`), structurally.
 */
export type EntityListSchema = {
    /** Names the schema in an error; default the entity's name. */
    name?: string | undefined;
    /** The entity: its class, its `EntitySchema` or its name. */
    entity?: string | object | undefined;
    fields: readonly string[];
    filters: readonly string[];
    /** Per typed filter, the type its values are read as. */
    types?: Readonly<Record<string, FieldType>> | undefined;
    /** The filters that are JSON array columns. */
    arrays?: readonly string[] | undefined;
    sorts: readonly string[];
    sort: Readonly<Record<string, string>>;
    key: readonly string[];
    relations: readonly string[];
};
