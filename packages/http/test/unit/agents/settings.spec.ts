/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { describe, expect, it } from 'vitest';
import { Permission } from '@chamvi/access';
import type { AgentSettingView, AgentSettingsView } from '@chamvi/core-kit';
import { createHttpApp } from '@chamvi/http';
import type { App } from 'routup';
import {
    ADMIN_TOKEN,
    READER_TOKEN,
    call,
    restricted,
    testAuth,
    tokenFor,
} from '../../utils/app.ts';
import { createModelTestApp } from '../../utils/models.ts';

const path = (agent = 'ops') => `/agents/${agent}/settings`;

async function read(app: App, agent?: string, token = ADMIN_TOKEN): Promise<AgentSettingsView> {
    const response = await call(app, 'GET', path(agent), { token });

    expect(response.status).toBe(200);

    return response.json();
}

async function change(app: App, changes: unknown, agent?: string, token = ADMIN_TOKEN) {
    const response = await call(app, 'PATCH', path(agent), { token, body: { changes } });

    return { status: response.status, body: await response.json() };
}

function settingOf(view: AgentSettingsView, name: string): AgentSettingView | undefined {
    return view.data.find((entry) => entry.name === name);
}

describe('GET /agents/{name}/settings', () => {
    it('lists each setting of the kind with its source', async () => {
        const { app } = createModelTestApp();

        expect(await read(app)).toEqual({
            agent: 'ops',
            registered: true,
            data: [
                {
                    name: 'model',
                    value: 'team/default',
                    source: 'default',
                },
                {
                    name: 'maxSteps',
                    value: 5,
                    source: 'code',
                },
                {
                    name: 'maxTokens',
                    value: false,
                    source: 'default',
                },
                {
                    name: 'timeoutMs',
                    value: 900_000,
                    source: 'default',
                },
                {
                    name: 'concurrencyMaxRuns',
                    value: 2,
                    source: 'code',
                },
            ],
        });
        expect((await read(app, 'fan')).data.map(({ name }) => name)).toEqual(['timeoutMs', 'concurrencyMaxRuns']);
        expect((await read(app, 'far')).data.map(({ name }) => name)).toEqual(['concurrencyMaxRuns']);
    });

    it('shows a model object of the code as a label', async () => {
        const { app } = createModelTestApp();
        const model = settingOf(await read(app, 'vault'), 'model');

        expect(model).toEqual({
            name: 'model',
            value: expect.stringMatching(/^[^/]+\/.+$/),
            object: true,
            source: 'code',
        });

        const { body } = await change(app, [{ name: 'model', value: 'team/m' }], 'vault');

        expect(settingOf(body, 'model')).toMatchObject({
            value: 'team/m',
            source: 'setting',
            overridden: model!.value,
        });
        expect(settingOf(body, 'model')).not.toHaveProperty('object');
    });

    it('is what GET /agents says of the model: a label, and what a stored one replaces', async () => {
        const { app } = createModelTestApp();
        const modelOf = async (name: string) => (await (await call(app, 'GET', '/agents', { token: ADMIN_TOKEN })).json())
            .data.find((agent: { name: string }) => agent.name === name).model;
        const label = settingOf(await read(app, 'vault'), 'model')!.value;

        expect(await modelOf('vault')).toEqual({
            ref: label, 
            object: true, 
            source: 'code', 
        });
        expect(await modelOf('ops')).toEqual({ ref: 'team/default', source: 'default' });
        await change(app, [{ name: 'model', value: 'team/m' }], 'vault');
        expect(await modelOf('vault')).toEqual({
            ref: 'team/m', 
            source: 'setting', 
            overridden: label, 
        });
    });

    it('is a 404 for an unknown agent, the name of the default included', async () => {
        const { app } = createModelTestApp();

        for (const name of ['nobody', '*', '%2A']) {
            const response = await call(app, 'GET', path(name), { token: ADMIN_TOKEN });

            expect(response.status).toBe(404);
        }
    });

    it('hides an agent the app does not serve, whatever is stored of it', async () => {
        const { engine, settings } = createModelTestApp();
        const app = createHttpApp({
            engine,
            auth: testAuth,
            agents: ['ops'],
            metrics: false,
            openapi: false,
        });

        await settings.save('fan', [{ name: 'model', value: 'team/m' }]);

        expect((await read(app)).registered).toBe(true);
        expect((await call(app, 'GET', path('fan'), { token: ADMIN_TOKEN })).status).toBe(404);
        expect((await (await call(app, 'GET', '/models', { token: ADMIN_TOKEN })).json()).agents).toEqual([]);
    });
});

describe('PATCH /agents/{name}/settings', () => {
    it('stores, changes and resets, with who and when; a new run uses them', async () => {
        const { app, engine } = createModelTestApp();

        await engine.start();

        const stored = await change(app, [
            // a model id may hold slashes
            { name: 'model', value: 'team/vendor/m:free' },
            { name: 'maxTokens', value: 500 },
            { name: 'concurrencyMaxRuns', value: false },
        ]);

        expect(stored.status).toBe(200);
        expect(settingOf(stored.body, 'model')).toEqual({
            name: 'model',
            value: 'team/vendor/m:free',
            source: 'setting',
            overridden: 'team/default',
            revision: expect.any(String),
            updatedAt: new Date(1_000_000).toISOString(),
            updatedBy: 'token:admin',
        });
        expect(settingOf(stored.body, 'concurrencyMaxRuns')).toMatchObject({ value: false, overridden: 2 });
        expect(stored.body).toEqual(JSON.parse(JSON.stringify(await read(app))));

        const { runId } = await engine.dispatch({
            agent: 'ops',
            trigger: 'http',
            channel: 'http',
            payload: 'x',
        });

        await engine.idle();
        await engine.stop();
        expect(await engine.runService.findOne(runId)).toMatchObject({
            output: 'from team/vendor/m:free',
            settings: { model: 'team/vendor/m:free', maxTokens: 500 },
        });

        const reset = await change(app, [{
            name: 'model',
            value: null,
            revision: settingOf(stored.body, 'model')!.revision,
        }]);

        expect(settingOf(reset.body, 'model')).toEqual({
            name: 'model',
            value: 'team/default',
            source: 'default',
        });
        expect(settingOf(reset.body, 'maxTokens')).toMatchObject({ value: 500 });
    });

    it('applies all or none: a stale revision is a 409, also of a value deleted and stored again', async () => {
        const { app } = createModelTestApp();
        const first = settingOf((await change(app, [{ name: 'maxSteps', value: 7 }])).body, 'maxSteps')!;

        await change(app, [{
            name: 'maxSteps',
            value: null,
            revision: first.revision,
        }]);
        await change(app, [{ name: 'maxSteps', value: 7 }]);

        for (const revision of [first.revision, undefined]) {
            const stale = await change(app, [
                { name: 'timeoutMs', value: 5 },
                {
                    name: 'maxSteps',
                    value: 9,
                    revision,
                },
            ]);

            expect(stale).toMatchObject({ status: 409, body: { code: 'agent_setting_changed' } });
        }

        const after = await read(app);

        expect(settingOf(after, 'maxSteps')).toMatchObject({ value: 7 });
        expect(settingOf(after, 'timeoutMs')).toMatchObject({ source: 'default' });
    });

    it.each([
        ['no changes', undefined],
        ['an unknown name', [{ name: 'instructions', value: 'x' }]],
        ['a value of another type', [{ name: 'maxSteps', value: '5' }]],
        ['a zero', [{ name: 'timeoutMs', value: 0 }]],
        ['no limit where there must be one', [{ name: 'maxSteps', value: false }]],
        ['no model string', [{ name: 'model', value: 'gpt' }]],
        ['a missing value', [{ name: 'maxSteps' }]],
        ['a name twice', [{ name: 'maxSteps', value: 1 }, { name: 'maxSteps', value: 2 }]],
        ['a model of no provider', [{ name: 'maxSteps', value: 9 }, { name: 'model', value: 'nobody/m' }]],
    ])('is a 400 for %s and writes nothing', async (_, changes) => {
        const { app, settings } = createModelTestApp();

        expect((await change(app, changes)).status).toBe(400);
        expect(await settings.find()).toEqual([]);
    });

    it('says why a model does not resolve, once the stored providers were read again', async () => {
        const { app, stored } = createModelTestApp();
        const refused = await change(app, [{ name: 'model', value: 'late/m' }]);

        expect(refused.body.message).toContain('uses provider "late", which is not configured');

        stored.add('late');
        expect((await change(app, [{ name: 'model', value: 'late/m' }])).status).toBe(200);
    });

    it('is a 409 for a setting the kind does not have, whose stored value is shown and can be reset', async () => {
        const { app, settings } = createModelTestApp();

        expect(await change(app, [{ name: 'maxSteps', value: 5 }], 'fan')).toMatchObject({ status: 409, body: { code: 'conflict' } });

        const [row] = await settings.save('fan', [{ name: 'maxSteps', value: 5 }]);

        expect(settingOf(await read(app, 'fan'), 'maxSteps')).toMatchObject({
            value: 5,
            source: 'setting',
            ignored: true,
        });
        expect((await change(app, [{
            name: 'maxSteps',
            value: null,
            revision: row!.revision,
        }], 'fan')).status).toBe(200);
        expect(settingOf(await read(app, 'fan'), 'maxSteps')).toBeUndefined();
    });

    it('resets a name this version does not know', async () => {
        const { app } = createModelTestApp();

        expect((await change(app, [{ name: 'temperature', value: null }])).status).toBe(200);
    });

    it('lets the settings of a removed agent be reset only, then it is unknown', async () => {
        const { app, settings } = createModelTestApp();
        const [row] = await settings.save('gone', [{ name: 'model', value: 'team/m' }]);

        expect(await read(app, 'gone')).toMatchObject({
            registered: false,
            data: [{
                name: 'model',
                value: 'team/m',
                ignored: true,
            }],
        });
        expect((await change(app, [{
            name: 'model',
            value: 'team/n',
            revision: row!.revision,
        }], 'gone')).status).toBe(409);
        expect(await change(app, [{
            name: 'model',
            value: null,
            revision: row!.revision,
        }], 'gone')).toEqual({
            status: 200,
            body: {
                agent: 'gone',
                registered: false,
                data: [],
            },
        });
        expect((await call(app, 'GET', path('gone'), { token: ADMIN_TOKEN })).status).toBe(404);
    });

    it('is a 409 without a setting store, while reading works', async () => {
        const { engine } = createModelTestApp();

        Object.defineProperty(engine, 'agentSettingService', { value: undefined });

        const { app } = createModelTestApp({ engine } as never);

        expect((await read(app)).data).toHaveLength(5);
        expect((await call(app, 'GET', '/models', { token: ADMIN_TOKEN })).status).toBe(200);
    });
});

describe('chamvi_agent_write', () => {
    it('is asked for the agent, a private or unknown one as private, before a 404', async () => {
        const { app } = createModelTestApp();
        const forOps = tokenFor(restricted(Permission.AGENT_WRITE, { name: 'ops' }));
        const forPublic = tokenFor(restricted(Permission.AGENT_WRITE, { private: false }));

        expect((await call(app, 'GET', path())).status).toBe(401);
        expect((await call(app, 'GET', path(), { token: READER_TOKEN })).status).toBe(403);
        expect((await call(app, 'GET', path('nobody'), { token: forOps })).status).toBe(403);
        expect((await call(app, 'GET', path('nobody'), { token: forPublic })).status).toBe(403);
        expect((await call(app, 'GET', path('vault'), { token: forPublic })).status).toBe(403);
        expect((await call(app, 'GET', path('fan'), { token: forPublic })).status).toBe(200);
        expect((await change(app, [{ name: 'maxSteps', value: 3 }], 'ops', forOps)).status).toBe(200);
        expect((await change(app, 'x', 'vault', forOps)).status).toBe(403);
    });
});

describe('GET /agents', () => {
    it('shows the model and the limits a new run gets', async () => {
        const { app } = createModelTestApp();
        const find = async (name: string) => (await (await call(app, 'GET', '/agents', { token: READER_TOKEN })).json())
            .data.find((agent: { name: string }) => agent.name === name);

        expect(await find('ops')).toMatchObject({
            model: { ref: 'team/default', source: 'default' },
            budget: { maxSteps: 5, timeoutMs: 900_000 },
            concurrencyMaxRuns: 2,
        });
        expect(await find('fan')).not.toHaveProperty('model');

        await change(app, [
            { name: 'model', value: 'team/m' },
            { name: 'maxTokens', value: 9 },
            { name: 'concurrencyMaxRuns', value: false },
        ]);

        const changed = await find('ops');

        expect(changed).toMatchObject({ model: { ref: 'team/m', source: 'setting' }, budget: { maxSteps: 5, maxTokens: 9 } });
        expect(changed).not.toHaveProperty('concurrencyMaxRuns');
    });
});
