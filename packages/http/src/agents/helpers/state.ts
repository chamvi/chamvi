/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { BadRequestError } from '@chamvi/errors';
import {
    and,
    defineQuery,
    defineSchema,
    deriveFieldTypesFromJsonSchema,
    eq,
} from '@rapiq/core';
import type { IFilter, IQuery } from '@rapiq/core';
import type { StandardJSONSchemaV1, StandardSchemaV1 } from '@standard-schema/spec';
import { isObject } from 'smob';
import { DEFAULT_PAGE_LIMIT } from '../../app/constants.ts';
import { decodeFlatQuery } from '../../query/helpers.ts';
import type { StateDocumentView } from '../types.ts';

const KV_LIST_QUERY_SCHEMA = defineSchema({
    filters: { allowed: [] },
    sorts: { allowed: [] },
    throwOnFailure: true,
});

/**
 * The string fields of a collection's documents, as its schema stores them
 * (the JSON Schema of its output); none without a schema or where it has no
 * such JSON Schema. Only plain `string`: rapiq rewrites the operand of a
 * `format` or an `enum`, which the stored text would not equal, and any
 * other type would refuse the double-quoted form.
 */
function stringFieldsOf(schema: StandardSchemaV1 | undefined): Record<string, 'string'> {
    const converter = (schema?.['~standard'] as Partial<StandardJSONSchemaV1.Props> | undefined)?.jsonSchema;

    if (!converter) {
        return {};
    }

    try {
        const types = Object.entries(deriveFieldTypesFromJsonSchema(converter.output({ target: 'draft-07' })));

        return Object.fromEntries(types.filter(([, { type }]) => type === 'string').map(([field]) => [field, 'string']));
    } catch {
        // not representable as JSON Schema, or no object with properties
        return {};
    }
}

/**
 * A collection filter value: rapiq coerces `42`, `007`, `true` and `null`
 * of a field that is no declared string (and `null` of any), so one pair of
 * double quotes marks a string that keeps its text (`"42"` -> `'42'`);
 * everything else is rapiq's value.
 */
function collectionFilterValue(value: unknown): unknown {
    if (typeof value === 'string' && value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
        return value.slice(1, -1);
    }

    return value;
}

/** A KV list query: `page[limit]` (default 50, at most 100) and `page[offset]`, no filter, no sort. */
export function parseKvListQuery(searchParams: URLSearchParams): IQuery {
    const decoded = decodeFlatQuery(searchParams, KV_LIST_QUERY_SCHEMA);

    if (decoded.filters.length > 0) {
        throw new BadRequestError({ message: 'The kv listing takes no filter.' });
    }

    return defineQuery({ pagination: { limit: decoded.limit ?? DEFAULT_PAGE_LIMIT, offset: decoded.offset ?? 0 } });
}

/**
 * A collection list query: top-level `eq` filters on document keys, each
 * once (not `id`, the store id), a double-quoted value as a string; a
 * limit; no offset, no sort. A field `schema` (the declared collection's)
 * stores as a string takes its value as text.
 */
export function parseCollectionQuery(searchParams: URLSearchParams, schema?: StandardSchemaV1): IQuery {
    const decoded = decodeFlatQuery(searchParams, defineSchema({
        sorts: { allowed: [] },
        types: stringFieldsOf(schema),
        throwOnFailure: true,
    }));
    const seen = new Set<string>();
    const filters: IFilter[] = [];

    for (const filter of decoded.filters) {
        if (filter.operator !== 'eq') {
            throw new BadRequestError({ message: 'Only top-level equality filters are supported.' });
        }

        if (filter.field === 'id') {
            // `id` on the wire is the store id, which a document filter cannot match
            throw new BadRequestError({ message: 'filter[id] is not supported: id is the store id, not a document field.' });
        }

        if (seen.has(filter.field)) {
            throw new BadRequestError({ message: `filter[${filter.field}] may be given once.` });
        }

        seen.add(filter.field);
        filters.push(eq(filter.field, collectionFilterValue(filter.value)));
    }

    if (decoded.offset !== undefined && decoded.offset > 0) {
        throw new BadRequestError({ message: 'page[offset] is not supported for state collections.' });
    }

    return defineQuery({
        ...(filters.length > 0 ? { filters: and(...filters) } : {}),
        pagination: { limit: decoded.limit ?? DEFAULT_PAGE_LIMIT },
    });
}

/** A stored document on the wire: its fields plus the store `id` (which wins over a field named `id`). */
export function serializeDoc(entry: { id: string; doc: unknown }): StateDocumentView {
    return isObject(entry.doc) ? { ...entry.doc, id: entry.id } : { id: entry.id, doc: entry.doc };
}
