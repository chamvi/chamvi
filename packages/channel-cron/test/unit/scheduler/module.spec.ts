/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import type {
    Agent,
    ChannelSubscription,
    IChannel,
    IEngine,
} from '@chamvi/core';
import {
    InvalidAgentDefinitionError,
    defineModelAgent,
} from '@chamvi/core';
import { assertSchedulable, cron, cronChannel } from '@chamvi/channel-cron';
import { createScheduler } from '../../../src/scheduler/module.ts';
import type { IScheduler, SchedulerOptions } from '../../../src/scheduler/types.ts';
import { textModel } from '../../utils/model.ts';
import { ControllableClock, createTestEngine } from '@chamvi/test-kit';
import { advance } from '../../utils/clock.ts';

// a channel without behaviour, so subscriptions of another channel validate
const other: IChannel = { name: 'http' };
const otherOn = (id: string): ChannelSubscription => ({
    channel: 'http',
    id,
    options: {},
});
const channels = () => [cronChannel(), cronChannel({ name: 'cron-eu' }), other];

const agentWith = (subscriptions: ChannelSubscription[]) => defineModelAgent({
    name: 'sweep',
    model: textModel(),
    instructions: 'x',
    channels: subscriptions,
});

describe('createScheduler', () => {
    let schedulers: IScheduler[] = [];
    let clock: ControllableClock;

    const make = (
        storage: IEngine,
        agents: Agent[],
        opts: Partial<SchedulerOptions> = {},
    ) => {
        const engine = createTestEngine({
            replicaOf: storage,
            agents,
            channels: channels(),
            owner: opts.owner,
        });
        const scheduler = createScheduler({
            engine,
            channel: 'cron',
            onError: () => {},
            ...opts,
        });

        schedulers.push(scheduler);

        return scheduler;
    };

    const runs = async (storage: IEngine) => (await storage.runService.find({ agent: 'sweep' })).data;

    beforeEach(() => {
        clock = new ControllableClock(new Date('2026-03-01T07:59:30Z'));
    });

    afterEach(async () => {
        await Promise.all(schedulers.map((s) => s.stop()));
        schedulers = [];
    });

    it('two replicas on one store dispatch once per tick', async () => {
        const storage = createTestEngine({ agents: [], clock });
        const agents = [agentWith([cron.on('* * * * *', { overlap: 'allow' })])];
        const a = make(storage, agents, { owner: 'a' });
        const b = make(storage, agents, { owner: 'b' });

        await a.start();
        await b.start();

        await advance(clock, 60_000);
        expect(await runs(storage)).toHaveLength(1);

        await advance(clock, 60_000);
        expect(await runs(storage)).toHaveLength(2);
    });

    // the instants `GET /schedules` announces (@chamvi/http's schedules.spec.ts)
    it.each([
        ['Saturday', '2026-01-30', '2026-01-31'],
        ['Sunday', '2026-05-29', '2026-05-31'],
    ])('LW fires on the Friday of a month that ends on a %s, not on its last day', async (_, friday, last) => {
        const before = (day: string) => new Date(new Date(`${day}T00:00:00Z`).getTime() - 30_000);
        const fired = async (from: Date) => {
            const storage = createTestEngine({ agents: [], clock: new ControllableClock(from) });

            await make(storage, [agentWith([cron.on('0 0 LW * *', { timezone: 'UTC' })])]).start();
            await advance(storage.clock as ControllableClock, 60_000);

            return (await runs(storage)).map((run) => run.trigger.payload);
        };

        expect(await fired(before(friday))).toEqual([{ scheduledAt: `${friday}T00:00:00.000Z` }]);
        expect(await fired(before(last))).toEqual([]);
    });

    it('does not fire on start', async () => {
        const storage = createTestEngine({ agents: [], clock });
        const scheduler = make(storage, [agentWith([cron.on('* * * * *')])]);

        await scheduler.start();

        await advance(clock, 29_000);

        expect(await runs(storage)).toHaveLength(0);
    });

    it('a restart between ticks dispatches nothing until the next tick', async () => {
        const storage = createTestEngine({ agents: [], clock });
        const agents = [agentWith([cron.on('* * * * *')])];
        const before = make(storage, agents, { owner: 'old' });

        await before.start();
        await advance(clock, 10_000);
        await before.stop();

        const after = make(storage, agents, { owner: 'new' });

        await after.start();
        await advance(clock, 19_000);
        expect(await runs(storage)).toHaveLength(0);

        await advance(clock, 1_000);
        expect(await runs(storage)).toHaveLength(1);
    });

    it('honours the subscription timezone', async () => {
        const storage = createTestEngine({ agents: [], clock });
        const scheduler = make(storage, [agentWith([cron.on('0 9 * * *', { timezone: 'Europe/Berlin' })])]);

        await scheduler.start();

        await advance(clock, 60_000);

        const [run] = await runs(storage);

        expect(run?.trigger.payload).toEqual({ scheduledAt: '2026-03-01T08:00:00.000Z' });
    });

    it('ignores subscriptions of other channels', async () => {
        const storage = createTestEngine({ agents: [], clock });
        const scheduler = make(storage, [agentWith([otherOn('http'), cronChannel({ name: 'cron-eu' }).on('* * * * *')])]);

        await scheduler.start();

        await advance(clock, 120_000);

        expect(await runs(storage)).toHaveLength(0);
    });

    it('stop() unschedules', async () => {
        const storage = createTestEngine({ agents: [], clock });
        const scheduler = make(storage, [agentWith([cron.on('* * * * *', { overlap: 'allow' })])]);

        await scheduler.start();
        await scheduler.stop();

        await advance(clock, 120_000);

        expect(await runs(storage)).toHaveLength(0);
    });

    it('reports a failing lock and keeps ticking', async () => {
        const error = new Error('lock store down');
        const storage = createTestEngine({ agents: [], clock });
        const acquire = storage.lockService.acquire.bind(storage.lockService);

        vi.spyOn(storage.lockService, 'acquire')
            .mockRejectedValueOnce(error)
            .mockImplementation(acquire);

        const onError = vi.fn();
        const scheduler = make(storage, [agentWith([cron.on('* * * * *', { overlap: 'allow' })])], { onError });

        await scheduler.start();

        await advance(clock, 60_000);
        expect(onError).toHaveBeenCalledWith(error, { agent: 'sweep', subscription: 'cron:* * * * *' });
        expect(await runs(storage)).toHaveLength(0);

        await advance(clock, 60_000);
        expect(await runs(storage)).toHaveLength(1);
    });

    it('rejects a cron subscription hubwire cannot schedule', () => {
        const storage = createTestEngine({ agents: [], clock });
        const divergent = agentWith([cron.on('0 0 * * 1/2')]);

        expect(() => make(storage, [divergent])).toThrow(InvalidAgentDefinitionError);
        expect(() => make(storage, [divergent])).toThrow(/sweep.*cron:0 0 \* \* 1\/2/);

        const malformed = agentWith([{
            channel: 'cron',
            id: 'bad',
            options: { expression: 'not a cron', overlap: 'skip' },
        }]);

        expect(() => make(storage, [malformed])).toThrow(InvalidAgentDefinitionError);
        expect(() => make(storage, [malformed])).toThrow(/sweep.*bad/);
    });

    it('reports a folder agent hubwire cannot schedule instead of throwing', async () => {
        const onError = vi.fn();
        const engine = createTestEngine({
            agents: [],
            channels: channels(),
            clock,
        });

        await engine.putAgent(agentWith([cron.on('0 0 * * 1/2')]), { revision: 'h1' });

        const scheduler = createScheduler({
            engine,
            channel: 'cron',
            onError,
        });

        schedulers.push(scheduler);

        expect(onError).toHaveBeenCalledWith(expect.any(InvalidAgentDefinitionError), {
            agent: 'sweep',
            subscription: 'cron:0 0 * * 1/2',
        });
    });

    it('assertSchedulable refuses what createScheduler refuses and accepts the rest', () => {
        expect(() => assertSchedulable(agentWith([cron.on('0 0 * * 1/2')]))).toThrow(InvalidAgentDefinitionError);
        expect(() => assertSchedulable(agentWith([cron.on('0 0 * * 1/2')]))).toThrow(/sweep.*cron:0 0 \* \* 1\/2/);
        expect(() => assertSchedulable(agentWith([cron.on('0 9 * * *', { timezone: 'Europe/Berlin' }), otherOn('http')]))).not.toThrow();
        expect(() => assertSchedulable(agentWith([]))).not.toThrow();
    });

    it('assertSchedulable checks only the named channel', () => {
        const eu = cronChannel({ name: 'cron-eu' });
        const agent = agentWith([eu.on('0 0 * * 1/2')]);

        expect(() => assertSchedulable(agent)).not.toThrow();
        expect(() => assertSchedulable(agent, 'cron-eu')).toThrow(InvalidAgentDefinitionError);
    });

    describe('agents changed at runtime', () => {
        const another = () => defineModelAgent({
            name: 'other',
            model: textModel(),
            instructions: 'x',
            channels: [otherOn('http')],
        });

        const live = (agents: Agent[], opts: Partial<SchedulerOptions> = {}) => {
            const engine = createTestEngine({
                agents,
                channels: channels(),
                clock,
            });
            const scheduler = createScheduler({
                engine,
                channel: 'cron',
                onError: () => {},
                ...opts,
            });

            schedulers.push(scheduler);

            return {
                storage: engine,
                engine,
                scheduler,
            };
        };

        it('schedules an agent added after start', async () => {
            const {
                storage,
                engine,
                scheduler,
            } = live([another()]);

            await scheduler.start();

            await engine.putAgent(agentWith([cron.on('* * * * *', { overlap: 'allow' })]));
            await advance(clock, 60_000);

            expect(await runs(storage)).toHaveLength(1);
        });

        it('starts an agent added before start only once started', async () => {
            const {
                storage,
                engine,
                scheduler,
            } = live([another()]);

            await engine.putAgent(agentWith([cron.on('* * * * *', { overlap: 'allow' })]));

            await advance(clock, 60_000);
            expect(await runs(storage)).toHaveLength(0);

            await scheduler.start();
            await advance(clock, 60_000);
            expect(await runs(storage)).toHaveLength(1);
        });

        it('a replaced agent fires on its new expression only', async () => {
            const {
                storage,
                engine,
                scheduler,
            } = live([agentWith([cron.on('* * * * *', { overlap: 'allow' })])]);

            await scheduler.start();

            await engine.putAgent(agentWith([cron.on('0 9 * * *', { timezone: 'UTC' })]));
            await advance(clock, 120_000);
            expect(await runs(storage)).toHaveLength(0);

            await advance(clock, 3_600_000);

            const fired = await runs(storage);

            expect(fired.map((run) => run.trigger.trigger)).toEqual(['cron:0 9 * * *']);
        });

        it('a removed agent no longer fires', async () => {
            const onError = vi.fn();
            const {
                storage,
                engine,
                scheduler,
            } = live([agentWith([cron.on('* * * * *', { overlap: 'allow' })]), another()], { onError });

            await scheduler.start();

            await engine.removeAgent('sweep');
            await advance(clock, 120_000);

            expect(await runs(storage)).toHaveLength(0);
            expect(onError).not.toHaveBeenCalled();
        });

        it('reports a replaced agent hubwire cannot schedule', async () => {
            const onError = vi.fn();
            const {
                storage,
                engine,
                scheduler,
            } = live([agentWith([cron.on('* * * * *', { overlap: 'allow' })])], { onError });

            await scheduler.start();

            await engine.putAgent(agentWith([cron.on('0 0 * * 1/2')]));

            expect(onError).toHaveBeenCalledTimes(1);
            expect(onError).toHaveBeenCalledWith(expect.any(InvalidAgentDefinitionError), {
                agent: 'sweep',
                subscription: 'cron:0 0 * * 1/2',
            });
            await advance(clock, 120_000);
            expect(await runs(storage)).toHaveLength(0);
        });

        it('stop() ends the subscription', async () => {
            const {
                storage,
                engine,
                scheduler,
            } = live([another()]);

            await scheduler.start();
            await scheduler.stop();

            await engine.putAgent(agentWith([cron.on('* * * * *', { overlap: 'allow' })]));
            await scheduler.start();
            await advance(clock, 120_000);

            expect(await runs(storage)).toHaveLength(0);
        });
    });

    it('rejects an invalid lockTtlMs', () => {
        const storage = createTestEngine({ agents: [], clock });
        const agents = [agentWith([cron.on('* * * * *')])];

        expect(() => make(storage, agents, { lockTtlMs: 0 })).toThrow(InvalidAgentDefinitionError);
    });
});
