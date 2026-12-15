/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { useTableSortState } from '@vuecs/table';
import {
    computed,
    onScopeDispose,
    ref,
    shallowRef,
    watch,
} from 'vue';
import type { Ref } from 'vue';
import type { RunStatusLiteral } from '@chamvi/core-kit';
import type {
    ApiError,
    IClient,
    RunPage,
    RunWire,
} from '@chamvi/http-kit';
import { createPoller } from '@chamvi/ui-kit';
import { asApiError, retryDelayOf } from '@chamvi/http-kit';
import { ACTIVITY_LIMIT } from '../agents/constants.ts';
import { summarizeActivity } from '../agents/helpers/index.ts';
import type { Activity } from '../agents/types.ts';
import { openRunStream } from '../sse/module.ts';
import type { IRunStream, RunStreamOptions } from '../sse/types.ts';
import {
    RUN_CHILDREN_LIMIT,
    RUN_COUNTS_POLL_MS,
    RUN_LIST_POLL_MS,
} from './constants.ts';
import { isSettled, lastStepIndex, mergeRunEvent } from './helpers/index.ts';
import type { RunDetailState, RunListFilter } from './types.ts';
import { toRunQuery } from './query.ts';

/** One page of runs in the filter's order, polled every `RUN_LIST_POLL_MS` while the scope lives. */
export function useRunList(client: IClient, filter: Ref<RunListFilter>) {
    const page = shallowRef<RunPage>();
    const error = shallowRef<ApiError>();
    const loading = ref(false);

    const poller = createPoller(async () => {
        loading.value = true;

        const asked = filter.value;

        try {
            const answer = await client.run.getMany(toRunQuery(asked));

            // the filter changed meanwhile and asks again: this page is another list's, and a correction of its offset too
            if (filter.value !== asked) {
                return undefined;
            }

            page.value = answer;
            error.value = undefined;

            return undefined;
        } catch (e) {
            error.value = asApiError(e);

            return retryDelayOf(error.value);
        } finally {
            loading.value = false;
        }
    }, RUN_LIST_POLL_MS);

    watch(filter, () => {
        void poller.refresh();
    }, { deep: true });
    poller.start();
    onScopeDispose(() => poller.stop());

    return {
        page,
        error,
        loading,
        refresh: () => poller.refresh(),
    };
}

/**
 * The order of a run list as a table's `v-model:sort`, kept in the filter and
 * so in the route query: by start only (all the API sorts by), newest first
 * unless the reader asks for the oldest. `update` writes the changed part.
 */
export function useRunSort(filter: Ref<RunListFilter>, update: (next: Pick<RunListFilter, 'sort'>) => void) {
    return useTableSortState({
        values: computed((): Record<string, string> => (filter.value.sort ? { sort: filter.value.sort } : {})),
        set: ({ sort }) => update({ sort: sort === 'createdAt' ? sort : undefined }),
    }, { allowed: ['createdAt'], fallback: [{ key: 'createdAt', direction: 'desc' }] }).state;
}

/**
 * Every agent's run totals for `statuses` (one `limit: 1` query each, the
 * page's `total`), refreshed together every `RUN_COUNTS_POLL_MS`: one
 * poller instead of one per counter, so the runs page stays far below the
 * app's per-IP rate limit. A failed pass keeps the last totals.
 */
export function useRunCounts(client: IClient, statuses: readonly RunStatusLiteral[]) {
    const counts = shallowRef<Partial<Record<RunStatusLiteral, number>>>({});
    const error = shallowRef<ApiError>();
    const poller = createPoller(async () => {
        try {
            const pages = await Promise.all(statuses.map((status) => client.run.getMany(toRunQuery({ status: [status], limit: 1 }))));

            counts.value = Object.fromEntries(statuses.map((status, i) => [status, pages[i]!.meta.total]));
            error.value = undefined;

            return undefined;
        } catch (e) {
            error.value = asApiError(e);

            return retryDelayOf(error.value);
        }
    }, RUN_COUNTS_POLL_MS);

    poller.start();
    onScopeDispose(() => poller.stop());

    return { counts, error };
}

/** The last 24 h over every agent, from the newest `ACTIVITY_LIMIT` runs (the API has no time filter). */
export function useRunActivity(client: IClient) {
    const activity = shallowRef<Activity>(summarizeActivity([], Date.now(), ACTIVITY_LIMIT));
    const error = shallowRef<ApiError>();
    const poller = createPoller(async () => {
        try {
            const page = await client.run.getMany(toRunQuery({ limit: ACTIVITY_LIMIT, offset: 0 }));

            activity.value = summarizeActivity(page.data, Date.now(), ACTIVITY_LIMIT);
            error.value = undefined;

            return undefined;
        } catch (e) {
            error.value = asApiError(e);

            return retryDelayOf(error.value);
        }
    }, RUN_COUNTS_POLL_MS);

    poller.start();
    onScopeDispose(() => poller.stop());

    return { activity, error };
}

/**
 * The runs `runId` dispatched (`filter[parent]`, newest first), polled
 * every `RUN_LIST_POLL_MS` and refetched on another id and whenever
 * `parent` (the viewed run, live over its stream) changes, since a child
 * settling updates the parent's `subtreeUsage` (a `run.updated` of the
 * replica it settled on; the poll covers the others). A 403 sets `forbidden`
 * (an agent-scoped reader cannot list across agents) and drops the page.
 */
export function useRunChildren(client: IClient, runId: Ref<string>, parent?: Ref<RunWire | undefined>) {
    const page = shallowRef<RunPage>();
    const error = shallowRef<ApiError>();
    const forbidden = ref(false);

    const poller = createPoller(async () => {
        const id = runId.value;

        try {
            const next = await client.run.getMany(toRunQuery({ parent: id, limit: RUN_CHILDREN_LIMIT }));

            if (id !== runId.value) {
                return undefined;
            }

            page.value = next;
            error.value = undefined;
            forbidden.value = false;

            return undefined;
        } catch (e) {
            if (id !== runId.value) {
                return undefined;
            }

            error.value = asApiError(e);
            forbidden.value = error.value.status === 403;

            if (forbidden.value) {
                page.value = undefined;
            }

            return retryDelayOf(error.value);
        }
    }, RUN_LIST_POLL_MS);

    watch(runId, () => {
        page.value = undefined;
        forbidden.value = false;
        void poller.refresh();
    });

    if (parent) {
        watch(parent, (next, previous) => {
            if (next && previous && next.id === previous.id) {
                void poller.refresh();
            }
        });
    }

    poller.start();
    onScopeDispose(() => poller.stop());

    return {
        page,
        error,
        forbidden,
        refresh: () => poller.refresh(),
    };
}

export type RunDetailDeps = {
    openStream?: (options: RunStreamOptions) => IRunStream;
};

/**
 * A run with its steps, then live over SSE after the last step loaded (a
 * settled run is not streamed); the stream closes on another id and on
 * scope dispose.
 */
export function useRunDetail(client: IClient, runId: Ref<string>, deps: RunDetailDeps = {}) {
    const open = deps.openStream ?? openRunStream;
    const state = shallowRef<RunDetailState>();
    const error = shallowRef<ApiError>();
    const live = ref(false);
    let stream: IRunStream | undefined;
    let generation = 0;

    const close = () => {
        stream?.close();
        stream = undefined;
        live.value = false;
    };

    const load = async (id: string) => {
        const current = ++generation;

        close();
        error.value = undefined;

        try {
            const { steps, ...run } = await client.run.getOne(id);

            if (current !== generation) {
                return;
            }

            state.value = {
                run,
                steps: [...steps].sort((a, b) => a.index - b.index),
                live: {},
            };
        } catch (e) {
            if (current === generation) {
                error.value = asApiError(e);
            }

            return;
        }

        if (isSettled(state.value.run)) {
            return;
        }

        live.value = true;
        stream = open({
            client,
            runId: id,
            after: lastStepIndex(state.value.steps),
            onEvent: (event) => {
                if (current !== generation || !state.value) {
                    return;
                }

                state.value = mergeRunEvent(state.value, event);
            },
            onSettled: () => {
                if (current === generation) {
                    live.value = false;
                }
            },
            onError: (e) => {
                if (current !== generation) {
                    return;
                }

                live.value = false;
                error.value = e;
            },
        });
    };

    watch(runId, (id) => {
        void load(id);
    }, { immediate: true });
    onScopeDispose(() => {
        generation++;
        close();
    });

    return {
        state,
        error,
        live,
        async cancel() {
            await client.run.cancel(runId.value);
        },
    };
}
