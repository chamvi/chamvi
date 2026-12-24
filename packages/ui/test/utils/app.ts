/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { fileURLToPath } from 'node:url';
import type { Agent, IEngine } from '@chamvi/core';
import { createHttpApp, httpChannel, staticTokens } from '@chamvi/http';
import type { HttpAppOptions } from '@chamvi/http';
import { ControllableClock, createTestEngine } from '@chamvi/test-kit';
import type { App } from 'routup';

export const FIXTURE_BUILD = fileURLToPath(new URL('../fixtures/build/', import.meta.url));

export const ADMIN_TOKEN = 'admin-token-0123456789';

/** An app with the given agents (none by default), the dashboard routes given. */
export function createUiTestApp(options: Partial<Omit<HttpAppOptions, 'engine' | 'auth'>> = {}, agents: Agent[] = []): {
    app: App;
    engine: IEngine;
    errors: unknown[];
    clock: ControllableClock;
} {
    const clock = new ControllableClock(new Date(1_000_000));
    const engine = createTestEngine({
        agents,
        channels: [httpChannel()],
        clock,
        onError: () => {},
    });
    const errors: unknown[] = [];
    const app = createHttpApp({
        engine,
        auth: [staticTokens({
            tokens: [{
                value: ADMIN_TOKEN,
                id: 'admin',
                permissions: '*',
            }],
        })],
        metrics: false,
        // http's built document, absent from a source checkout before the build: off, so `errors` holds only the dashboard's
        openapi: false,
        onError: (error) => {
            errors.push(error);
        },
        ...options,
    });

    return {
        app,
        engine,
        errors,
        clock,
    };
}

/** A GET with a socket address (the rate limiter keys by it). */
export function get(app: App, path: string): Promise<Response> {
    const request = new Request(`http://test${path}`);

    (request as Request & { ip?: string }).ip = '10.0.0.1';

    return app.fetch(request);
}
