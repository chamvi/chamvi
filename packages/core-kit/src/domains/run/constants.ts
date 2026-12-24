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

/** The fields `GET /runs` filters by (`filter[<field>]`). */
export const RUN_LIST_FILTER_FIELDS = ['agent', 'createdAt', 'parent', 'status', 'waiting'] as const;

/** The fields `GET /runs` sorts by (`sort=<field>`, `sort=-<field>`). */
export const RUN_LIST_SORT_FIELDS = ['createdAt'] as const;

/** The wait point kinds `filter[waiting]` takes. */
export const RUN_LIST_WAIT_KINDS = ['approval', 'dispatch'] as const;
