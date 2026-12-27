/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { Permission } from '@chamvi/access';
import type { PermissionBinding } from '@chamvi/access';
import { createShutdown } from '@chamvi/http';
import type { Principal } from '@chamvi/http';
import { EventsClientExtension } from '@modelcontextprotocol/client/ext/events';
import type { EventSubscription } from '@modelcontextprotocol/client/ext/events';
import { buildContext } from '../../../src/app/helpers/index.ts';
import { RUN_STEP_PAGE } from '../../../src/mcp/events/constants.ts';
import { registerMcpRoutes } from '../../../src/mcp/module.ts';
import { RunHttpService } from '../../../src/runs/service.ts';
import { App } from 'routup';
import { ADMIN_TOKEN, READER_TOKEN, createRunTestApp } from '../../utils/app.ts';
import type { TestAppOverrides } from '../../utils/app.ts';
import { connectMcp } from '../../utils/mcp.ts';

const POLL_MS = 10;

function createEventApp(overrides: TestAppOverrides = {}) {
    return createRunTestApp({
        mcp: { events: true },
        ...overrides,
        // the SDK's timers run on the real clock
        stream: { pollMs: POLL_MS, ...overrides.stream },
    });
}

type Setup = ReturnType<typeof createEventApp>;

async function connectEvents(app: Setup['app'], token: string) {
    const events = new EventsClientExtension({ pollIntervalFloorMs: POLL_MS });
    const client = await connectMcp(app, token, { extensions: [events] });

    return { client, events };
}

function dispatchRun(setup: Setup, agent = 'echo') {
    return setup.engine.dispatch({
        agent,
        trigger: 'http',
        channel: 'http',
        payload: {},
    }).then(({ runId }) => runId);
}

async function completedRun(setup: Setup) {
    const runId = await dispatchRun(setup);

    await setup.engine.start();
    await setup.engine.idle();

    return runId;
}

/** The next `count` events, then ends the subscription. */
async function take(subscription: EventSubscription, count: number) {
    const taken: Record<string, unknown>[] = [];

    for await (const event of subscription) {
        taken.push(event.data);

        if (taken.length === count) {
            break;
        }
    }

    return taken;
}

/** The app over a context the spec can read `openStreams` of. */
function createContextApp(overrides: Pick<TestAppOverrides, 'auth' | 'stream'> = {}) {
    const setup = createEventApp();
    const ctx = buildContext({
        engine: setup.engine,
        auth: overrides.auth ?? (async (request) => {
            const token = request.headers.get('authorization')?.slice('Bearer '.length);

            return token ? {
                id: token, 
                kind: 'token', 
                bindings: [{ permission: { name: Permission.RUN_READ } }], 
            } : undefined;
        }),
        stream: { pollMs: POLL_MS, ...overrides.stream },
        onError: vi.fn(),
    });
    const app = new App();

    registerMcpRoutes(app, ctx, { runs: new RunHttpService(ctx) }, { events: true });

    return {
        ...setup, 
        app, 
        ctx, 
    };
}

describe.each(['push', 'poll'] as const)('mcp events by %s', (delivery) => {
    it('run.updated delivers the latest state until the run settled', async () => {
        const setup = createEventApp();
        const runId = await dispatchRun(setup);
        const { events } = await connectEvents(setup.app, ADMIN_TOKEN);
        const subscription = await events.subscribe({
            name: 'run.updated', 
            arguments: { runId }, 
            delivery, 
        });

        await setup.engine.start();

        const seen: unknown[] = [];

        for await (const event of subscription) {
            seen.push(event.data.status);
            expect(event.data).toMatchObject({ id: runId, agentPrivate: false });

            if (event.data.status === 'completed') {
                expect(event.data.output).toBe('done');

                break;
            }
        }

        expect(seen.at(-1)).toBe('completed');
    });

    it('run.updated delivers a change that keeps updatedAt', async () => {
        const setup = createEventApp();
        const runId = await dispatchRun(setup);
        const { events } = await connectEvents(setup.app, ADMIN_TOKEN);
        const subscription = await events.subscribe({
            name: 'run.updated',
            arguments: { runId },
            delivery,
        });

        // as an approval a remote run asks for, or the usage of a child
        await setup.store.runService.update(runId, { subtreeUsage: { inputTokens: 7, outputTokens: 1 } }, { keepUpdatedAt: true });

        expect(await take(subscription, 1)).toMatchObject([{ subtreeUsage: { inputTokens: 7 } }]);
    });

    it('run.step replays from a cursor, on another app over the same store', async () => {
        const setup = createEventApp();
        const runId = await dispatchRun(setup, 'gate');

        await setup.engine.start();
        await setup.engine.idle();
        await setup.engine.approve(runId, { approvalId: await setup.approvalIdOf(runId), approved: true });
        await setup.engine.idle();

        const steps = await setup.store.stepService.find(runId);

        expect(steps.length).toBeGreaterThan(2);

        const first = await connectEvents(setup.app, ADMIN_TOKEN);
        const all = await first.events.subscribe({
            name: 'run.step', 
            arguments: { runId }, 
            delivery, 
            cursor: '-1', 
        });

        expect((await take(all, steps.length)).map((step) => step.index)).toEqual(steps.map((step) => step.index));

        const rebuilt = createRunTestApp({
            engine: setup.engine, 
            mcp: { events: true }, 
            stream: { pollMs: POLL_MS }, 
        });
        const second = await connectEvents(rebuilt.app, ADMIN_TOKEN);
        const rest = await second.events.subscribe({
            name: 'run.step', 
            arguments: { runId }, 
            delivery, 
            cursor: '0', 
        });

        expect((await take(rest, steps.length - 1)).map((step) => step.index)).toEqual(steps.slice(1).map((step) => step.index));
    });

    it('refuses an unreadable and a missing run alike', async () => {
        const setup = createEventApp();
        const runId = await dispatchRun(setup);
        const { events } = await connectEvents(setup.app, 'p:');

        for (const id of [runId, 'nope']) {
            await expect(events.subscribe({
                name: 'run.updated', 
                arguments: { runId: id }, 
                delivery, 
            }))
                .rejects.toMatchObject({ kind: 'notFound', message: 'Run not found' });
        }
    });

    it('ends once the principal may not read the run any more', async () => {
        const bindings: PermissionBinding[] = [{ permission: { name: Permission.RUN_READ } }];
        const principal: Principal = {
            id: 'a', 
            kind: 'user', 
            bindings, 
        };
        const setup = createEventApp({ auth: async () => principal });
        const runId = await dispatchRun(setup);
        const { events } = await connectEvents(setup.app, 'a');
        const subscription = await events.subscribe({
            name: 'run.updated', 
            arguments: { runId }, 
            delivery, 
        });

        bindings.length = 0;
        await setup.engine.start();
        await setup.engine.idle();

        await expect(take(subscription, 1)).rejects.toMatchObject({ kind: 'notFound' });
    });

    it('sends no internal error message', async () => {
        const onError = vi.fn();
        const setup = createEventApp({ onError });
        const runId = await dispatchRun(setup);
        const { client, events } = await connectEvents(setup.app, ADMIN_TOKEN);
        const messages: string[] = [];

        client.onerror = (error) => {
            messages.push(error.message);
        };

        const subscription = await events.subscribe({
            name: 'run.updated', 
            arguments: { runId }, 
            delivery, 
        });
        const spy = vi.spyOn(setup.engine.runService, 'getOne').mockRejectedValue(new Error('secret dsn'));

        await vi.waitFor(() => expect(messages.length).toBeGreaterThan(0));
        spy.mockRestore();
        await subscription.cancel();

        expect(messages.join('\n')).toContain('Internal Server Error');
        expect(messages.join('\n')).not.toContain('secret');
        expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'secret dsn' }));
    });
});

describe('mcp events', () => {
    it('is advertised only when on, and never offers webhooks', async () => {
        const off = await connectEvents(createRunTestApp().app, ADMIN_TOKEN);
        const on = await connectEvents(createEventApp().app, ADMIN_TOKEN);

        expect(off.events.supported).toBe(false);
        expect(on.events.supported).toBe(true);

        const { events } = await on.events.list();

        expect(events.map((event) => event.name).toSorted()).toEqual(['run.step', 'run.updated']);
        expect(JSON.stringify(events)).not.toContain('webhook');
    });

    it('refuses a step cursor that is no index', async () => {
        const setup = createEventApp();
        const runId = await completedRun(setup);
        const { events } = await connectEvents(setup.app, ADMIN_TOKEN);

        await expect(events.subscribe({
            name: 'run.step', 
            arguments: { runId }, 
            cursor: 'x', 
            delivery: 'poll', 
        })).rejects.toMatchObject({ kind: 'invalidParams' });
    });

    it('pages the steps by maxEvents', async () => {
        const setup = createEventApp();
        const runId = await completedRun(setup);
        const step = (await setup.store.stepService.find(runId))[0]!;

        const count = (await setup.store.stepService.find(runId)).length;

        for (let index = count; index < 250; index++) {
            await setup.store.stepService.create({ ...step, index });
        }

        const find = vi.spyOn(setup.engine.stepService, 'find');

        const { events } = await connectEvents(setup.app, ADMIN_TOKEN);
        const subscription = await events.subscribe({
            name: 'run.step', 
            arguments: { runId }, 
            cursor: '-1', 
            delivery: 'push', 
        });

        expect((await take(subscription, 250)).map((data) => data.index)).toEqual(Array.from({ length: 250 }, (_, index) => index));

        // the last step seen is read again, and one more tells whether a page follows
        for (const { value } of find.mock.results) {
            expect((await value).length).toBeLessThanOrEqual(RUN_STEP_PAGE + 2);
        }
    });

    it.each(['push', 'poll'] as const)('delivers steps that share an index by %s, also when a page ends between them', async (delivery) => {
        const setup = createEventApp();
        const runId = await dispatchRun(setup);
        const append = (index: number, name: string) => setup.store.stepService.create({
            runId,
            index,
            name,
            kind: 'tool',
            startedAt: new Date(1_000),
            finishedAt: new Date(2_000),
        });

        for (let index = 0; index < RUN_STEP_PAGE - 1; index++) {
            await append(index, 'before');
        }

        await append(RUN_STEP_PAGE - 1, 'first');
        await append(RUN_STEP_PAGE - 1, 'second');

        const { events } = await connectEvents(setup.app, ADMIN_TOKEN);
        const subscription = await events.subscribe({
            name: 'run.step',
            arguments: { runId },
            cursor: '-1',
            delivery,
        });

        const names: unknown[] = [];

        for await (const event of subscription) {
            names.push(event.data.name);

            if (names.length === RUN_STEP_PAGE + 1) {
                await append(RUN_STEP_PAGE - 1, 'third');
            } else if (names.length === RUN_STEP_PAGE + 2) {
                break;
            }
        }

        expect(names.slice(-4)).toEqual(['before', 'first', 'second', 'third']);
    });

    it('never mixes the principals of interleaved push streams', async () => {
        const setup = createContextApp();
        const runs = setup.engine.runService;
        const seen: string[] = [];
        const getOne = runs.getOne.bind(runs);

        vi.spyOn(runs, 'getOne').mockImplementation((id, actor, options) => {
            seen.push(`${id}:${actor.identity?.id}`);

            return getOne(id, actor, options);
        });

        const [first, second] = [await dispatchRun(setup), await dispatchRun(setup, 'gate')];
        const a = await connectEvents(setup.app, 'a');
        const b = await connectEvents(setup.app, 'b');
        const subscriptions = [
            await a.events.subscribe({
                name: 'run.updated', 
                arguments: { runId: first }, 
                delivery: 'push', 
            }),
            await b.events.subscribe({
                name: 'run.updated', 
                arguments: { runId: second }, 
                delivery: 'push', 
            }),
        ];

        await vi.waitFor(() => expect(seen.length).toBeGreaterThan(20));
        await setup.engine.start();

        const [ofA, ofB] = await Promise.all(subscriptions.map((subscription) => take(subscription, 1)));

        expect(ofA?.[0]?.id).toBe(first);
        expect(ofB?.[0]?.id).toBe(second);
        expect(new Set(seen)).toEqual(new Set([`${first}:a`, `${second}:b`]));
    });

    it('holds a stream.maxOpen slot per push stream, freed when the client goes away', async () => {
        const setup = createContextApp({ stream: { maxOpen: 1 } });
        const runId = await dispatchRun(setup);
        const a = await connectEvents(setup.app, 'a');
        const subscription = await a.events.subscribe({
            name: 'run.updated', 
            arguments: { runId }, 
            delivery: 'push', 
        });

        expect(setup.ctx.openStreams).toBe(1);

        const b = await connectEvents(setup.app, 'b');

        await expect(b.events.subscribe({
            name: 'run.updated', 
            arguments: { runId }, 
            delivery: 'push', 
        }))
            .rejects.toMatchObject({ kind: 'resourceExhausted' });
        expect(setup.ctx.openStreams).toBe(1);

        await subscription.cancel();
        await vi.waitFor(() => expect(setup.ctx.openStreams).toBe(0));

        await b.events.subscribe({
            name: 'run.updated', 
            arguments: { runId }, 
            delivery: 'push', 
        });
        expect(setup.ctx.openStreams).toBe(1);
        await b.client.close();
        await vi.waitFor(() => expect(setup.ctx.openStreams).toBe(0));
    });

    it('ends a push stream once the run settled, and frees its slot', async () => {
        const setup = createContextApp({ stream: { maxOpen: 1 } });
        const runId = await dispatchRun(setup);
        const { events } = await connectEvents(setup.app, 'a');

        for (const name of ['run.updated', 'run.step']) {
            const subscription = await events.subscribe({
                name,
                arguments: { runId },
                delivery: 'push',
            });

            // the second subscription opens on the settled run
            await setup.engine.start();
            await setup.engine.idle();

            const seen: Record<string, unknown>[] = [];

            await expect((async () => {
                for await (const event of subscription) {
                    seen.push(event.data);
                }
            })()).rejects.toMatchObject({ kind: 'unsupported', message: 'The run settled (completed), no event follows.' });

            if (name === 'run.updated') {
                expect(seen.at(-1)).toMatchObject({ status: 'completed' });
            }

            await vi.waitFor(() => expect(setup.ctx.openStreams).toBe(0));
        }
    });

    it('delivers every step to a stream that replays a settled run before it ends', async () => {
        const setup = createEventApp();
        const runId = await completedRun(setup);
        const steps = await setup.store.stepService.find(runId);
        const { events } = await connectEvents(setup.app, ADMIN_TOKEN);
        const subscription = await events.subscribe({
            name: 'run.step',
            arguments: { runId },
            delivery: 'push',
            cursor: '-1',
        });
        const seen: unknown[] = [];

        await expect((async () => {
            for await (const event of subscription) {
                seen.push(event.data.index);
            }
        })()).rejects.toMatchObject({ kind: 'unsupported' });
        expect(steps.length).toBeGreaterThan(0);
        expect(seen).toEqual(steps.map((step) => step.index));
    });

    it('polls take no room from push streams', async () => {
        const setup = createContextApp({ stream: { maxOpen: 2 } });
        const { events } = await connectEvents(setup.app, 'a');

        for (let i = 0; i < 2; i++) {
            const polled = await events.subscribe({
                name: 'run.updated',
                arguments: { runId: await dispatchRun(setup) },
                delivery: 'poll',
            });

            await polled.cancel();
        }

        const b = await connectEvents(setup.app, 'b');
        const pushed = await b.events.subscribe({
            name: 'run.updated',
            arguments: { runId: await dispatchRun(setup) },
            delivery: 'push',
        });

        expect(setup.ctx.openStreams).toBe(1);
        await pushed.cancel();
    });

    it('is refused while a run stream or wait holds the last slot', async () => {
        const setup = createContextApp({ stream: { maxOpen: 1 } });
        const runId = await dispatchRun(setup);

        setup.ctx.openStreams = 1;

        const { events } = await connectEvents(setup.app, 'a');

        await expect(events.subscribe({
            name: 'run.updated', 
            arguments: { runId }, 
            delivery: 'push', 
        }))
            .rejects.toMatchObject({ kind: 'resourceExhausted' });
        expect(setup.ctx.openStreams).toBe(1);
    });

    it('closes the push streams on shutdown', async () => {
        const setup = createContextApp();
        const runId = await dispatchRun(setup);
        const { events } = await connectEvents(setup.app, 'a');

        await events.subscribe({
            name: 'run.updated', 
            arguments: { runId }, 
            delivery: 'push', 
        });
        expect(setup.ctx.openStreams).toBe(1);

        await Promise.all([...setup.ctx.closers].map((close) => close()));
        await vi.waitFor(() => expect(setup.ctx.openStreams).toBe(0));
    });

    it('lets an app with an open push stream shut down', async () => {
        const base = createEventApp();
        const shutdown = createShutdown({ engine: base.engine });
        const setup = createEventApp({ engine: base.engine, shutdown });
        const runId = await dispatchRun(setup);
        const { events } = await connectEvents(setup.app, READER_TOKEN);

        await events.subscribe({
            name: 'run.updated', 
            arguments: { runId }, 
            delivery: 'push', 
        });
        await shutdown.shutdown();
        expect(shutdown.shuttingDown).toBe(true);
    });
});
