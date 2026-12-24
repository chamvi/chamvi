/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    computed,
    onScopeDispose,
    shallowRef,
    watch,
} from 'vue';
import type { Ref } from 'vue';
import type { StartRunView } from '@chamvi/core-kit';
import type {
    AgentIssueWire,
    AgentWire,
    ApiError,
    IClient,
    RunWire,
    ScheduleWire,
} from '@chamvi/http-kit';
import { createPoller } from '@chamvi/ui-kit';
import { asApiError, retryDelayOf } from '@chamvi/http-kit';
import {
    ACTIVE_LIMIT,
    ACTIVITY_LIMIT,
    AGENTS_POLL_MS,
    AGENT_WAITING_LIMIT,
    RECENT_RUNS,
} from './constants.ts';
import { buildRollups, summarizeActivity } from './helpers/index.ts';
import type { Activity, AgentRollup } from './types.ts';
import { toRunQuery } from '../runs/query.ts';

/** The registered agents (`GET /agents`, needs `chamvi_run_read`), loaded once per call site. */
export function useAgents(client: IClient) {
    const agents = shallowRef<AgentWire[]>([]);
    const error = shallowRef<ApiError>();
    const loaded = (async () => {
        try {
            agents.value = (await client.agent.getMany()).data;
        } catch (e) {
            error.value = asApiError(e);
        }
    })();

    return {
        agents,
        error,
        loaded,
    };
}

/** Marks a run listing the server refused with 403, so the agent's page can still render. */
const FORBIDDEN = Symbol('forbidden');

async function totalOf(client: IClient, agent: string, status: 'running' | 'waiting'): Promise<number> {
    return (await client.run.getMany(toRunQuery({
        agent,
        status: [status],
        limit: 1,
        offset: 0,
    }))).meta.total;
}

/**
 * The agents overview: per agent the running and waiting counts, the newest run,
 * the next cron fire and the activity of the last 24 h, from four requests per
 * pass whatever the agent count (`buildRollups`). Polls every `AGENTS_POLL_MS`,
 * and waits out a 429's or 503's `Retry-After`.
 */
export function useAgentRollups(client: IClient) {
    const agents = shallowRef<AgentWire[]>([]);
    const issues = shallowRef<AgentIssueWire[]>([]);
    const schedules = shallowRef<ScheduleWire[]>([]);
    const rollups = shallowRef<Record<string, AgentRollup>>({});
    const error = shallowRef<ApiError>();
    const loaded = shallowRef(false);

    const poller = createPoller(async () => {
        try {
            const [list, crons, recent, active] = await Promise.all([
                client.agent.getMany(),
                client.schedule.getMany(),
                client.run.getMany(toRunQuery({ limit: ACTIVITY_LIMIT, offset: 0 })),
                client.run.getMany(toRunQuery({
                    status: ['running', 'waiting'],
                    limit: ACTIVE_LIMIT,
                    offset: 0,
                })),
            ]);

            agents.value = list.data;
            issues.value = list.issues;
            schedules.value = crons;
            rollups.value = buildRollups(list.data, crons, recent, active, Date.now());
            error.value = undefined;

            return undefined;
        } catch (e) {
            error.value = asApiError(e);

            return retryDelayOf(error.value);
        } finally {
            loaded.value = true;
        }
    }, AGENTS_POLL_MS);

    poller.start();
    onScopeDispose(() => poller.stop());

    return {
        agents,
        issues,
        schedules,
        rollups,
        error,
        loaded,
        refresh: () => poller.refresh(),
    };
}

/**
 * One agent's page: its summary and schedules, its newest runs (the 24 h
 * activity, the recent list, the run total), the running total and its runs
 * waiting on an approval. A private agent whose runs the principal may not
 * read (403) keeps its summary and schedules and sets `forbidden`. `start()` dispatches through the agent's `http.on()` subscription and refreshes.
 */
export function useAgentDetail(client: IClient, name: Ref<string>) {
    const agent = shallowRef<AgentWire>();
    const schedules = shallowRef<ScheduleWire[]>([]);
    const runs = shallowRef<RunWire[]>([]);
    const totalRuns = shallowRef(0);
    const running = shallowRef(0);
    const waitingRuns = shallowRef<RunWire[]>([]);
    const waitingTotal = shallowRef(0);
    const activity = shallowRef<Activity>(summarizeActivity([], Date.now(), ACTIVITY_LIMIT));
    const error = shallowRef<ApiError>();
    /** Set when the agent is private and the principal lacks `chamvi_agent_read` for it: its runs stay hidden. */
    const forbidden = shallowRef<string>();
    const loaded = shallowRef(false);
    let generation = 0;

    const poller = createPoller(async () => {
        const current = generation;
        const agentName = name.value;

        try {
            const [list, crons, listed] = await Promise.all([
                client.agent.getMany(),
                client.schedule.getMany(),
                // a private agent's runs answer 403 without chamvi_agent_read for it
                Promise.all([
                    client.run.getMany(toRunQuery({
                        agent: agentName,
                        limit: ACTIVITY_LIMIT,
                        offset: 0,
                    })),
                    totalOf(client, agentName, 'running'),
                    // a dispatch wait waits on no person: the server leaves it out
                    client.run.getMany(toRunQuery({
                        agent: agentName,
                        status: ['waiting'],
                        waiting: 'approval',
                        limit: AGENT_WAITING_LIMIT,
                        offset: 0,
                    })),
                ]).catch((e: unknown) => {
                    const apiError = asApiError(e);

                    if (apiError.status === 403) {
                        return { [FORBIDDEN]: apiError };
                    }

                    throw e;
                }),
            ]);

            if (current !== generation) {
                return undefined;
            }

            const found = list.data.find((a) => a.name === agentName);

            // a missing agent's runs also answer 403: it renders as not found
            if (!Array.isArray(listed) && found && !found.private) {
                throw listed[FORBIDDEN];
            }

            agent.value = found;
            schedules.value = crons.filter((s) => s.agent === agentName);

            if (Array.isArray(listed)) {
                const [recent, runningTotal, waiting] = listed;

                runs.value = recent.data;
                totalRuns.value = recent.meta.total;
                running.value = runningTotal;
                waitingRuns.value = waiting.data;
                waitingTotal.value = waiting.meta.total;
                activity.value = summarizeActivity(recent.data, Date.now(), ACTIVITY_LIMIT);
                forbidden.value = undefined;
            } else {
                runs.value = [];
                totalRuns.value = 0;
                running.value = 0;
                waitingRuns.value = [];
                waitingTotal.value = 0;
                activity.value = summarizeActivity([], Date.now(), ACTIVITY_LIMIT);
                forbidden.value = found ? `Reading this agent's runs needs chamvi_agent_read for ${agentName}` : undefined;
            }

            error.value = undefined;

            return undefined;
        } catch (e) {
            if (current !== generation) {
                return undefined;
            }

            error.value = asApiError(e);

            return retryDelayOf(error.value);
        } finally {
            if (current === generation) {
                loaded.value = true;
            }
        }
    }, AGENTS_POLL_MS);

    watch(name, () => {
        generation++;
        agent.value = undefined;
        schedules.value = [];
        runs.value = [];
        totalRuns.value = 0;
        running.value = 0;
        waitingRuns.value = [];
        waitingTotal.value = 0;
        activity.value = summarizeActivity([], Date.now(), ACTIVITY_LIMIT);
        error.value = undefined;
        forbidden.value = undefined;
        loaded.value = false;
        void poller.refresh();
    });
    poller.start();
    onScopeDispose(() => poller.stop());

    return {
        agent,
        schedules,
        runs,
        recent: computed(() => runs.value.slice(0, RECENT_RUNS)),
        totalRuns,
        running,
        waitingRuns,
        waitingTotal,
        activity,
        error,
        forbidden,
        loaded,
        notFound: computed(() => loaded.value && !error.value && !agent.value),
        refresh: () => poller.refresh(),
        async start(payload: unknown, idempotencyKey?: string): Promise<StartRunView> {
            const result = await client.agent.startRun(name.value, idempotencyKey === undefined ? { payload } : { payload, idempotencyKey });

            await poller.refresh();

            return result;
        },
    };
}
