/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    RUN_LIST_FILTER_FIELDS,
    RUN_LIST_SORT_FIELDS,
    RUN_LIST_WAIT_KINDS,
    RunStatus,
} from '@chamvi/core-kit';
import type { RunListFilterField } from '@chamvi/core-kit';
import { BadRequestError } from '@chamvi/errors';
import {
    defineSchema,
    eq,
    gte,
    inArray,
    lte,
} from '@rapiq/core';
import type { FieldType, IFilter } from '@rapiq/core';
import { DEFAULT_PAGE_LIMIT } from '../../app/constants.ts';
import { decodeFlatQuery } from '../../query/helpers.ts';
import type { RunListInput } from '@chamvi/core';
import type { RunFindFilter } from '../types.ts';

const RUN_LIST_SCHEMA = defineSchema({
    filters: { allowed: [...RUN_LIST_FILTER_FIELDS] },
    sorts: { allowed: [...RUN_LIST_SORT_FIELDS] },
    // every value stays the text the wire carries (an agent `007`): a field without a type would be read as a
    // number or boolean where it parses as one, so a new filter field fails to compile until it has one
    types: {
        agent: 'string',
        createdAt: 'string',
        parent: 'string',
        status: 'string',
        waiting: 'string',
    } satisfies Record<RunListFilterField, FieldType>,
    throwOnFailure: true,
});

const RUN_STATUSES = new Set<string>(Object.values(RunStatus));

const SORT_FIELDS: ReadonlySet<string> = new Set(RUN_LIST_SORT_FIELDS);

const WAIT_KINDS: ReadonlySet<unknown> = new Set(RUN_LIST_WAIT_KINDS);

/**
 * An ISO 8601 instant: a calendar day, a time to the minute or finer (at
 * most milliseconds, the stored precision) and an offset (`Z` or `+hh:mm`).
 */
const INSTANT_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;

const CREATED_AT_MESSAGE = 'filter[createdAt] takes a lower (>=) and an upper (<=) bound, each an ISO 8601 instant with a time and an offset.';

/**
 * The instant a `filter[createdAt]` bound names, else 400: `Date` would
 * roll `2026-02-30` over to March, so the day must exist as written.
 */
function instantOf(value: unknown): Date {
    const match = typeof value === 'string' ? INSTANT_PATTERN.exec(value) : null;
    const date = match ? new Date(value as string) : undefined;

    if (!match || !date || Number.isNaN(date.getTime())) {
        throw new BadRequestError({ message: CREATED_AT_MESSAGE });
    }

    const [, year, month, day] = match.map(Number);
    const calendar = new Date(Date.UTC(year!, month! - 1, day!));

    if (calendar.getUTCMonth() !== month! - 1 || calendar.getUTCDate() !== day) {
        throw new BadRequestError({ message: CREATED_AT_MESSAGE });
    }

    return date;
}

/**
 * The one name or id a filter on a string field takes, else 400. A bare
 * `null` is rapiq's null check on every type; the field is never null, so
 * it reads as the name `null`.
 */
function textOf(filter: IFilter, message: string): string {
    if (filter.operator === 'eq' && (typeof filter.value === 'string' || filter.value === null)) {
        return String(filter.value);
    }

    throw new BadRequestError({ message });
}

/**
 * Per filter field of core-kit's vocabulary: the decoded filter as a filter
 * on the run's fields, else 400.
 */
const RUN_FILTER_RULES: Record<RunListFilterField, (filter: IFilter) => IFilter> = {
    /** One agent name. */
    agent: (filter) => eq('agent', textOf(filter, 'filter[agent] takes one agent name.')),
    /** `gte` or `lte` an instant, as a `Date`. */
    createdAt: (filter) => {
        if (filter.operator === 'gte') {
            return gte('createdAt', instantOf(filter.value));
        }

        if (filter.operator === 'lte') {
            return lte('createdAt', instantOf(filter.value));
        }

        throw new BadRequestError({ message: CREATED_AT_MESSAGE });
    },
    /** One run id, on `parentRunId`. */
    parent: (filter) => eq('parentRunId', textOf(filter, 'filter[parent] takes one run id.')),
    /** Run statuses, as `in`. */
    status: (filter) => {
        const { value } = filter;
        let values: unknown[] | undefined;

        if (filter.operator === 'eq') {
            values = [value];
        } else if (filter.operator === 'in' && Array.isArray(value)) {
            values = value;
        }

        const hasInvalidStatus = values !== undefined &&
            values.some((item) => !(typeof item === 'string' && RUN_STATUSES.has(item)));

        if (!values || hasInvalidStatus) {
            throw new BadRequestError({ message: 'filter[status] takes run statuses.' });
        }

        return inArray('status', values);
    },
    /** One wait point kind. */
    waiting: (filter) => {
        if (filter.operator !== 'eq' || !WAIT_KINDS.has(filter.value)) {
            throw new BadRequestError({ message: 'filter[waiting] takes approval or dispatch.' });
        }

        return filter;
    },
};

function isRunListFilterField(field: string): field is RunListFilterField {
    return Object.hasOwn(RUN_FILTER_RULES, field);
}

/** A decoded `GET /runs` filter checked by its field's rule, else 400. */
function checkRunFilter(filter: IFilter): IFilter {
    const { field } = filter;

    if (!isRunListFilterField(field)) {
        // the schema refuses such a key first
        throw new BadRequestError({ message: `filter[${field}] is not supported.` });
    }

    return RUN_FILTER_RULES[field](filter);
}

/** 400 for a `createdAt` lower bound after its upper bound; the message names the key only. */
function assertCreatedAtRange(filters: readonly IFilter[]): void {
    const boundOf = (operator: string) => filters.find((filter) => filter.field === 'createdAt' && filter.operator === operator)?.value as Date | undefined;
    const lower = boundOf('gte');
    const upper = boundOf('lte');

    if (lower && upper && lower.getTime() > upper.getTime()) {
        throw new BadRequestError({ message: 'filter[createdAt] has its lower bound after its upper bound.' });
    }
}

/**
 * `GET /runs` query, decoded with rapiq and checked: one agent, one parent
 * run, statuses, one wait point kind, each given once, and at most one
 * lower and one upper `createdAt` bound (both inclusive, in order), joined
 * with `and`; a page; `sort=createdAt` only.
 */
export function parseRunListQuery(searchParams: URLSearchParams): RunListInput {
    const decoded = decodeFlatQuery(searchParams, RUN_LIST_SCHEMA);
    const seen = new Set<string>();
    const filters: IFilter[] = [];
    let agent: string | undefined;

    for (const filter of decoded.filters) {
        // createdAt takes one bound of each kind; the operator is checked with the value
        const key = filter.field === 'createdAt' ? `createdAt:${filter.operator}` : filter.field;

        if (seen.has(key)) {
            throw new BadRequestError({
                message: filter.field === 'createdAt' ?
                    'filter[createdAt] may be given once per bound.' :
                    `filter[${filter.field}] may be given once.`,
            });
        }

        seen.add(key);

        const checked = checkRunFilter(filter);

        if (checked.field === 'agent') {
            agent = checked.value as string;
        }

        filters.push(checked);
    }

    assertCreatedAtRange(filters);

    const [sort, ...others] = decoded.sorts;

    if (others.length > 0 || (sort && !SORT_FIELDS.has(sort.name))) {
        throw new BadRequestError({ message: 'Only sort=createdAt or sort=-createdAt is supported.' });
    }

    return {
        filters,
        ...(agent !== undefined ? { agent } : {}),
        limit: decoded.limit ?? DEFAULT_PAGE_LIMIT,
        offset: decoded.offset ?? 0,
        sorts: sort ? { [sort.name]: sort.operator } : {},
    };
}

/**
 * A run listing's request from an already validated filter (MCP
 * `list_runs`): the same rapiq filters `parseRunListQuery` builds.
 */
export function toRunListInput(filter: RunFindFilter): RunListInput {
    const filters: IFilter[] = [];

    if (filter.agent !== undefined) {
        filters.push(eq('agent', filter.agent));
    }

    if (filter.parent !== undefined) {
        filters.push(eq('parentRunId', filter.parent));
    }

    if (filter.status !== undefined) {
        filters.push(inArray('status', [...filter.status]));
    }

    if (filter.waiting !== undefined) {
        filters.push(eq('waiting', filter.waiting));
    }

    return {
        filters,
        ...(filter.agent !== undefined ? { agent: filter.agent } : {}),
        limit: filter.limit,
        offset: filter.offset,
        sorts: filter.order === 'desc' ? { createdAt: 'DESC' } : {},
    };
}
