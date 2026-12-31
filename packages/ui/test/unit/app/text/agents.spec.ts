/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

// @vitest-environment happy-dom

import { Permission } from '@chamvi/access';
import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { ApiError } from '@chamvi/http-kit';
import type {
    AgentList,
    AgentWire,
    IClient,
    RunPage,
    RunWire,
    ScheduleWire,
} from '@chamvi/http-kit';
import { RouteName } from '../../../../app/router/constants.ts';
import AgentView from '../../../../app/views/AgentView.vue';
import AgentsView from '../../../../app/views/AgentsView.vue';
import { fakeClient } from '../../../utils/client.ts';
import type { FakeClientOverrides } from '../../../utils/client.ts';
import { ALL } from '../../../utils/permissions.ts';
import { filterOf, wireRun } from '../../../utils/runs.ts';
import { renderedText as rawText, withoutFireTimes } from '../../../utils/text.ts';
import { mountView, settle } from '../../../utils/view.ts';

/*
 * The rendered text of the agents overview, the agent page (every tab) and
 * the start-run modal, pinned before their strings move into the catalogs:
 * the conversion must leave every line as it is.
 */

const NOW = Date.parse('2026-11-28T10:00:00.000Z');
const HOUR = 3_600_000;
const at = (ms: number) => new Date(NOW + ms).toISOString();

const DEPLOY: AgentWire = {
    name: 'deploy',
    kind: 'model',
    channels: [
        { channel: 'http', id: 'http' },
        { channel: 'cron', id: 'cron:nightly' },
        {
            channel: 'webhook', 
            id: 'webhook:push', 
            hook: '/channels/webhook/push', 
        },
        { channel: 'github', id: 'github:issues.opened' },
    ],
    budget: {
        maxSteps: 20,
        timeoutMs: 900_000,
        maxTokens: 50_000,
    },
    state: ['notes'],
    private: false,
    model: { ref: 'anthropic/claude', source: 'code' },
};

const DIGEST: AgentWire = {
    name: 'digest',
    kind: 'remote',
    channels: [{ channel: 'cron', id: 'cron:morning' }],
    budget: {} as AgentWire['budget'],
    state: [],
    private: true,
    remote: { peer: 'hq', agent: 'digest' },
};

const SCHEDULES: ScheduleWire[] = [
    {
        agent: 'deploy',
        channel: 'cron',
        trigger: 'cron:nightly',
        expression: '0 2 * * *',
        timezone: 'UTC',
        overlap: 'skip',
        nextAt: at(16 * HOUR),
    },
    {
        agent: 'digest',
        channel: 'cron',
        trigger: 'cron:morning',
        expression: '30 7 * * 1-5',
        timezone: 'Europe/Berlin',
        overlap: 'allow',
        nextAt: at(20 * HOUR + 30 * 60_000),
    },
];

/** The rendered text with the schedules' fire times as `<fire-time>` (they follow the host locale). */
const renderedText = (root: Element) => withoutFireTimes(rawText(root), SCHEDULES);

const RUNS: RunWire[] = [
    wireRun({
        id: '01890000-0000-7000-8000-00000000000a',
        status: 'completed',
        usage: { inputTokens: 1200, outputTokens: 300 },
        createdAt: at(-HOUR),
        updatedAt: at(-HOUR),
    }),
    wireRun({
        id: '01890000-0000-7000-8000-00000000000b',
        status: 'failed',
        error: { code: 'BudgetExceeded', message: 'steps' },
        concurrencyKey: 'prod',
        usage: { inputTokens: 800, outputTokens: 200 },
        createdAt: at(-2 * HOUR),
        updatedAt: at(-2 * HOUR),
    }),
    wireRun({
        id: '01890000-0000-7000-8000-00000000000c',
        status: 'completed',
        trigger: {
            id: 't3',
            agent: 'deploy',
            trigger: 'http',
            channel: 'http',
            payload: {},
            receivedAt: at(-3 * HOUR),
            invoker: {
                kind: 'token', 
                id: 'admin', 
                name: 'Ada', 
            },
        },
        createdAt: at(-3 * HOUR),
        updatedAt: at(-3 * HOUR),
    } as Partial<RunWire>),
];

const WAITING: RunWire = wireRun({
    id: '01890000-0000-7000-8000-00000000000d',
    status: 'waiting',
    concurrencyKey: 'prod',
    waiting: {
        kind: 'approval',
        id: 'call-1:0',
        approvalId: 'call-1:0',
        toolName: 'deploy_prod',
        toolCallId: 'call-1',
        title: 'Deploy prod?',
        expiresAt: at(2 * HOUR),
    },
    createdAt: at(-30 * 60_000),
    updatedAt: at(-20 * 60_000),
});

const RUNNING: RunWire = wireRun({
    id: '01890000-0000-7000-8000-00000000000e',
    status: 'running',
    createdAt: at(-10 * 60_000),
    updatedAt: at(-10 * 60_000),
});

const page = (data: RunWire[], total = data.length, limit = 100): RunPage => ({
    data,
    meta: {
        total,
        limit,
        offset: 0,
    },
});

/** A 403 as `@chamvi/http` answers a missing permission. */
const refused = (permission: string) => new ApiError(403, 'FORBIDDEN', `Missing permission "${permission}".`);

/** The run listings by filter: the recent runs, the active ones, the running total and the waiting ones. */
async function listRuns(query?: Parameters<IClient['run']['getMany']>[0]): Promise<RunPage> {
    const filter = filterOf(query);
    const status = filter.status ?? [];

    if (status.includes('waiting') && status.includes('running')) {
        return page([RUNNING, WAITING]);
    }

    if (status.includes('waiting')) {
        return page([WAITING]);
    }

    if (status.includes('running')) {
        return page([RUNNING], 1, 1);
    }

    if (status.length > 0) {
        return page([]);
    }

    return page(RUNS, 12);
}

function client(list: AgentList, overrides: FakeClientOverrides = {}): IClient {
    return fakeClient({
        agent: { getMany: async () => list },
        schedule: { getMany: async () => SCHEDULES },
        run: { getMany: listRuns },
        state: {
            getKv: async () => [
                { key: 'last-release', value: { tag: 'v1.2.0', at: '2026-11-27' } },
                { key: 'counter', value: 3 },
            ],
            getDocs: async () => [
                {
                    id: 'n1',
                    title: 'Rollback plan',
                    done: false,
                },
                { id: 'n2', title: 'Changelog' },
            ],
        },
    }, overrides);
}

let unmount: (() => void) | undefined;

beforeEach(() => {
    // Date only: the timers stay real, so the views settle as usual
    vi.useFakeTimers({ toFake: ['Date'], now: NOW });
});

afterEach(() => {
    unmount?.();
    unmount = undefined;
    vi.useRealTimers();
    document.body.innerHTML = '';
});

async function openAgents(api: IClient, names: readonly string[] = ALL) {
    const view = await mountView(AgentsView, {
        path: '/agents',
        pattern: '/agents',
        name: RouteName.AGENTS,
        client: api,
        names,
    });

    unmount = view.unmount;
    await settle();

    return view;
}

async function openAgent(api: IClient, path: string, names: readonly string[] = ALL) {
    const view = await mountView(AgentView, {
        path,
        pattern: '/agents/:name',
        name: RouteName.AGENT,
        client: api,
        names,
    });

    unmount = view.unmount;
    await settle(30);

    return view;
}

const button = (root: ParentNode, text: string) => Array.from(root.querySelectorAll<HTMLButtonElement>('button'))
    .find((element) => element.textContent?.trim().endsWith(text));

describe('the rendered text of the agents overview', () => {
    it('lists the agents with their chips, counters, activity and last run', async () => {
        const { root } = await openAgents(client({ data: [DEPLOY, DIGEST], issues: [] }));

        expect(renderedText(root)).toMatchInlineSnapshot(`
          "operate
          /
          agents
          Agents
          Every agent this app runs, with what starts it and what it did in the last 24 h. Open one for its runs, state and schedules.
          2 agents
          Filter by name
          deploy
          http
          cron
          0 2 * * *
          webhook
          push
          github
          issues.opened
          Running
          1
          Waiting
          1
          Next cron
          16:00:00
          Activity · 24 h
          3 runs
          −24 h
          −12 h
          now
          Last run
          completed
          0000000a
          about 1 hour ago
          model
          anthropic/claude
          Budget
          20 steps · 15 min
          State
          notes
          digest
          private
          remote: hq/digest
          cron
          30 7 * * 1-5
          Running
          0
          Waiting
          0
          Next cron
          20:30:00
          Activity · 24 h
          none
          no runs yet
          −24 h
          −12 h
          now
          Last run
          None among the newest 100 runs.
          Budget
          — steps · none
          State
          no collections
          [placeholder=e.g. triage]
          [title=http]
          [title=cron:nightly]
          [title=webhook:push]
          [title=github:issues.opened]
          [aria-label=3 runs in the last 24 h: 2 completed, 1 failed]
          [title=about 1 hour ago]
          [title=Private: reading its runs and state needs chamvi_agent_read for digest]
          [title=Runs at the peer hq as digest]
          [title=cron:morning]
          [aria-label=No runs in the last 24 h]"
        `);
    });

    it('says why a private agent\'s runs are hidden', async () => {
        const { root } = await openAgents(client({ data: [DEPLOY, DIGEST], issues: [] }), [Permission.RUN_READ]);

        expect(renderedText(root)).toMatchInlineSnapshot(`
          "operate
          /
          agents
          Agents
          Every agent this app runs, with what starts it and what it did in the last 24 h. Open one for its runs, state and schedules.
          2 agents
          Filter by name
          deploy
          http
          cron
          0 2 * * *
          webhook
          push
          github
          issues.opened
          Running
          1
          Waiting
          1
          Next cron
          16:00:00
          Activity · 24 h
          3 runs
          −24 h
          −12 h
          now
          Last run
          completed
          0000000a
          about 1 hour ago
          model
          anthropic/claude
          Budget
          20 steps · 15 min
          State
          notes
          digest
          private
          remote: hq/digest
          cron
          30 7 * * 1-5
          Runs hidden: reading them needs chamvi_agent_read for digest
          Budget
          — steps · none
          State
          no collections
          [placeholder=e.g. triage]
          [title=http]
          [title=cron:nightly]
          [title=webhook:push]
          [title=github:issues.opened]
          [aria-label=3 runs in the last 24 h: 2 completed, 1 failed]
          [title=about 1 hour ago]
          [title=Private: reading its runs and state needs chamvi_agent_read for digest]
          [title=Runs at the peer hq as digest]
          [title=cron:morning]"
        `);
    });

    it('shows a saturated activity and an agent without runs', async () => {
        const { root } = await openAgents(client({ data: [DEPLOY, { ...DIGEST, private: false }], issues: [] }, {
            run: {
                getMany: async (query) => {
                    const { status } = filterOf(query);

                    return status?.length ? page([]) : page(RUNS, 3, 3);
                },
            },
        }));

        expect(renderedText(root)).toMatchInlineSnapshot(`
          "operate
          /
          agents
          Agents
          Every agent this app runs, with what starts it and what it did in the last 24 h. Open one for its runs, state and schedules.
          2 agents
          Filter by name
          deploy
          http
          cron
          0 2 * * *
          webhook
          push
          github
          issues.opened
          Running
          0
          Waiting
          0
          Next cron
          16:00:00
          Activity · 24 h
          3+ runs
          −24 h
          −12 h
          now
          Last run
          completed
          0000000a
          about 1 hour ago
          model
          anthropic/claude
          Budget
          20 steps · 15 min
          State
          notes
          digest
          remote: hq/digest
          cron
          30 7 * * 1-5
          Running
          0
          Waiting
          0
          Next cron
          20:30:00
          Activity · 24 h
          none
          no runs yet
          −24 h
          −12 h
          now
          Last run
          No runs yet.
          Budget
          — steps · none
          State
          no collections
          [placeholder=e.g. triage]
          [title=http]
          [title=cron:nightly]
          [title=webhook:push]
          [title=github:issues.opened]
          [title=Counted from the newest runs read; there may be more.]
          [aria-label=3+ runs in the last 24 h: 2 completed, 1 failed]
          [title=about 1 hour ago]
          [title=Runs at the peer hq as digest]
          [title=cron:morning]
          [title=Counted from the newest runs read; there may be more.]
          [aria-label=No runs in the last 24 h]"
        `);
    });

    it('shows an agent without runs that http starts', async () => {
        const { root } = await openAgents(client({ data: [DEPLOY], issues: [] }, { run: { getMany: async () => page([]) } }));

        expect(renderedText(root)).toMatchInlineSnapshot(`
          "operate
          /
          agents
          Agents
          Every agent this app runs, with what starts it and what it did in the last 24 h. Open one for its runs, state and schedules.
          1 agent
          Filter by name
          deploy
          http
          cron
          0 2 * * *
          webhook
          push
          github
          issues.opened
          Running
          0
          Waiting
          0
          Next cron
          16:00:00
          Activity · 24 h
          none
          no runs yet
          −24 h
          −12 h
          now
          Last run
          No runs yet.
          Start one from its page.
          model
          anthropic/claude
          Budget
          20 steps · 15 min
          State
          notes
          [placeholder=e.g. triage]
          [title=http]
          [title=cron:nightly]
          [title=webhook:push]
          [title=github:issues.opened]
          [aria-label=No runs in the last 24 h]"
        `);
    });

    it('lists the agents that failed to load', async () => {
        const { root } = await openAgents(client({
            data: [DEPLOY],
            issues: [
                {
                    agent: 'broken', 
                    message: 'agent.ts: SyntaxError: Unexpected token', 
                    at: at(-HOUR), 
                },
                {
                    agent: 'other', 
                    message: 'no default export', 
                    at: at(-HOUR), 
                },
            ],
        } as AgentList));

        expect(renderedText(root)).toMatchInlineSnapshot(`
          "operate
          /
          agents
          Agents
          Every agent this app runs, with what starts it and what it did in the last 24 h. Open one for its runs, state and schedules.
          1 agent
          2 agents failed to load
          broken
          agent.ts: SyntaxError: Unexpected token
          other
          no default export
          Filter by name
          deploy
          http
          cron
          0 2 * * *
          webhook
          push
          github
          issues.opened
          Running
          1
          Waiting
          1
          Next cron
          16:00:00
          Activity · 24 h
          3 runs
          −24 h
          −12 h
          now
          Last run
          completed
          0000000a
          about 1 hour ago
          model
          anthropic/claude
          Budget
          20 steps · 15 min
          State
          notes
          [placeholder=e.g. triage]
          [title=http]
          [title=cron:nightly]
          [title=webhook:push]
          [title=github:issues.opened]
          [aria-label=3 runs in the last 24 h: 2 completed, 1 failed]
          [title=about 1 hour ago]"
        `);
    });

    it('shows a filter that matches nothing', async () => {
        const { root } = await openAgents(client({ data: [DEPLOY], issues: [] }));
        const input = root.querySelector<HTMLInputElement>('input[name="agent-filter"]')!;

        input.value = ' zzz ';
        input.dispatchEvent(new Event('input'));
        await settle();

        expect(renderedText(root)).toMatchInlineSnapshot(`
          "operate
          /
          agents
          Agents
          Every agent this app runs, with what starts it and what it did in the last 24 h. Open one for its runs, state and schedules.
          1 agent
          Filter by name
          No agent matches
          No agent name contains “zzz”. Agent names are lower-case, like release-notes.
          Clear filter
          [placeholder=e.g. triage]"
        `);
    });

    it('shows an app without agents', async () => {
        const { root } = await openAgents(client({ data: [], issues: [] }));

        expect(renderedText(root)).toMatchInlineSnapshot(`
          "operate
          /
          agents
          Agents
          Every agent this app runs, with what starts it and what it did in the last 24 h. Open one for its runs, state and schedules.
          0 agents
          Filter by name
          No agents
          This app registers no agent. Pass them to the Engine with defineModelAgent().
          [placeholder=e.g. triage]"
        `);
    });

    it('names the permission a 403 lacks', async () => {
        const { root } = await openAgents(client({ data: [], issues: [] }, {
            agent: {
                getMany: async () => {
                    throw refused(Permission.RUN_READ);
                },
            },
        }));

        expect(renderedText(root)).toMatchInlineSnapshot(`
          "operate
          /
          agents
          Agents
          Every agent this app runs, with what starts it and what it did in the last 24 h. Open one for its runs, state and schedules.
          Listing agents needs
          chamvi_run_read
          . An approval link from a notification still works."
        `);
    });

    it('shows another load error', async () => {
        const { root } = await openAgents(client({ data: [], issues: [] }, {
            agent: {
                getMany: async () => {
                    throw new ApiError(500, 'internal_error', 'store offline');
                },
            },
        }));

        expect(renderedText(root)).toMatchInlineSnapshot(`
          "operate
          /
          agents
          Agents
          Every agent this app runs, with what starts it and what it did in the last 24 h. Open one for its runs, state and schedules.
          internal_error · store offline
          Filter by name
          [placeholder=e.g. triage]"
        `);
    });
});

describe('the rendered text of the agent page', () => {
    const list: AgentList = { data: [DEPLOY, DIGEST], issues: [] };

    it('shows the overview', async () => {
        const { root } = await openAgent(client(list), '/agents/deploy');

        expect(renderedText(root)).toMatchInlineSnapshot(`
          "agents / deploy
          deploy
          Start run
          View all runs
          Settings
          http
          cron
          0 2 * * *
          webhook
          push
          github
          issues.opened
          model
          anthropic/claude
          from code
          max steps
          20
          timeout
          15 min
          max tokens
          50k
          state
          notes
          Tools appear here only when they need approval: an agent can build its tool set per run, so the full list is not known ahead of time.
          Overview
          Runs
          12
          State
          3
          Schedules
          1
          Runs · 24 h
          3
          1 running now
          Failed · 24 h
          1
          0000000b · BudgetExceeded
          Waiting
          1
          oldest asked
          20 minutes ago
          Tokens · 24 h
          2.5k
          cap 50k per run
          Recent runs
          All runs of deploy
          completed
          0000000a
          http
          about 1 hour ago
          failed
          0000000b
          http · prod
          about 2 hours ago
          completed
          0000000c
          http · by Ada
          about 3 hours ago
          Waiting for approval
          1
          Open approvals
          deploy_prod
          02:00:00
          run 0000000d · prod
          Channels
          4
          http
          route
          POST /agents/deploy/runs
          cron
          0 2 * * *
          cron:nightly
          next
          16:00:00
          · <fire-time>
          webhook
          push
          hook
          POST /channels/webhook/push
          github
          issues.opened
          [title=http]
          [title=cron:nightly]
          [title=webhook:push]
          [title=github:issues.opened]
          [aria-label=Agent sections]
          [title=20 minutes ago]
          [title=about 1 hour ago]
          [title=about 2 hours ago]
          [title=about 3 hours ago]
          [title=http]
          [title=cron:nightly]
          [title=webhook:push]
          [title=github:issues.opened]"
        `);
    });

    it('shows the overview of an agent without runs', async () => {
        const quiet: AgentWire = {
            ...DEPLOY,
            name: 'quiet',
            budget: {} as AgentWire['budget'],
            state: [],
            channels: [{ channel: 'http', id: 'http' }],
        };
        const { root } = await openAgent(client({ data: [quiet], issues: [] }, {
            schedule: { getMany: async () => [] },
            run: { getMany: async () => page([]) },
        }), '/agents/quiet', [Permission.RUN_READ, Permission.AGENT_RUN]);

        expect(renderedText(root)).toMatchInlineSnapshot(`
          "agents / quiet
          quiet
          Start run
          View all runs
          http
          model
          anthropic/claude
          from code
          max steps
          —
          timeout
          none
          max tokens
          no limit
          state
          no collections
          Tools appear here only when they need approval: an agent can build its tool set per run, so the full list is not known ahead of time.
          Overview
          Runs
          0
          State
          2
          Schedules
          0
          Runs · 24 h
          0
          nothing started yet
          Failed · 24 h
          0
          no failures
          Waiting
          0
          no approvals open
          Tokens · 24 h
          0
          no per-run cap
          Recent runs
          No runs yet
          quiet has not run. Use Start run to send a first payload.
          Start run
          Waiting for approval
          Nothing waiting for a person.
          Channels
          1
          http
          route
          POST /agents/quiet/runs
          [title=http]
          [aria-label=Agent sections]
          [title=http]"
        `);
    });

    it('shows the overview of an agent without runs the session cannot start', async () => {
        const { root } = await openAgent(client(list, { run: { getMany: async () => page([]) } }), '/agents/deploy', [Permission.RUN_READ]);

        expect(renderedText(root)).toMatchInlineSnapshot(`
          "agents / deploy
          deploy
          View all runs
          http
          cron
          0 2 * * *
          webhook
          push
          github
          issues.opened
          model
          anthropic/claude
          from code
          max steps
          20
          timeout
          15 min
          max tokens
          50k
          state
          notes
          Tools appear here only when they need approval: an agent can build its tool set per run, so the full list is not known ahead of time.
          Overview
          Runs
          0
          State
          3
          Schedules
          1
          Runs · 24 h
          0
          nothing started yet
          Failed · 24 h
          0
          no failures
          Waiting
          0
          no approvals open
          Tokens · 24 h
          0
          cap 50k per run
          Recent runs
          No runs yet
          deploy has not run yet.
          Waiting for approval
          Nothing waiting for a person.
          Channels
          4
          http
          route
          POST /agents/deploy/runs
          cron
          0 2 * * *
          cron:nightly
          next
          16:00:00
          · <fire-time>
          webhook
          push
          hook
          POST /channels/webhook/push
          github
          issues.opened
          [title=http]
          [title=cron:nightly]
          [title=webhook:push]
          [title=github:issues.opened]
          [aria-label=Agent sections]
          [title=http]
          [title=cron:nightly]
          [title=webhook:push]
          [title=github:issues.opened]"
        `);
    });

    it('shows the runs tab without runs', async () => {
        const { root } = await openAgent(client(list, { run: { getMany: async () => page([]) } }), '/agents/deploy?tab=runs');

        expect(renderedText(root)).toMatchInlineSnapshot(`
          "agents / deploy
          deploy
          Start run
          View all runs
          Settings
          http
          cron
          0 2 * * *
          webhook
          push
          github
          issues.opened
          model
          anthropic/claude
          from code
          max steps
          20
          timeout
          15 min
          max tokens
          50k
          state
          notes
          Tools appear here only when they need approval: an agent can build its tool set per run, so the full list is not known ahead of time.
          Overview
          Runs
          0
          State
          3
          Schedules
          1
          Status
          queued
          running
          waiting
          completed
          failed
          cancelled
          interrupted
          Created from
          Created until
          Today
          Last 7 days
          This month
          This year
          No runs yet
          deploy has not run. Start a run from the header, or wait for one of its triggers.
          [title=http]
          [title=cron:nightly]
          [title=webhook:push]
          [title=github:issues.opened]
          [aria-label=Agent sections]
          [aria-label=Status filter]
          [aria-label=Created in]"
        `);
    });

    it('shows the runs tab with filters that match nothing', async () => {
        const { root } = await openAgent(client(list, { run: { getMany: async () => page([]) } }), '/agents/deploy?tab=runs&codec=url-simple&filter%5Bstatus%5D=failed');

        expect(renderedText(root)).toMatchInlineSnapshot(`
          "agents / deploy
          deploy
          Start run
          View all runs
          Settings
          http
          cron
          0 2 * * *
          webhook
          push
          github
          issues.opened
          model
          anthropic/claude
          from code
          max steps
          20
          timeout
          15 min
          max tokens
          50k
          state
          notes
          Tools appear here only when they need approval: an agent can build its tool set per run, so the full list is not known ahead of time.
          Overview
          Runs
          0
          State
          3
          Schedules
          1
          Status
          queued
          running
          waiting
          completed
          failed
          cancelled
          interrupted
          Created from
          Created until
          Today
          Last 7 days
          This month
          This year
          No runs match these filters
          Nothing of deploy matches these filters. Widen them.
          Clear filters
          [title=http]
          [title=cron:nightly]
          [title=webhook:push]
          [title=github:issues.opened]
          [aria-label=Agent sections]
          [aria-label=Status filter]
          [aria-label=Created in]"
        `);
    });

    it('shows the state tab with keys', async () => {
        const { root } = await openAgent(client(list), '/agents/deploy?tab=state');

        expect(renderedText(root)).toMatchInlineSnapshot(`
          "agents / deploy
          deploy
          Start run
          View all runs
          Settings
          http
          cron
          0 2 * * *
          webhook
          push
          github
          issues.opened
          model
          anthropic/claude
          from code
          max steps
          20
          timeout
          15 min
          max tokens
          50k
          state
          notes
          Tools appear here only when they need approval: an agent can build its tool set per run, so the full list is not known ahead of time.
          Overview
          Runs
          12
          State
          3
          Schedules
          1
          What deploy remembers between runs. Read-only for now.
          read-only
          Key-value
          2
          Collections
          1
          Key
          Value (JSON)
          last-release
          {"tag":"v1.2.0","at":"2026-11-27"}
          counter
          3
          [title=http]
          [title=cron:nightly]
          [title=webhook:push]
          [title=github:issues.opened]
          [aria-label=Agent sections]
          [aria-label=State kinds]"
        `);
    });

    it('shows the state tab collections', async () => {
        const { root } = await openAgent(client(list), '/agents/deploy?tab=state');

        root.querySelector<HTMLButtonElement>('#state-tab-collections')!.click();
        await settle(30);

        expect(renderedText(root)).toMatchInlineSnapshot(`
          "agents / deploy
          deploy
          Start run
          View all runs
          Settings
          http
          cron
          0 2 * * *
          webhook
          push
          github
          issues.opened
          model
          anthropic/claude
          from code
          max steps
          20
          timeout
          15 min
          max tokens
          50k
          state
          notes
          Tools appear here only when they need approval: an agent can build its tool set per run, so the full list is not known ahead of time.
          Overview
          Runs
          12
          State
          3
          Schedules
          1
          What deploy remembers between runs. Read-only for now.
          read-only
          Key-value
          2
          Collections
          1
          Collections
          notes
          2
          id
          title
          done
          n1
          "Rollback plan"
          false
          n2
          "Changelog"
          [title=http]
          [title=cron:nightly]
          [title=webhook:push]
          [title=github:issues.opened]
          [aria-label=Agent sections]
          [aria-label=State kinds]"
        `);
    });

    it('shows an empty state tab', async () => {
        const { root } = await openAgent(client(list, {
            state: {
                getKv: async () => [],
                getDocs: async () => [],
            },
        }), '/agents/digest?tab=state');

        root.querySelector<HTMLButtonElement>('#state-tab-collections')!.click();
        await settle(30);

        const kv = renderedText(root);

        expect(kv).toMatchInlineSnapshot(`
          "agents / digest
          digest
          private
          View all runs
          Settings
          cron
          30 7 * * 1-5
          max steps
          —
          timeout
          none
          max tokens
          no limit
          state
          no collections
          Tools appear here only when they need approval: an agent can build its tool set per run, so the full list is not known ahead of time.
          Overview
          Runs
          12
          State
          0
          Schedules
          1
          What digest remembers between runs. Read-only for now.
          read-only
          Key-value
          0
          Collections
          0
          No collections
          digest declares no state collections in defineModelAgent({ state }).
          [title=Private: reading its runs and state needs chamvi_agent_read for digest]
          [title=cron:morning]
          [aria-label=Agent sections]
          [aria-label=State kinds]"
        `);
    });

    it('names the permissions a state 403 lacks for a private agent', async () => {
        const { root } = await openAgent(client(list, {
            state: {
                getKv: async () => {
                    throw refused(Permission.STATE_READ);
                },
            },
        }), '/agents/digest?tab=state');

        expect(renderedText(root)).toMatchInlineSnapshot(`
          "agents / digest
          digest
          private
          View all runs
          Settings
          cron
          30 7 * * 1-5
          max steps
          —
          timeout
          none
          max tokens
          no limit
          state
          no collections
          Tools appear here only when they need approval: an agent can build its tool set per run, so the full list is not known ahead of time.
          Overview
          Runs
          12
          State
          Schedules
          1
          What digest remembers between runs. Read-only for now.
          read-only
          Reading agent state needs
          chamvi_state_read
          and, for this private agent,
          chamvi_agent_read
          .
          [title=Private: reading its runs and state needs chamvi_agent_read for digest]
          [title=cron:morning]
          [aria-label=Agent sections]"
        `);
    });

    it('shows the schedules tab', async () => {
        const { root } = await openAgent(client(list), '/agents/deploy?tab=schedules');

        expect(renderedText(root)).toMatchInlineSnapshot(`
          "agents / deploy
          deploy
          Start run
          View all runs
          Settings
          http
          cron
          0 2 * * *
          webhook
          push
          github
          issues.opened
          model
          anthropic/claude
          from code
          max steps
          20
          timeout
          15 min
          max tokens
          50k
          state
          notes
          Tools appear here only when they need approval: an agent can build its tool set per run, so the full list is not known ahead of time.
          Overview
          Runs
          12
          State
          3
          Schedules
          1
          Cron subscriptions of deploy. Times are in each subscription's time zone.
          deploy
          cron:nightly
          0 2 * * *
          daily 02:00 · UTC
          Next fire in
          16:00:00
          <fire-time>
          overlap
          skip
          no recent run
          [title=http]
          [title=cron:nightly]
          [title=webhook:push]
          [title=github:issues.opened]
          [aria-label=Agent sections]"
        `);
    });

    it('shows the last run of a schedule', async () => {
        const cron = wireRun({
            id: '01890000-0000-7000-8000-000000000010',
            status: 'completed',
            trigger: {
                id: 't9',
                agent: 'deploy',
                trigger: 'cron:nightly',
                channel: 'cron',
                payload: {},
                receivedAt: at(-8 * HOUR),
            },
            createdAt: at(-8 * HOUR),
            updatedAt: at(-8 * HOUR),
        });
        const { root } = await openAgent(client(list, { run: { getMany: async () => page([cron]) } }), '/agents/deploy?tab=schedules');

        expect(renderedText(root.querySelector('.ch-sched-foot')!)).toMatchInlineSnapshot(`
          "overlap
          skip
          last
          completed
          about 8 hours ago
          [title=about 8 hours ago]"
        `);
    });

    it('shows a schedules tab without cron subscriptions', async () => {
        const { root } = await openAgent(client(list, { schedule: { getMany: async () => [] } }), '/agents/deploy?tab=schedules');

        expect(renderedText(root)).toMatchInlineSnapshot(`
          "agents / deploy
          deploy
          Start run
          View all runs
          Settings
          http
          cron
          nightly
          webhook
          push
          github
          issues.opened
          model
          anthropic/claude
          from code
          max steps
          20
          timeout
          15 min
          max tokens
          50k
          state
          notes
          Tools appear here only when they need approval: an agent can build its tool set per run, so the full list is not known ahead of time.
          Overview
          Runs
          12
          State
          3
          Schedules
          0
          No cron subscriptions
          deploy has no cron.on() subscription, so nothing starts it on a schedule.
          [title=http]
          [title=cron:nightly]
          [title=webhook:push]
          [title=github:issues.opened]
          [aria-label=Agent sections]"
        `);
    });

    it('shows a private agent whose runs the session may not read', async () => {
        const { root } = await openAgent(client(list, {
            run: {
                getMany: async () => {
                    throw refused(Permission.AGENT_READ);
                },
            },
        }), '/agents/digest', [Permission.RUN_READ]);

        expect(renderedText(root)).toMatchInlineSnapshot(`
          "agents / digest
          digest
          private
          View all runs
          cron
          30 7 * * 1-5
          max steps
          —
          timeout
          none
          max tokens
          no limit
          state
          no collections
          Tools appear here only when they need approval: an agent can build its tool set per run, so the full list is not known ahead of time.
          Overview
          Runs
          0
          State
          2
          Schedules
          1
          Reading this agent's runs needs
          chamvi_agent_read
          for digest.
          Channels
          1
          cron
          30 7 * * 1-5
          cron:morning
          next
          20:30:00
          · <fire-time>
          [title=Private: reading its runs and state needs chamvi_agent_read for digest]
          [title=cron:morning]
          [aria-label=Agent sections]
          [title=cron:morning]"
        `);
    });

    it('pins the pager of the keys and the hint of a full collection page', async () => {
        const kv = Array.from({ length: 100 }, (_, index) => ({ key: `k${index}`, value: index }));
        const docs = Array.from({ length: 100 }, (_, index) => ({ id: `d${index}` }));
        const { root } = await openAgent(client(list, {
            state: {
                getKv: async () => kv,
                getDocs: async () => docs,
            },
        }), '/agents/deploy?tab=state');

        expect(renderedText(root.querySelector('.ch-pager')!)).toMatchInlineSnapshot(`
          "100 shown
          Load more"
        `);

        root.querySelector<HTMLButtonElement>('#state-tab-collections')!.click();
        await settle(30);

        expect(renderedText(root.querySelector('.ch-split .ch-hint')!)).toMatchInlineSnapshot('"Showing the first 100 documents."');
    });

    it('keeps the last data when a refresh fails', async () => {
        let calls = 0;
        const { root } = await openAgent(client(list, {
            agent: {
                getMany: async () => {
                    calls += 1;

                    if (calls > 1) {
                        throw new ApiError(503, 'unavailable', 'store offline');
                    }

                    return list;
                },
                startRun: async () => ({ runId: '01890000-0000-7000-8000-00000000000f', deduplicated: false }),
            },
        }), '/agents/deploy');

        button(root, 'Start run')!.click();
        await settle(30);
        document.querySelector<HTMLElement>('[data-testid="start-run"]')!.dispatchEvent(new Event('submit', { cancelable: true }));
        await settle(50);

        expect(renderedText(root.querySelector('[data-testid="agent-error"]')!)).toMatchInlineSnapshot(`
          "Not updating, showing the last data:
          unavailable · store offline"
        `);
    });

    it('shows an unknown agent', async () => {
        const { root } = await openAgent(client(list), '/agents/nobody');

        expect(renderedText(root)).toMatchInlineSnapshot(`
          "agents / nobody
          No such agent
          This app registers no agent named nobody."
        `);
    });

    it('names the permission a 403 lacks', async () => {
        const { root } = await openAgent(client(list, {
            agent: {
                getMany: async () => {
                    throw refused(Permission.RUN_READ);
                },
            },
        }), '/agents/deploy');

        expect(renderedText(root)).toMatchInlineSnapshot(`
          "agents / deploy
          Reading an agent needs
          chamvi_run_read
          ."
        `);
    });

    it('shows another load error', async () => {
        const { root } = await openAgent(client(list, {
            agent: {
                getMany: async () => {
                    throw new ApiError(500, 'internal_error', 'store offline');
                },
            },
        }), '/agents/deploy');

        expect(renderedText(root)).toMatchInlineSnapshot(`
          "agents / deploy
          internal_error · store offline"
        `);
    });
});

describe('the rendered text of the start-run modal', () => {
    const list: AgentList = { data: [DEPLOY], issues: [] };

    async function openModal(api: IClient) {
        const view = await openAgent(api, '/agents/deploy');

        button(view.root, 'Start run')!.click();
        await settle(30);

        return view;
    }

    const modal = () => document.querySelector<HTMLElement>('[data-testid="start-run"]')!;

    it('shows the form', async () => {
        await openModal(client(list));

        expect(renderedText(modal())).toMatchInlineSnapshot(`
          "Start a run of deploy
          Dispatches through the http trigger
          as a
          . The payload becomes the run's first message, checked against the trigger's schema if it has one.
          Payload (JSON)
          Empty sends {}.
          Cancel
          Start run
          [placeholder=...]"
        `);
    });

    it('shows a payload that is not JSON', async () => {
        await openModal(client(list));

        const textarea = modal().querySelector<HTMLTextAreaElement>('textarea')!;

        textarea.value = '{ env: prod }';
        textarea.dispatchEvent(new Event('input'));
        await settle();
        modal().dispatchEvent(new Event('submit', { cancelable: true }));
        await settle(50);

        expect(renderedText(modal())).toMatchInlineSnapshot(`
          "Start a run of deploy
          Dispatches through the http trigger
          as a
          . The payload becomes the run's first message, checked against the trigger's schema if it has one.
          Payload (JSON)
          The value is not valid JSON
          Empty sends {}.
          Cancel
          Start run
          [placeholder=...]"
        `);
    });

    it('names the permission a refused start lacks', async () => {
        await openModal(client(list, {
            agent: {
                startRun: async () => {
                    throw refused(Permission.AGENT_RUN);
                },
            },
        }));

        modal().dispatchEvent(new Event('submit', { cancelable: true }));
        await settle(50);

        expect(renderedText(modal())).toMatchInlineSnapshot(`
          "Start a run of deploy
          Dispatches through the http trigger
          as a
          . The payload becomes the run's first message, checked against the trigger's schema if it has one.
          Payload (JSON)
          Empty sends {}.
          Starting a run needs chamvi_agent_run for deploy.
          Cancel
          Start run
          [placeholder=...]"
        `);
    });

    it('shows another start error', async () => {
        await openModal(client(list, {
            agent: {
                startRun: async () => {
                    throw new ApiError(409, 'conflict', 'busy');
                },
            },
        }));

        modal().dispatchEvent(new Event('submit', { cancelable: true }));
        await settle(50);

        expect(renderedText(modal())).toMatchInlineSnapshot(`
          "Start a run of deploy
          Dispatches through the http trigger
          as a
          . The payload becomes the run's first message, checked against the trigger's schema if it has one.
          Payload (JSON)
          Empty sends {}.
          conflict · busy
          Cancel
          Start run
          [placeholder=...]"
        `);
    });
});
