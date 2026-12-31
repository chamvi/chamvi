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
    AgentWire,
    IClient,
    RunDetail,
    RunPage,
    RunWire,
    StepWire,
} from '@chamvi/http-kit';
import { RouteName } from '../../../../app/router/constants.ts';
import RunView from '../../../../app/views/RunView.vue';
import RunsView from '../../../../app/views/RunsView.vue';
import { fakeClient } from '../../../utils/client.ts';
import type { FakeClientOverrides } from '../../../utils/client.ts';
import { ALL } from '../../../utils/permissions.ts';
import { filterOf, wireRun, wireStep } from '../../../utils/runs.ts';
import { renderedText } from '../../../utils/text.ts';
import { mountView, settle } from '../../../utils/view.ts';

/*
 * The rendered text of the runs list and the run page (head, callouts,
 * dispatched runs, every step kind, a live step, the output), pinned before
 * their strings move into the catalogs: the conversion must leave every
 * line as it is. The run's start time follows the machine's zone and reads
 * `<started>`.
 */

const NOW = Date.parse('2026-11-28T10:00:00.000Z');
const MINUTE = 60_000;
const at = (ms: number) => new Date(NOW + ms).toISOString();

const AGENTS: AgentWire[] = [
    {
        name: 'deploy',
        kind: 'model',
        channels: [{ channel: 'http', id: 'http' }],
        budget: {
            maxSteps: 20,
            timeoutMs: 900_000,
            maxTokens: 50_000,
        },
        state: [],
        private: false,
    },
    {
        name: 'digest',
        kind: 'model',
        channels: [{ channel: 'cron', id: 'cron:morning' }],
        budget: { maxSteps: 10 },
        state: [],
        private: false,
    },
];

const ID = '01890000-0000-7000-8000-00000000000a';

const runOf = (overrides: Partial<RunWire> = {}): RunWire => wireRun({
    id: ID,
    budget: { maxSteps: 20, timeoutMs: 900_000 },
    status: 'completed',
    usage: { inputTokens: 1200, outputTokens: 340 },
    createdAt: at(-30 * MINUTE),
    updatedAt: at(-20 * MINUTE),
    startedAt: at(-30 * MINUTE),
    finishedAt: at(-20 * MINUTE),
    ...overrides,
} as Partial<RunWire>);

const LIST: RunWire[] = [
    runOf({ concurrencyKey: 'prod' }),
    runOf({
        id: '01890000-0000-7000-8000-00000000000b',
        agent: 'digest',
        status: 'failed',
        error: { code: 'BudgetExceeded', message: 'steps' },
        trigger: {
            id: 't2',
            agent: 'digest',
            trigger: 'cron:morning',
            channel: 'cron',
            payload: {},
            receivedAt: at(-2 * 60 * MINUTE),
        },
        createdAt: at(-2 * 60 * MINUTE),
    } as Partial<RunWire>),
];

const page = (data: RunWire[], total = data.length, offset = 0, limit = 25): RunPage => ({
    data,
    meta: {
        total,
        limit,
        offset,
    },
});

const refused = (permission: string) => new ApiError(403, 'FORBIDDEN', `Missing permission "${permission}".`);

/** Steps of every kind: a model turn with tool calls, a tool error, an approved and a denied wait. */
const STEPS: StepWire[] = [
    wireStep(0, 'llm', {
        runId: ID,
        startedAt: at(-30 * MINUTE),
        finishedAt: at(-30 * MINUTE + 1200),
        output: {
            text: 'Deploying now.',
            finishReason: 'tool-calls',
            toolCalls: [{ toolName: 'deploy', input: { env: 'prod' } }],
            usage: { inputTokens: 900, outputTokens: 100 },
        },
    }),
    wireStep(1, 'tool', {
        runId: ID,
        name: 'lookup',
        input: { q: 'x' },
        error: { code: 'tool_error', message: 'not found' },
        startedAt: at(-29 * MINUTE),
        finishedAt: at(-29 * MINUTE + 350),
    }),
    wireStep(2, 'wait', {
        runId: ID,
        name: 'deploy',
        input: { title: 'Deploy?', options: [{ id: 'blue', label: 'Blue slot' }, { id: 'green', label: 'Green slot' }] },
        output: {
            approved: true,
            reason: 'ship it',
            approver: {
                id: 'u1',
                kind: 'user',
                name: 'Ada',
            },
            selected: ['blue', 'other'],
        },
        startedAt: at(-28 * MINUTE),
        finishedAt: at(-27 * MINUTE),
    }),
    wireStep(3, 'wait', {
        runId: ID,
        name: 'rollback',
        input: {},
        output: { approved: false },
        startedAt: at(-26 * MINUTE),
        finishedAt: at(-26 * MINUTE),
    }),
    wireStep(4, 'tool', {
        runId: ID,
        name: 'deploy',
        input: { env: 'prod' },
        output: { ok: true },
        startedAt: at(-25 * MINUTE),
        finishedAt: at(-25 * MINUTE + 20),
    }),
];

let unmount: (() => void) | undefined;

beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW });
});

afterEach(() => {
    unmount?.();
    unmount = undefined;
    vi.useRealTimers();
    document.body.innerHTML = '';
});

/** The run listings by filter: the list, the status counters and the activity. */
function listClient(list: RunWire[], total = list.length, overrides: FakeClientOverrides = {}): IClient {
    return fakeClient({
        agent: { getMany: async () => ({ data: AGENTS, issues: [] }) },
        run: {
            getMany: async (query) => {
                const filter = filterOf(query);

                if (filter.status?.length === 1 && filter.limit === 1) {
                    return page([], filter.status[0] === 'running' ? 2 : 1);
                }

                return page(list, total);
            },
        },
    }, overrides);
}

async function openRuns(api: IClient, path = '/runs', names: readonly string[] = ALL) {
    const view = await mountView(RunsView, {
        path,
        pattern: '/runs',
        name: RouteName.RUNS,
        client: api,
        names,
    });

    unmount = view.unmount;
    await settle(30);

    return view;
}

/** A stream that delivers `chunks` and stays open. */
function openStream(chunks: string[]) {
    const encoder = new TextEncoder();

    return async () => new ReadableStream<Uint8Array>({
        start(controller) {
            for (const chunk of chunks) {
                controller.enqueue(encoder.encode(chunk));
            }
        },
    });
}

function runClient(detail: RunDetail | (() => Promise<RunDetail>), overrides: FakeClientOverrides = {}, chunks: string[] = []): IClient {
    return fakeClient({
        agent: { getMany: async () => ({ data: AGENTS, issues: [] }) },
        run: {
            getOne: typeof detail === 'function' ? detail : async () => detail,
            getMany: async () => page([]),
            stream: openStream(chunks),
        },
    }, overrides);
}

async function openRun(api: IClient, names: readonly string[] = ALL) {
    const view = await mountView(RunView, {
        path: `/runs/${ID}`,
        pattern: '/runs/:id',
        name: RouteName.RUN,
        client: api,
        names,
    });

    unmount = view.unmount;
    await settle(30);

    return view;
}

/** `renderedText` with the machine-zone start time as `<started>`. */
function textOf(root: Element, startedAt = at(-30 * MINUTE)): string {
    return renderedText(root).split(new Date(startedAt).toLocaleTimeString()).join('<started>');
}

describe('the rendered text of the runs list', () => {
    it('lists runs with the counters and filters', async () => {
        const { root } = await openRuns(listClient(LIST, 60));

        expect(renderedText(root)).toMatchInlineSnapshot(`
          "operate
          /
          runs
          Runs
          Every run of every agent, newest first. Refreshes every 5 s.
          polling · 5 s
          Running
          2
          right now
          Waiting
          1
          for an approval
          Failed · 24 h
          1
          0000000b · BudgetExceeded
          Tokens · 24 h
          3.1k
          deploy 50% · digest 50%
          Agent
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
          Run
          Agent · trigger
          Status
          Usage
          Started
          ↓
          0000000a
          prod
          deploy
          http
          completed
          1.2k in · 340 out
          1.5k tok
          30 minutes ago
          0000000b
          —
          digest
          cron:morning
          failed
          1.2k in · 340 out
          1.5k tok
          about 2 hours ago
          1–25 of 60
          1
          2
          3
          [placeholder=all agents]
          [aria-label=Status filter]
          [aria-label=Created in]
          [title=30 minutes ago]
          [title=about 2 hours ago]
          [aria-label=Run pages]
          [aria-label=Page 1]
          [aria-label=Page 2]
          [aria-label=Page 3]
          [aria-label=Next]
          [aria-label=Last]"
        `);
    });

    it('shows a run list without runs', async () => {
        const { root } = await openRuns(listClient([]));

        expect(renderedText(root)).toMatchInlineSnapshot(`
          "operate
          /
          runs
          Runs
          Every run of every agent, newest first. Refreshes every 5 s.
          polling · 5 s
          Running
          2
          right now
          Waiting
          1
          for an approval
          Failed · 24 h
          0
          no failures
          Tokens · 24 h
          0
          no runs
          Agent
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
          Runs appear here once a trigger starts one.
          [placeholder=all agents]
          [aria-label=Status filter]
          [aria-label=Created in]"
        `);
    });

    it('shows filters that match nothing', async () => {
        const { root } = await openRuns(listClient([]), '/runs?codec=url-simple&filter%5Bstatus%5D=failed');

        expect(renderedText(root)).toMatchInlineSnapshot(`
          "operate
          /
          runs
          Runs
          Every run of every agent, newest first. Refreshes every 5 s.
          polling · 5 s
          Running
          2
          right now
          Waiting
          1
          for an approval
          Failed · 24 h
          0
          no failures
          Tokens · 24 h
          0
          no runs
          Agent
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
          Widen the status or date filter, or pick all agents.
          Clear filters
          [placeholder=all agents]
          [aria-label=Status filter]
          [aria-label=Created in]"
        `);
    });

    it('names the permission a 403 lacks', async () => {
        const { root } = await openRuns(listClient([], 0, {
            run: {
                getMany: async () => {
                    throw refused(Permission.RUN_READ);
                },
            },
        }));

        expect(renderedText(root)).toMatchInlineSnapshot(`
          "operate
          /
          runs
          Runs
          Every run of every agent, newest first. Refreshes every 5 s.
          polling · 5 s
          Listing runs needs
          chamvi_run_read
          . Ask for it, or open a run or an approval by its link."
        `);
    });

    it('shows another load error', async () => {
        let calls = 0;
        const { root } = await openRuns(listClient(LIST, 2, {
            run: {
                getMany: async (query) => {
                    calls += 1;

                    if (filterOf(query).limit === 25 || calls === 1) {
                        throw new ApiError(500, 'internal_error', 'store offline');
                    }

                    return page([]);
                },
            },
        }));

        expect(renderedText(root.querySelector('.ch-err-line')!)).toMatchInlineSnapshot('"internal_error · store offline"');
    });
});

describe('the rendered text of the run page', () => {
    it('shows a completed run with every step kind and a text output', async () => {
        const run = runOf({
            output: 'Deployed v1.2.0.',
            concurrencyKey: 'prod',
            trigger: {
                id: 't1',
                agent: 'deploy',
                trigger: 'http',
                channel: 'http',
                address: 'ops',
                payload: { env: 'prod' },
                receivedAt: at(-30 * MINUTE),
                invoker: {
                    kind: 'token',
                    id: 'admin',
                    name: 'Ada',
                },
                parent: {
                    kind: 'dispatch',
                    runId: '01890000-0000-7000-8000-0000000000aa',
                    agent: 'triage',
                    role: 'deployer',
                    depth: 1,
                },
            },
            settings: {
                model: 'team/large', 
                maxTokens: false, 
                timeoutMs: 100_000, 
            },
            // the limits as the server resolves them from the settings
            budget: { maxSteps: 20, timeoutMs: 100_000 },
            subtreeUsage: { inputTokens: 3000, outputTokens: 500 },
            taint: { at: '2026-11-28T09:31:00.000Z', source: 'web_fetch' },
        } as Partial<RunWire>);
        const { root } = await openRun(runClient({ ...run, steps: STEPS }));

        expect(textOf(root)).toMatchInlineSnapshot(`
          "runs / 0000000a
          Run
          0000000a
          completed
          Untrusted content
          agent
          deploy
          trigger
          http
          dispatched from
          01890000-0000-7000-8000-0000000000aa
          subtree
          3.5k tok
          key
          prod
          invoker
          Ada
          (token)
          started
          <started>
          finished
          20 minutes ago
          settings
          Model: team/large
          Max tokens: no limit
          Timeout: 100 s
          live
          off
          Steps
          1 / 20
          Tokens
          1.2k in · 340 out
          Time
          10:00 / 1:40
          Steps
          5 done
          in
          trigger
          Envelope (first user message)
          received
          30 minutes ago
          #0
          llm
          calls deploy
          1.2 s · 1k tok
          #1
          tool
          lookup
          tool error
          350 ms · error
          #2
          wait
          approval · deploy
          approved
          by Ada
          60.0 s
          #3
          wait
          approval · rollback
          denied
          0 ms
          #4
          tool
          deploy
          20 ms
          Output
          Deployed v1.2.0.
          [aria-label=Untrusted content: first consumed from web_fetch at 2026-11-28T09:31:00.000Z]
          [title=First consumed from web_fetch at 2026-11-28T09:31:00.000Z]
          [title=20 minutes ago]
          [title=30 minutes ago]"
        `);
    });

    it('opens every step', async () => {
        const { root } = await openRun(runClient({ ...runOf({ output: { version: 'v1.2.0' } } as Partial<RunWire>), steps: STEPS }));

        for (const trigger of Array.from(root.querySelectorAll<HTMLElement>('.ch-step-sum'))) {
            trigger.click();
        }

        await settle(30);

        expect(textOf(root.querySelector('[data-testid="timeline"]')!)).toMatchInlineSnapshot(`
          "in
          trigger
          Envelope (first user message)
          received
          about 1 month ago
          {
          "channel"
          :
          "http"
          ,
          "trigger"
          :
          "http"
          ,
          "payload"
          :
          {
          "env"
          :
          "prod"
          } }
          #0
          llm
          calls deploy
          1.2 s · 1k tok
          Finish reason
          tool-calls
          Text
          Deploying now.
          Tool calls
          [ {
          "toolName"
          :
          "deploy"
          ,
          "input"
          :
          {
          "env"
          :
          "prod"
          } } ]
          #1
          tool
          lookup
          tool error
          350 ms · error
          Input
          {
          "q"
          :
          "x"
          }
          tool_error · not found
          #2
          wait
          approval · deploy
          approved
          by Ada
          60.0 s
          Input
          {
          "title"
          :
          "Deploy?"
          ,
          "options"
          :
          [ {
          "id"
          :
          "blue"
          ,
          "label"
          :
          "Blue slot"
          }, {
          "id"
          :
          "green"
          ,
          "label"
          :
          "Green slot"
          } ] }
          Decision
          Approved
          by
          Ada
          (
          user
          )
          : “ship it”
          Selected: Blue slot, other
          #3
          wait
          approval · rollback
          denied
          0 ms
          Input
          {}
          Decision
          Denied
          #4
          tool
          deploy
          20 ms
          Input
          {
          "env"
          :
          "prod"
          }
          Output
          {
          "ok"
          :
          true
          }
          [title=about 1 month ago]"
        `);
        expect(textOf(root.querySelector('.ch-section-head.spaced')!.parentElement!.lastElementChild!)).toMatchInlineSnapshot(`
          "{
          "version"
          :
          "v1.2.0"
          }"
        `);
    });

    it('shows a run waiting on an approval with a peer parent', async () => {
        const run = runOf({
            status: 'waiting',
            finishedAt: undefined,
            trigger: {
                id: 't1',
                agent: 'deploy',
                trigger: 'http',
                channel: 'http',
                payload: {},
                receivedAt: at(-30 * MINUTE),
                parent: {
                    kind: 'peer',
                    peer: 'hq',
                    runId: 'remote-run-1',
                    standIn: 'stand-in-1',
                    agent: 'planner',
                    role: 'deployer',
                    depth: 1,
                    origin: 'Ada',
                },
            },
            waiting: {
                kind: 'approval',
                id: 'a1',
                approvalId: 'a1',
                toolName: 'deploy_prod',
                toolCallId: 'call-1',
                title: 'Deploy prod?',
                expiresAt: at(60 * MINUTE),
            },
        } as Partial<RunWire>);
        const { root } = await openRun(runClient({ ...run, steps: [] }, {}, [
            'event: delta\ndata: {"step":0,"kind":"reasoning","text":"Thinking"}\n\n',
            'event: delta\ndata: {"step":0,"kind":"text","text":"Deploying"}\n\n',
        ]), [Permission.RUN_READ, Permission.RUN_CANCEL]);

        await settle(30);

        expect(textOf(root)).toMatchInlineSnapshot(`
          "runs / 0000000a
          Run
          0000000a
          waiting
          Cancel run
          agent
          deploy
          trigger
          http
          from hq/planner (Ada)
          remote-run-1
          started
          <started>
          live
          SSE
          Steps
          0 / 20
          Tokens
          1.2k in · 340 out
          Time
          30:00 / 15:00
          deploy_prod
          waiting
          The run waits for an approval of this tool call.
          Open approvals
          Steps
          0 done · 1 streaming
          in
          trigger
          Envelope (first user message)
          received
          30 minutes ago
          #0
          llm
          Model turn
          streaming
          run.delta · reasoning, text
          Thinking
          Deploying
          [title=30 minutes ago]"
        `);
    });

    it('shows a run waiting on its dispatched runs', async () => {
        const run = runOf({
            status: 'waiting',
            finishedAt: undefined,
            waiting: {
                kind: 'dispatch',
                id: 'dispatch',
                toolName: 'fan_out',
                toolCallId: 'call-2',
                runIds: ['c1', 'c2', 'c2'],
                expiresAt: at(60 * MINUTE),
            },
        } as Partial<RunWire>);
        const children = page([
            runOf({
                id: '01890000-0000-7000-8000-0000000000c1',
                agent: 'digest',
                status: 'running',
                trigger: {
                    id: 'tc',
                    agent: 'digest',
                    trigger: 'cron:morning',
                    channel: 'dispatch',
                    payload: {},
                    receivedAt: at(-MINUTE),
                    parent: {
                        kind: 'dispatch',
                        runId: ID,
                        agent: 'deploy',
                        role: 'summarize',
                        depth: 1,
                    },
                },
            } as Partial<RunWire>),
        ]);
        const { root } = await openRun(runClient({ ...run, steps: [] }, { run: { getMany: async () => children } }));

        expect(textOf(root.querySelector('[data-testid="dispatch-callout"]')!)).toMatchInlineSnapshot(`
          "fan_out
          waiting
          Waits for 2 dispatched runs."
        `);
        expect(textOf(root.querySelector('[data-testid="children"]')!.closest('.ch-table-card')!.previousElementSibling!)).toMatchInlineSnapshot(`
          "Dispatched runs
          1"
        `);
        expect(textOf(root.querySelector('[data-testid="children"]')!)).toMatchInlineSnapshot(`
          "Run
          Agent
          Role
          Status
          000000c1
          digest
          summarize
          running"
        `);
    });

    it('shows a single dispatched run and a forbidden child listing', async () => {
        const run = runOf({
            status: 'waiting',
            finishedAt: undefined,
            waiting: {
                kind: 'dispatch',
                id: 'dispatch',
                toolName: 'fan_out',
                toolCallId: 'call-2',
                runIds: ['c1'],
                expiresAt: at(60 * MINUTE),
            },
        } as Partial<RunWire>);
        const { root } = await openRun(runClient({ ...run, steps: [] }, {
            run: {
                getMany: async () => {
                    throw refused(Permission.RUN_READ);
                },
            },
        }));

        expect(textOf(root.querySelector('[data-testid="dispatch-callout"]')!)).toMatchInlineSnapshot(`
          "fan_out
          waiting
          Waits for 1 dispatched run."
        `);
        expect(textOf(root.querySelector('[data-testid="children-forbidden"]')!.parentElement!)).toMatchInlineSnapshot(`
          "runs / 0000000a
          Run
          0000000a
          waiting
          Cancel run
          agent
          deploy
          trigger
          http
          started
          <started>
          live
          SSE
          Steps
          0 / 20
          Tokens
          1.2k in · 340 out
          Time
          30:00 / 15:00
          fan_out
          waiting
          Waits for 1 dispatched run.
          Dispatched runs
          Listing dispatched runs needs
          chamvi_run_read
          .
          Steps
          0 done
          in
          trigger
          Envelope (first user message)
          received
          about 1 month ago
          [title=about 1 month ago]"
        `);
    });

    it('shows a run waiting on a remote run', async () => {
        const run = runOf({
            status: 'waiting',
            finishedAt: undefined,
            waiting: {
                kind: 'remote',
                id: 'remote',
                peer: 'hq',
                agent: 'planner',
                remoteRunId: 'remote-run-9',
                expiresAt: at(60 * MINUTE),
                remote: {
                    status: 'waiting',
                    approval: { title: 'Ship the plan?', url: 'https://hq.example.com/ui/approvals?run=remote-run-9' },
                },
            },
        } as Partial<RunWire>);
        const { root } = await openRun(runClient({ ...run, steps: [] }));

        expect(textOf(root.querySelector('[data-testid="remote-callout"]')!)).toMatchInlineSnapshot(`
          "hq/planner
          waiting
          Waits for the remote run
          remote-run-9
          .
          Waits for an approval at the peer: Ship the plan?
          Answer at the peer"
        `);
    });

    it('shows a failed run with its error line', async () => {
        const run = runOf({ status: 'failed', error: { code: 'BudgetExceeded', message: 'The run hit maxSteps.' } } as Partial<RunWire>);
        const { root } = await openRun(runClient({ ...run, steps: [] }));

        expect(textOf(root.querySelector('.ch-run-head')!)).toMatchInlineSnapshot(`
          "Run
          0000000a
          failed
          agent
          deploy
          trigger
          http
          started
          <started>
          finished
          20 minutes ago
          live
          off
          BudgetExceeded · The run hit maxSteps.
          Steps
          0 / 20
          Tokens
          1.2k in · 340 out
          Time
          10:00 / 15:00
          [title=20 minutes ago]"
        `);
    });

    it('names the permission a refused cancel lacks', async () => {
        const run = runOf({ status: 'running', finishedAt: undefined } as Partial<RunWire>);
        const view = await openRun(runClient({ ...run, steps: [] }, {
            run: {
                cancel: async () => {
                    throw refused(Permission.RUN_CANCEL);
                },
            },
        }), [Permission.RUN_READ, Permission.RUN_CANCEL]);

        Array.from(view.root.querySelectorAll('button')).find((button) => button.textContent?.includes('Cancel run'))!.click();
        await settle();
        view.confirm(true);
        await settle(30);

        expect(textOf(view.testId('cancel-error')!)).toMatchInlineSnapshot('"Cancelling this run needs chamvi_run_cancel for deploy."');
    });

    it('shows an unknown run', async () => {
        const { root } = await openRun(runClient(async () => {
            throw new ApiError(404, 'not_found', 'no run');
        }));

        expect(renderedText(root)).toMatchInlineSnapshot(`
          "runs / 0000000a
          Run
          01890000-0000-7000-8000-00000000000a
          does not exist."
        `);
    });

    it('names the permissions a 403 lacks', async () => {
        const { root } = await openRun(runClient(async () => {
            throw refused(Permission.RUN_READ);
        }));

        expect(renderedText(root)).toMatchInlineSnapshot(`
          "runs / 0000000a
          Reading this run needs
          chamvi_run_read
          or
          chamvi_agent_run
          for its agent; a private agent's run needs
          chamvi_agent_read
          for its agent."
        `);
    });

    it('shows another load error', async () => {
        const { root } = await openRun(runClient(async () => {
            throw new ApiError(500, 'internal_error', 'store offline');
        }));

        expect(renderedText(root)).toMatchInlineSnapshot(`
          "runs / 0000000a
          internal_error · store offline"
        `);
    });
});
