/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { describe, expect, it } from 'vitest';
import { Permission } from '@chamvi/access';
import { InvalidAgentDefinitionError } from '@chamvi/core';
import type { App } from 'routup';
import {
    ADMIN_TOKEN,
    call,
    restricted,
    tokenFor,
} from '../../utils/app.ts';
import { createModelTestApp } from '../../utils/models.ts';

async function request(app: App, method: string, path: string, body?: unknown, token = ADMIN_TOKEN) {
    const response = await call(app, method, path, { token, ...(body !== undefined && { body }) });

    return { status: response.status, body: await response.json() };
}

describe('GET /models', () => {
    it('lists the providers, the default and the agents with a stored model or left behind', async () => {
        const { app, settings } = createModelTestApp();

        await settings.save('ops', [{ name: 'model', value: 'team/m' }], 'token:x');
        await settings.save('fan', [{ name: 'timeoutMs', value: 5 }]);
        await settings.save('gone', [{ name: 'maxSteps', value: 5 }]);

        expect(await request(app, 'GET', '/models')).toEqual({
            status: 200,
            body: {
                providers: [{
                    name: 'team',
                    type: 'openai-compatible',
                    source: 'env',
                }],
                default: { model: 'team/default', source: 'env' },
                agents: [
                    { agent: 'gone', registered: false },
                    {
                        agent: 'ops',
                        registered: true,
                        model: 'team/m',
                        revision: expect.any(String),
                        updatedAt: expect.any(String),
                        updatedBy: 'token:x',
                    },
                ],
            },
        });
    });

    it('has nothing to show without the option', async () => {
        const { app } = createModelTestApp({ models: undefined });

        expect((await request(app, 'GET', '/models')).body).toEqual({
            providers: [],
            default: {},
            agents: [],
        });
    });

    it('needs the grant for every agent, on each route', async () => {
        const { app } = createModelTestApp();

        for (const token of [
            tokenFor(Permission.AGENT_READ),
            tokenFor(restricted(Permission.AGENT_WRITE, { name: 'ops' })),
            tokenFor(restricted(Permission.AGENT_WRITE, { private: false })),
        ]) {
            expect((await request(app, 'GET', '/models', undefined, token)).status).toBe(403);
            expect((await request(app, 'PUT', '/models/default', { model: 1 }, token)).status).toBe(403);
            expect((await request(app, 'DELETE', '/models/default', undefined, token)).status).toBe(403);
        }

        expect((await call(app, 'GET', '/models')).status).toBe(401);
        expect((await request(app, 'GET', '/models', undefined, tokenFor(Permission.AGENT_WRITE))).status).toBe(200);
    });

    it('refuses an option without providers()', () => {
        expect(() => createModelTestApp({ models: {} as never })).toThrow(InvalidAgentDefinitionError);
    });
});

describe('/models/default', () => {
    it('stores one over the configured, which applies again once it is deleted', async () => {
        const { app } = createModelTestApp();
        const stored = await request(app, 'PUT', '/models/default', { model: 'team/a/b' });

        expect(stored).toEqual({
            status: 200,
            body: {
                model: 'team/a/b',
                source: 'store',
                overridden: 'team/default',
                revision: expect.any(String),
                updatedAt: expect.any(String),
                updatedBy: 'token:admin',
            },
        });
        expect((await request(app, 'GET', '/agents/ops/settings')).body.data[0]).toEqual({
            name: 'model',
            value: 'team/a/b',
            source: 'default-setting',
            overridden: 'team/default',
        });

        const { revision } = stored.body;

        for (const [method, path, body] of [
            ['PUT', '/models/default', { model: 'team/c' }],
            ['PUT', '/models/default', { model: 'team/c', revision: 'other' }],
            ['DELETE', '/models/default', undefined],
            ['DELETE', '/models/default?revision=other', undefined],
        ] as const) {
            expect(await request(app, method, path, body)).toMatchObject({ status: 409, body: { code: 'agent_setting_changed' } });
        }

        expect(await request(app, 'DELETE', `/models/default?revision=${revision}`)).toEqual({
            status: 200,
            body: { model: 'team/default', source: 'env' },
        });
        expect((await request(app, 'DELETE', '/models/default')).status).toBe(200);
    });

    it('is a 400 for no model string and for one that does not resolve', async () => {
        const { app, settings } = createModelTestApp();

        expect((await request(app, 'PUT', '/models/default', { model: 'gpt' })).status).toBe(400);
        expect((await request(app, 'PUT', '/models/default', { model: 'nobody/m' })).body.message).toContain('not configured');
        expect(await settings.find()).toEqual([]);
    });
});
