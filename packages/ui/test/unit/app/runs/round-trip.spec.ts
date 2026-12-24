/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { defineSimpleAgent } from '@chamvi/core';
import { RUN_LIST_FILTER_FIELDS } from '@chamvi/core-kit';
import type { RunListFilterField } from '@chamvi/core-kit';
import { http } from '@chamvi/http';
import { ApiError, createClient } from '@chamvi/http-kit';
import type { RunListQuery } from '@chamvi/http-kit';
import { and, gte, lte } from '@rapiq/core';
import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { ADMIN_TOKEN, createUiTestApp } from '../../../utils/app.ts';
import { appTransport } from '../../../utils/transport.ts';

/** Agent names, most of which read as another type. */
const NAMES = ['a', 'null', '007', '1e5', '42', 'true'];

/** One completed run per agent, all created at 1 000 000 ms. */
async function setup() {
    const {
        app,
        engine,
        clock,
    } = createUiTestApp({}, NAMES.map((name) => defineSimpleAgent({
        name,
        channels: [http.on()],
        run: () => 'ok',
    })));
    const client = createClient({
        baseURL: 'http://test',
        token: async () => ADMIN_TOKEN,
        transport: appTransport(app),
    });

    for (const name of NAMES) {
        await client.agent.startRun(name, { payload: {} });
    }

    // a dispatched run stays queued until the engine starts
    await engine.start();
    await vi.waitFor(async () => {
        expect((await client.run.getMany({ filters: { status: ['completed'] } })).meta.total).toBe(NAMES.length);
    }, { interval: 5 });

    return {
        client, 
        clock, 
        engine, 
    };
}

describe('client and http app', () => {
    let ctx: Awaited<ReturnType<typeof setup>>;

    beforeEach(async () => {
        ctx = await setup();
    });

    afterEach(async () => {
        await ctx.engine.stop();
    });

    const totalOf = async (query: RunListQuery) => (await ctx.client.run.getMany(query)).meta.total;

    it.each(NAMES)('lists exactly the runs of the agent %s', async (name) => {
        const page = await ctx.client.run.getMany({ filters: { agent: name } });

        expect(page.meta.total).toBe(1);
        expect(page.data[0]!.agent).toBe(name);
    });

    it.each(['two words', ' padded ', 'a,b', '~a', '!a', '"7"', 'it\'s'])('takes a text the bracket dialect cannot carry: %s', async (name) => {
        expect(await totalOf({ filters: { agent: name } })).toBe(0);
    });

    it('takes every filter field core-kit names', async () => {
        const samples: Record<RunListFilterField, RunListQuery> = {
            agent: { filters: { agent: 'a' } },
            createdAt: { filters: and(gte('createdAt', new Date(0).toISOString())) },
            parent: { filters: { parent: 'r1' } },
            status: { filters: { status: ['queued'] } },
            waiting: { filters: { waiting: 'approval' } },
        };

        for (const field of RUN_LIST_FILTER_FIELDS) {
            await expect(ctx.client.run.getMany(samples[field]), field).resolves.toHaveProperty('meta');
        }
    });

    it('round-trips both createdAt bounds', async () => {
        const between = (from: string, to: string) => totalOf({ filters: and(gte('createdAt', from), lte('createdAt', to)) });

        expect(await between('1970-01-01T00:00:00.000Z', '1970-01-01T01:00:00.000Z')).toBe(6);
        expect(await between('1970-01-01T00:00:00.000Z', '1970-01-01T00:00:01.000Z')).toBe(0);
    });

    it('sends statuses as a list', async () => {
        expect(await totalOf({ filters: { status: ['queued', 'running'] } })).toBe(0);
        expect(await totalOf({ filters: { status: ['queued', 'completed'] } })).toBe(6);
        expect(await totalOf({ filters: { status: ['completed'] } })).toBe(6);
        expect(await totalOf({ filters: { status: ['failed'] } })).toBe(0);
    });

    it('refuses a wait kind the route does not take', async () => {
        const error = await ctx.client.run.getMany({ filters: { waiting: 'remote' as never } }).catch((e: unknown) => e);

        expect(error).toBeInstanceOf(ApiError);
        expect(error).toMatchObject({ status: 400, message: 'filter[waiting] takes approval or dispatch.' });
    });

    it('carries the address of a start to the run', async () => {
        const { runId } = await ctx.client.agent.startRun('a', { payload: {}, address: 'thread-7' });

        expect((await ctx.client.run.getOne(runId)).trigger.address).toBe('thread-7');
    });

    it('lists newest first unless the query sorts', async () => {
        ctx.clock.advance(1000);

        const { runId } = await ctx.client.agent.startRun('a', { payload: {} });
        const newestFirst = (await ctx.client.run.getMany()).data;
        const oldestFirst = (await ctx.client.run.getMany({ sorts: 'createdAt' })).data;

        expect(newestFirst).toHaveLength(7);
        expect(newestFirst[0]!.id).toBe(runId);
        expect(oldestFirst.at(-1)!.id).toBe(runId);

        const times = oldestFirst.map((run) => run.createdAt);

        expect(times).toEqual(times.toSorted());
        expect(newestFirst.map((run) => run.createdAt)).toEqual(times.toReversed());
    });
});
