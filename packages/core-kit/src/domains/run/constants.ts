/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

export enum RunStatus {
    QUEUED = 'queued',
    RUNNING = 'running',
    WAITING = 'waiting',
    COMPLETED = 'completed',
    FAILED = 'failed',
    CANCELLED = 'cancelled',
    INTERRUPTED = 'interrupted',
}

/**
 * The fields `GET /runs` filters by (`filter[<field>]`). http's rule and
 * OpenAPI parameter per field fail to compile until they name a new one;
 * edit by hand: `types` of http's `RUN_LIST_SCHEMA` (a text field left out
 * is read as a number or boolean where it parses as one), http's
 * `RunListQuery`, `RunFindFilter` and `toRunListInput()` (MCP `list_runs`),
 * the dashboard's `RunListFilter` and `toRunQuery()`.
 */
export const RUN_LIST_FILTER_FIELDS = ['agent', 'createdAt', 'parent', 'status', 'waiting'] as const;

/** The fields `GET /runs` sorts by (`sort=<field>`, `sort=-<field>`). */
export const RUN_LIST_SORT_FIELDS = ['createdAt'] as const;

/**
 * The wait point kinds `filter[waiting]` takes. Edit by hand for a new one:
 * core's `splitWaitKind()` (it refuses any other kind), the 400 text in
 * http's `list-query.ts`, the parameter's description in http's
 * `trapi.config.ts`, the dashboard's `RunListFilter`.
 */
export const RUN_LIST_WAIT_KINDS = ['approval', 'dispatch'] as const;
