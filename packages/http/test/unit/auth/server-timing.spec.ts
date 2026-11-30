/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { describe, expect, it } from 'vitest';
import type { HttpRoute } from '@chamvi/http';
import { ADMIN_TOKEN, call, createTestApp } from '../../utils/app.ts';

const AUTH_METRIC = /\bauth;dur=/g;

// authenticates twice in one request: the chain runs (and is timed) once
const twice: HttpRoute = {
    method: 'GET',
    path: '/twice',
    handler: async (request) => {
        await request.authorize();

        const principal = await request.authorize();

        return { status: 200, body: { id: principal.id } };
    },
};

describe('serverTiming', () => {
    it('adds an auth metric to an authenticated response', async () => {
        const { app } = createTestApp({ serverTiming: true });
        const response = await call(app, 'GET', '/me', { token: ADMIN_TOKEN });

        expect(response.status).toBe(200);
        expect(response.headers.get('server-timing')).toMatch(/\bauth;dur=/);
    });

    it('adds an auth metric to a 401', async () => {
        const { app } = createTestApp({ serverTiming: true });
        const response = await call(app, 'GET', '/me');

        expect(response.status).toBe(401);
        expect(response.headers.get('server-timing')).toMatch(/\bauth;dur=/);
    });

    it('times the chain once for a route authenticating twice', async () => {
        const { app } = createTestApp({ serverTiming: true, routes: [twice] });
        const response = await call(app, 'GET', '/twice', { token: ADMIN_TOKEN });

        expect(response.status).toBe(200);
        expect(response.headers.get('server-timing')?.match(AUTH_METRIC)).toHaveLength(1);
    });

    it('sends no server-timing header without the option', async () => {
        const { app } = createTestApp();
        const ok = await call(app, 'GET', '/me', { token: ADMIN_TOKEN });
        const refused = await call(app, 'GET', '/me');

        expect(ok.headers.get('server-timing')).toBeNull();
        expect(refused.headers.get('server-timing')).toBeNull();
    });
});
