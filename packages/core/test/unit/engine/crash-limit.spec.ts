/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { MockLanguageModelV4 } from 'ai/test';
import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';
import { InvalidAgentDefinitionError, defineModelAgent } from '@chamvi/core';
import type { IEngine } from '@chamvi/core';
import type { Run } from '@chamvi/core-kit';
import { RunStatus } from '@chamvi/core-kit';
import { remoteStartKey } from '../../../src/engine/remote/helpers/index.ts';
import type { IRunService } from '../../../src/run/index.ts';
import { RunService } from '../../../src/run/index.ts';
import { ControllableClock } from '../../utils/clock.ts';
import { createTestEngine, createTestServices } from '../../utils/engine.ts';
import type { TestEngineOptions, TestServiceSet } from '../../utils/engine.ts';

const TTL = 1_000;
const engines: IEngine[] = [];

afterEach(() => {
    for (const engine of engines) {
        engine.stop();
    }

    engines.length = 0;
});

/** Counts its calls; each one hangs until it is aborted. */
function hangingModel() {
    let entered = Promise.withResolvers<void>();
    const calls = { count: 0 };
    const model = new MockLanguageModelV4({
        doStream: async (options) => {
            calls.count++;
            entered.resolve();
            entered = Promise.withResolvers<void>();

            return new Promise((_resolve, reject) => {
                options.abortSignal?.addEventListener('abort', () => reject(options.abortSignal?.reason));
            });
        },
    });

    return {
        model,
        calls,
        next: () => entered.promise,
    };
}

function setup(options: { runService?: (ctx: ConstructorParameters<typeof RunService>[0]) => IRunService } = {}) {
    const clock = new ControllableClock(new Date(10_000));
    const store = createTestServices({ clock, ...options });
    const hanging = hangingModel();
    const agent = defineModelAgent({
        name: 'a',
        instructions: 'Test',
        model: hanging.model,
    });
    let replicas = 0;

    return {
        clock,
        store,
        hanging,
        /** An engine whose own clock stands still: it never renews a claim, like a killed process. */
        replica(overrides: Partial<TestEngineOptions> = {}) {
            const errors: unknown[] = [];
            const engine = createTestEngine({
                services: store,
                agents: [agent],
                owner: `replica-${replicas++}`,
                clock: new ControllableClock(new Date(clock.now())),
                claimTtlMs: TTL,
                onError: (error) => {
                    errors.push(error);
                },
                ...overrides,
            });

            engines.push(engine);

            return { engine, errors };
        },
    };
}

/** Stores a run left `running` by a process that died: its claim is expired. */
async function crashedRun(store: TestServiceSet, clock: ControllableClock, overrides: Partial<Run> = {}): Promise<Run> {
    const now = new Date(clock.now());
    const id = overrides.id ?? 'r1';
    const run: Run = {
        id,
        agent: 'a',
        status: RunStatus.RUNNING,
        trigger: {
            id: `t-${id}`,
            agent: 'a',
            trigger: 'http',
            channel: 'http',
            payload: {},
            receivedAt: now,
        },
        claim: { owner: 'dead', expiresAt: now },
        usage: { inputTokens: 0, outputTokens: 0 },
        createdAt: now,
        updatedAt: now,
        ...overrides,
    };

    await store.runService.create(run);

    return run;
}

describe('crash limit', () => {
    it('fails a run whose process dies in every execution at the fifth crash, without another model call', async () => {
        const {
            clock,
            store,
            hanging,
            replica,
        } = setup();
        const first = replica();
        let called = hanging.next();

        await first.engine.start();

        const { runId } = await first.engine.dispatch({
            agent: 'a',
            trigger: 'http',
            channel: 'http',
            payload: {},
        });

        await called;

        for (let crashes = 1; crashes <= 4; crashes++) {
            clock.advance(TTL);
            called = hanging.next();
            await replica().engine.start();
            await called;

            expect(await store.runService.findOne(runId)).toMatchObject({ status: 'running', crashes });
        }

        clock.advance(TTL);

        const { engine: last, errors } = replica();
        const settled: Run[] = [];

        last.on('run.updated', ({ run }) => {
            settled.push(run);
        });
        expect(await last.recover()).toBe(0);
        await last.idle();

        const run = await store.runService.findOne(runId);

        expect(run).toMatchObject({
            status: 'failed',
            crashes: 5,
            error: { code: 'crash_limit' },
            finishedAt: new Date(last.clock.now()),
        });
        expect(run).not.toHaveProperty('claim');
        expect(hanging.calls.count).toBe(5);
        expect(settled.map((updated) => updated.status)).toEqual(['failed']);
        expect(errors).toEqual([]);
    });

    it('never counts a drained run', async () => {
        const {
            clock,
            store,
            hanging,
            replica,
        } = setup();

        await crashedRun(store, clock, { status: RunStatus.QUEUED, claim: undefined });

        for (let drains = 0; drains < 3; drains++) {
            const called = hanging.next();
            const own = new ControllableClock(new Date(clock.now()));
            const { engine } = replica({ recoveryMaxCrashes: 1, clock: own });

            await engine.start();
            await called;

            const drained = engine.drain({ timeoutMs: 10 });

            // drain arms its deadline after stopping the channels and the queue
            await new Promise<void>((resolve) => {
                setImmediate(resolve);
            });
            own.advance(10);
            await drained;
            expect((await store.runService.findOne('r1'))?.status).toBe('interrupted');
        }

        expect(await store.runService.findOne('r1')).not.toHaveProperty('crashes');
    });

    it('does not count a run drained between the listing and the claim', async () => {
        class DrainingService extends RunService {
            override async claim(...args: Parameters<IRunService['claim']>) {
                await super.update(args[0], { status: RunStatus.INTERRUPTED, claim: undefined });

                return super.claim(...args);
            }
        }

        const {
            clock,
            store,
            replica,
        } = setup({ runService: (ctx) => new DrainingService(ctx) });

        await crashedRun(store, clock);

        expect(await replica({ recoveryMaxCrashes: 1 }).engine.recover()).toBe(1);

        const run = await store.runService.findOne('r1');

        expect(run?.status).toBe('queued');
        expect(run).not.toHaveProperty('crashes');
    });

    it('two replicas recovering at once count one crash once', async () => {
        const {
            clock,
            store,
            replica,
        } = setup();

        await crashedRun(store, clock);

        const recovered = await Promise.all([replica().engine.recover(), replica().engine.recover()]);

        expect(recovered.toSorted((a, b) => a - b)).toEqual([0, 1]);
        expect(await store.runService.findOne('r1')).toMatchObject({ status: 'queued', crashes: 1 });
    });

    it('settles a run with a requested cancel cancelled at the limit, keeping the reason of the registry', async () => {
        const {
            clock,
            store,
            hanging,
            replica,
        } = setup();
        const error = { code: 'agent_removed', message: 'removed' };

        await crashedRun(store, clock, {
            cancelRequested: true,
            crashes: 4,
            error,
        });

        expect(await replica().engine.recover()).toBe(0);
        expect(await store.runService.findOne('r1')).toMatchObject({
            status: 'cancelled',
            crashes: 5,
            error,
        });
        expect(hanging.calls.count).toBe(0);
    });

    it('fails a run of an agent the recovering replica does not hold', async () => {
        const {
            clock,
            store,
            replica,
        } = setup();

        await crashedRun(store, clock, { agent: 'elsewhere', crashes: 4 });

        const { engine, errors } = replica();

        expect(await engine.recover()).toBe(0);
        expect(await store.runService.findOne('r1')).toMatchObject({ status: 'failed', error: { code: 'crash_limit' } });
        expect(errors).toEqual([]);
    });

    it('answers a parent waiting on a run that hits the limit', async () => {
        const {
            clock,
            store,
            replica,
        } = setup();
        const parent = await crashedRun(store, clock, {
            id: 'parent',
            status: RunStatus.WAITING,
            claim: undefined,
            waiting: {
                kind: 'dispatch',
                id: '0:c1:w1',
                toolName: 'fan',
                toolCallId: 'c1',
                runIds: ['r1'],
                expiresAt: new Date(clock.now() + 60_000),
            },
        });

        await crashedRun(store, clock, {
            crashes: 4,
            parentRunId: parent.id,
            trigger: {
                ...parent.trigger,
                id: 't-r1',
                channel: 'agent',
                parent: {
                    kind: 'dispatch',
                    runId: parent.id,
                    agent: 'a',
                    role: 'dispatch',
                    depth: 1,
                },
            },
        });

        const { engine, errors } = replica();

        expect(await engine.recover()).toBe(0);
        expect((await store.runService.findOne('r1'))?.status).toBe('failed');

        const resumed = await store.runService.findOne(parent.id);

        expect(resumed?.status).toBe('queued');
        expect(errors).toEqual([]);
    });

    it('settles cancelled when the cancel lands right before the settle writes', async () => {
        const {
            clock,
            store,
            replica,
        } = setup();
        const updateWith = store.runService.updateWith.bind(store.runService);

        store.runService.updateWith = async (id, derive, expected) => {
            // another replica's cancel()
            await updateWith(id, () => ({ cancelRequested: true }));

            return updateWith(id, derive, expected);
        };

        await crashedRun(store, clock, { crashes: 4 });

        expect(await replica().engine.recover()).toBe(0);
        expect(await store.runService.findOne('r1')).toMatchObject({ status: 'cancelled', crashes: 5 });
    });

    it('counts a remote stand-in once its start was answered', async () => {
        const {
            clock,
            store,
            replica,
        } = setup();
        const attempt = {
            peer: 'p',
            agent: 'a',
            role: 'dispatch',
            at: 0,
        };

        await crashedRun(store, clock);
        await store.effectService.save(remoteStartKey('r1'), { attempt });
        expect(await replica({ recoveryMaxCrashes: 1 }).engine.recover()).toBe(1);

        await store.runService.update('r1', { status: RunStatus.RUNNING });
        await store.effectService.save(remoteStartKey('r1'), { runId: 'remote', peer: 'p' });
        expect(await replica({ recoveryMaxCrashes: 1 }).engine.recover()).toBe(0);
        expect(await store.runService.findOne('r1')).toMatchObject({ status: 'failed', error: { code: 'crash_limit' } });
    });

    it('requeues without a limit when it is false, and still counts', async () => {
        const {
            clock,
            store,
            replica,
        } = setup();

        await crashedRun(store, clock, { crashes: 99 });

        expect(await replica({ recoveryMaxCrashes: false }).engine.recover()).toBe(1);
        expect(await store.runService.findOne('r1')).toMatchObject({ status: 'queued', crashes: 100 });
    });

    it.each([0, -1, 1.5, NaN, Infinity, '5', true, null])('refuses the limit %s', (value) => {
        expect(() => createTestEngine({ recoveryMaxCrashes: value as number }))
            .toThrow(InvalidAgentDefinitionError);
    });
});
