/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { KvEntry } from '@chamvi/core-kit';
import type { QueryBuildInput } from '@rapiq/core';
import type { APIRequestOptions } from '../types.ts';

export type DocEntry = { id: string } & Record<string, unknown>;

/**
 * `T` with every other key of rapiq's build input refused, so neither a
 * wider input nor a built query, which may hold what the route answers 400
 * to, is assignable.
 */
type StateQueryInput<T> = T & { [K in Exclude<keyof QueryBuildInput, keyof T>]?: never };

/** What `GET /agents/:name/state/kv` takes: a page, no filter, no sort. */
export type KvListQuery = StateQueryInput<{
    pagination?: { limit?: number; offset?: number };
}>;

/** The value a document field equals. */
export type DocFilterValue = string | number | boolean | null;

/**
 * The document fields to match by equality: top level only, and not `id`,
 * which is the store id and no field of the document.
 */
export type DocListFilters = {
    [field: string]: DocFilterValue | undefined;
    [nested: `${string}.${string}`]: undefined;
    id?: undefined;
};

/** What `GET /agents/:name/state/collections/:collection` takes: equality filters and a limit, no sort, no offset. */
export type DocListQuery = StateQueryInput<{
    filters?: DocListFilters;
    pagination?: { limit?: number; offset?: undefined };
}>;

export interface IStateAPI {
    /** `GET /agents/:name/state/kv`. */
    getKv(agent: string, query?: KvListQuery, options?: APIRequestOptions): Promise<KvEntry[]>;
    /** `GET /agents/:name/state/collections/:collection`. */
    getDocs(agent: string, collection: string, query?: DocListQuery, options?: APIRequestOptions): Promise<DocEntry[]>;
}
