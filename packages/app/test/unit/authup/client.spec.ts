/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { InvalidAgentDefinitionError } from '@chamvi/core';
import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';
import { AppToken, configModule } from '@chamvi/app';
import { authupModule } from '@chamvi/app/authup';
import type { AuthupModuleOptions } from '@chamvi/app/authup';
import { createAuthupRemote } from '../../../src/authup/remote.ts';
import { CATALOG, createFakeAuthup, userTokenData } from '../../utils/authup.ts';
import type { FakeAuthup } from '../../utils/authup.ts';
import { buildHarness } from '../../utils/harness.ts';
import type { Harness } from '../../utils/harness.ts';
import { createTrackingClock } from '../../utils/clock.ts';
import { createRecordingLogger } from '../../utils/logger.ts';

let harnesses: Harness[] = [];
let servers: FakeAuthup[] = [];

afterEach(async () => {
    await Promise.all(harnesses.map((h) => h.stop()));
    await Promise.all(servers.map((server) => server.close()));
    harnesses = [];
    servers = [];
});

/** Logs a user in through the authup module of `options` against a fake authup; returns that server's token requests. */
async function login(options: (url: string) => AuthupModuleOptions) {
    const authup = await createFakeAuthup({ users: { 'user-token': userTokenData() }, catalog: CATALOG });

    servers.push(authup);

    const harness = buildHarness({
        env: {},
        mode: 'job',
        modules: [
            configModule({ logger: createRecordingLogger(), clock: createTrackingClock() }),
            authupModule(options(authup.url)),
        ],
    });

    harnesses.push(harness);
    await harness.setup();

    const entry = harness.container.resolveAll(AppToken.AUTHENTICATORS).find((item) => item.name === 'authup')!;
    const principal = await entry.authenticator(new Request('http://test', { headers: { authorization: 'Bearer user-token' } }));

    expect(principal).toBeDefined();

    return authup.tokenRequests;
}

describe('createAuthupRemote', () => {
    it.each<[string, string, (remote: ReturnType<typeof createAuthupRemote>) => Promise<unknown>]>([
        ['the token', 'POST /token', (remote) => remote.catalog()],
        ['the catalog', 'GET /authorization', (remote) => remote.catalog()],
        ['the own realm', 'POST /token/introspect', (remote) => remote.realm()],
        ['a client by name', 'GET /clients', (remote) => remote.client('web', 'master')],
        ['a verification', 'POST /token/introspect', (remote) => remote.verifier().verify('a-token')],
    ])('cancels a request for %s authup does not answer in time', async (_label, stalled, call) => {
        const cancelled = Promise.withResolvers<void>();
        const server = createServer((request, response) => {
            request.resume();

            if (`${request.method} ${request.url?.split('?')[0]}` === stalled) {
                // closed without an answer: the client went away
                response.on('close', () => cancelled.resolve());

                return;
            }

            response.setHeader('content-type', 'application/json');
            response.end(JSON.stringify({
                access_token: 'own-token', 
                token_type: 'Bearer', 
                expires_in: 3_600, 
            }));
        });

        await new Promise<void>((resolve) => {
            server.listen(0, '127.0.0.1', resolve);
        });

        const { port } = server.address() as AddressInfo;
        const remote = createAuthupRemote({
            url: `http://127.0.0.1:${port}`,
            clientSecret: 'secret',
            env: {},
            // long enough to reach the server on a loaded runner: a request cancelled before that is never seen there
        }, 1_000);

        try {
            await expect(call(remote)).rejects.toThrow();
            await cancelled.promise;
        } finally {
            server.closeAllConnections();
            server.close();
        }
    });
});

describe('authupModule client credentials', () => {
    it('defaults the client to chamvi-server in the realm master', async () => {
        const requests = await login((url) => ({ env: { AUTHUP_URL: url, AUTHUP_SERVER_CLIENT_SECRET: 'secret' } }));

        expect(requests.length).toBeGreaterThan(0);

        for (const request of requests) {
            expect(request).toMatchObject({
                grant_type: 'client_credentials',
                client_id: 'chamvi-server',
                client_secret: 'secret',
                realm_name: 'master',
            });
            expect(request).not.toHaveProperty('realm_id');
        }
    });

    it('reads AUTHUP_SERVER_CLIENT_ID and AUTHUP_REALM', async () => {
        const requests = await login((url) => ({
            env: {
                AUTHUP_URL: url,
                AUTHUP_SERVER_CLIENT_ID: 'agents',
                AUTHUP_SERVER_CLIENT_SECRET: 'secret',
                AUTHUP_REALM: 'tenant',
            },
        }));

        expect(requests[0]).toMatchObject({ client_id: 'agents', realm_name: 'tenant' });
    });

    it('sends an AUTHUP_REALM that is a uuid as the realm id', async () => {
        const realm = '0b2c6a3e-5f4d-4c1b-9a8e-7d6f5e4c3b2a';
        const requests = await login((url) => ({
            env: {
                AUTHUP_URL: url,
                AUTHUP_SERVER_CLIENT_SECRET: 'secret',
                AUTHUP_REALM: realm,
            },
        }));

        expect(requests[0]).toMatchObject({ client_id: 'chamvi-server', realm_id: realm });
        expect(requests[0]).not.toHaveProperty('realm_name');
    });

    it('lets clientId and clientRealm win over the env', async () => {
        const requests = await login((url) => ({
            clientId: 'code-client',
            clientRealm: 'code-realm',
            env: {
                AUTHUP_URL: url,
                AUTHUP_SERVER_CLIENT_ID: 'agents',
                AUTHUP_SERVER_CLIENT_SECRET: 'secret',
                AUTHUP_REALM: 'tenant',
            },
        }));

        expect(requests[0]).toMatchObject({ client_id: 'code-client', realm_name: 'code-realm' });
    });

    it('sends everything given explicitly as is', async () => {
        const requests = await login((url) => ({
            url,
            clientId: 'explicit',
            clientSecret: 'explicit-secret',
            clientRealm: 'explicit-realm',
            env: {},
        }));

        expect(requests[0]).toMatchObject({
            client_id: 'explicit',
            client_secret: 'explicit-secret',
            realm_name: 'explicit-realm',
        });
    });

    it('refuses an empty clientRealm', () => {
        expect(() => authupModule({ clientRealm: '', env: { AUTHUP_URL: 'https://auth.example', AUTHUP_SERVER_CLIENT_SECRET: 's' } }))
            .toThrow(new InvalidAgentDefinitionError('authup: clientRealm must be a non-empty string.'));
    });
});
