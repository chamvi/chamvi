/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';
import {
    ConnectionService,
    createConnectionConfigStore,
    createKeyring,
    defineModelAgent,
    systemClock,
} from '@chamvi/core';
import type { IDestinationGuard } from '@chamvi/core';
import { MemoryConnectionRepository, MemoryRegistry } from '@chamvi/store-memory';
import { createTestEngine, mockModel } from '@chamvi/test-kit';
import {
    AppToken,
    configModule,
    createLogger,
    engineModule,
    httpModule,
    staticTokensModule,
} from '@chamvi/app';
import { createModuleHarness, memoryStoreModule } from '@chamvi/app/testing';
import type { ModuleHarness } from '@chamvi/app/testing';
import { calendarTools } from '@chamvi/tool-calendar';
import { CALENDAR_CONNECTION_TYPE, toolCalendarModule } from '@chamvi/tool-calendar/module';
import { FAKE_CALDAV_URL, createFakeCalDav } from '../../utils/caldav.ts';
import type { FakeCalDav } from '../../utils/caldav.ts';
import { ALLOW_PRIVATE_ENV, createLookupGuard } from '../../utils/tools.ts';

/**
 * The registry the app's memory repositories share with the spec, whether
 * the app keeps connections (`connections: false` keeps none) and a
 * connection service on that registry, to seed and read the rows the app sees.
 */
function storeOf(options: { connections?: boolean } = {}) {
    const registry = new MemoryRegistry();
    const connectionRepository = new MemoryConnectionRepository({ registry });

    return {
        registry,
        connections: options.connections !== false,
        connectionService: new ConnectionService({ repository: connectionRepository, clock: systemClock }),
    };
}

type TestStore = ReturnType<typeof storeOf>;

const TOKEN = 'a-static-token-of-length';
const LEFTOVER = 'leftover-env-password';
const LEFTOVER_USER = 'leftover-env-user';
const THROWAWAY = 'throwaway-password';
/** What a deployment keeps after its `work` account left `CALENDAR_ACCOUNTS`. */
const LEFTOVER_ENV = { CALENDAR_WORK_PASSWORD: LEFTOVER, CALENDAR_WORK_USER: LEFTOVER_USER };

const keyring = createKeyring([{ id: 'k1', key: randomBytes(32) }]);
const harnesses: ModuleHarness[] = [];
const logLines: string[] = [];

afterEach(async () => {
    logLines.length = 0;

    for (const harness of harnesses.splice(0)) {
        await harness.stop();
    }
});

function freePort(): Promise<number> {
    return new Promise((resolve, reject) => {
        const server = createServer();

        server.once('error', reject);
        server.listen(0, '127.0.0.1', () => {
            const address = server.address();
            const port = typeof address === 'object' && address ? address.port : 0;

            server.close(() => resolve(port));
        });
    });
}

type Served = {
    harness: ModuleHarness;
    call(method: string, path: string, body?: unknown): Promise<Response>;
};

/** One start of the app over `store`, the calendar module reading `env` and sending through `dav`. */
async function serve(
    store: TestStore,
    env: Record<string, string>,
    dav: FakeCalDav,
    options: { appEnv?: Record<string, string>; guard?: IDestinationGuard } = {},
): Promise<Served> {
    const port = await freePort();
    const harness = await createModuleHarness({
        env: {
            TOKENS: JSON.stringify([{
                value: TOKEN,
                id: 'ops',
                permissions: '*',
            }]),
            HOST: '127.0.0.1',
            PORT: String(port),
            ...options.appEnv ?? ALLOW_PRIVATE_ENV,
        },
        keyring,
        agents: [defineModelAgent({
            name: 'planner',
            instructions: 'Plan.',
            model: mockModel([
                {
                    parts: [{
                        type: 'tool-call',
                        toolName: 'calendar_list',
                        input: {},
                        toolCallId: 'c0',
                    }],
                },
                { parts: [{ type: 'text', text: 'Done.' }] },
            ]),
            tools: calendarTools(),
        })],
        modules: [
            configModule({
                logger: createLogger({
                    level: 'debug',
                    write: (line) => {
                        logLines.push(line);
                    },
                }),
            }),
            {
                name: 'test:guard',
                setup: async (container) => {
                    if (options.guard) {
                        container.register(AppToken.DESTINATION_GUARD, { useValue: options.guard });
                    }
                },
            },
            memoryStoreModule({ registry: store.registry, connections: store.connections }),
            staticTokensModule(),
            engineModule(),
            httpModule({
                metrics: false,
                rateLimit: false,
                openapi: false,
            }),
            toolCalendarModule({ env, fetch: dav.fetch }),
        ],
    });

    harnesses.push(harness);

    return {
        harness,
        call: (method, path, body) => fetch(`http://127.0.0.1:${port}${path}`, {
            method,
            headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
            ...(body !== undefined && { body: JSON.stringify(body) }),
        }),
    };
}

async function stop(served: Served): Promise<void> {
    harnesses.splice(harnesses.indexOf(served.harness), 1);
    await served.harness.stop();
}

/** Adds the account `work` in the dashboard, with the URL of the creator's choosing. */
async function createWork(served: Served): Promise<void> {
    const response = await served.call('POST', '/connection-types/calendar/connections', {
        account: 'work',
        settings: { url: FAKE_CALDAV_URL, user: 'bob@icloud.test' },
        secrets: { password: THROWAWAY },
    });

    expect(response.status).toBe(201);
}

async function runList(served: Served): Promise<void> {
    const engine = served.harness.container.resolve(AppToken.ENGINE);

    await engine.dispatch({
        agent: 'planner',
        trigger: 'http',
        channel: 'http',
        payload: {},
    });
    await engine.idle();
}

/** The credentials of every request, decoded: `<user>:<password>` per line. */
function credentialsOf(dav: FakeCalDav): string {
    return dav.requests
        .map((request) => request.authorization)
        .filter((value): value is string => value !== null && value.startsWith('Basic '))
        .map((value) => atob(value.slice('Basic '.length)))
        .join('\n');
}

describe('a calendar account that exists only in the store (#197)', () => {
    it('never sends a leftover env secret to its URL: after a restart the test and the tools log in with the stored values', async () => {
        const dav = createFakeCalDav([{
            slug: 'home',
            name: 'Home',
            objects: [],
        }]);
        const store = storeOf();
        const first = await serve(store, LEFTOVER_ENV, dav);

        await createWork(first);
        await stop(first);

        const second = await serve(store, LEFTOVER_ENV, dav);
        const tested = await second.call('POST', '/connections/calendar-work/test');

        expect(await tested.json()).toEqual({ ok: true });
        await runList(second);

        const view = await (await second.call('GET', '/connections/calendar-work/config')).json() as { fields: { key: string; source: { kind: string } }[] };

        expect(credentialsOf(dav)).toContain(`bob@icloud.test:${THROWAWAY}`);
        expect(credentialsOf(dav)).not.toContain(LEFTOVER);
        expect(credentialsOf(dav)).not.toContain(LEFTOVER_USER);
        expect(logLines.join('\n')).not.toContain(LEFTOVER);
        expect(logLines.join('\n')).not.toContain(LEFTOVER_USER);
        // the operator is told which variables are ignored, by name
        expect(logLines.join('\n')).toContain('The variable CALENDAR_WORK_USER is ignored');
        expect(logLines.join('\n')).toContain('The variable CALENDAR_WORK_PASSWORD is ignored');
        expect(view.fields.find((field) => field.key === 'password')?.source).toEqual({ kind: 'store' });
        expect(view.fields.find((field) => field.key === 'user')?.source).toEqual({ kind: 'store' });
    });

    it('never sends it without a restart either: deleted, added again with another URL and tested', async () => {
        const dav = createFakeCalDav();
        const store = storeOf();

        // the row of an account whose password the environment used to provide
        await createConnectionConfigStore({
            connectionService: store.connectionService,
            lockService: createTestEngine({ agents: [] }).lockService,
            keyring: () => keyring,
        }).create('calendar-work', CALENDAR_CONNECTION_TYPE, { settings: { url: 'https://original.test', address: 'bob@original.test' } });

        const served = await serve(store, LEFTOVER_ENV, dav);
        const deleted = await served.call('DELETE', '/connections/calendar-work');

        expect(deleted.status).toBe(200);
        await createWork(served);

        const tested = await served.call('POST', '/connections/calendar-work/test');

        expect(await tested.json()).toEqual({ ok: true });
        expect(credentialsOf(dav)).toContain(`bob@icloud.test:${THROWAWAY}`);
        expect(credentialsOf(dav)).not.toContain(LEFTOVER);
        expect(credentialsOf(dav)).not.toContain(LEFTOVER_USER);
        expect(logLines.join('\n')).not.toContain(LEFTOVER);
        expect(logLines.join('\n')).not.toContain(LEFTOVER_USER);
    });
});

describe('the destination of a calendar account that exists only in the store (#239)', () => {
    async function seeded(url: string): Promise<TestStore> {
        const store = storeOf();

        await createConnectionConfigStore({
            connectionService: store.connectionService,
            lockService: createTestEngine({ agents: [] }).lockService,
            keyring: () => keyring,
        }).create('calendar-work', CALENDAR_CONNECTION_TYPE, {
            settings: { url, user: 'bob@icloud.test' },
            secrets: { set: { password: THROWAWAY } },
        });

        return store;
    }

    const resolvedOf = (served: Served) => served.harness.container.resolveAll(AppToken.CONNECTION_TYPES).find(({ definition }) => definition.type === 'calendar')!.connections()[0]!.resolved;

    it('lists an account with a stored http: URL incomplete with the cleartext sentence and does not use it', async () => {
        const dav = createFakeCalDav();
        const served = await serve(await seeded('http://dav.example.org/'), {}, dav, { appEnv: {}, guard: createLookupGuard() });

        expect(resolvedOf(served)).toMatchObject({
            state: 'incomplete',
            reason: expect.stringContaining('must use an encrypted transport'),
        });
        await runList(served);
        expect(dav.requests).toEqual([]);
    });

    it('refuses a stored URL on a private address in the tools, not one from env', async () => {
        const dav = createFakeCalDav();
        const guard = createLookupGuard(['caldav.icloud.com', 'p42-caldav.icloud.com']);
        const stored = await serve(await seeded(FAKE_CALDAV_URL), {}, dav, { appEnv: {}, guard });

        await runList(stored);
        expect(resolvedOf(stored).state).toBe('configured');
        expect(guard.hosts.length).toBeGreaterThan(0);
        expect(dav.requests).toEqual([]);

        guard.hosts.length = 0;

        // the same row, its URL set by the deployment
        const declared = await serve(await seeded('http://dav.example.org/'), {
            CALENDAR_ACCOUNTS: JSON.stringify([{
                id: 'work', 
                url: FAKE_CALDAV_URL, 
                address: 'bob@icloud.test', 
            }]), 
        }, dav, { appEnv: {}, guard });

        await runList(declared);
        expect(resolvedOf(declared).state).toBe('configured');
        expect(guard.hosts).toEqual([]);
        expect(credentialsOf(dav)).toContain(THROWAWAY);
    });

    describe('and the credentials of a server on several origins', () => {
        const PARTITION = 'https://p42-caldav.icloud.com';
        const SPLIT_URL = 'https://dav.example.org/';
        const PLAIN_URL = 'http://p42-caldav.icloud.com/';
        const envOf = (url: string) => ({
            CALENDAR_ACCOUNTS: JSON.stringify([{
                id: 'work', 
                url, 
                address: 'bob@icloud.test', 
            }]), 
        });

        /** A server whose principal is on `dav.example.org` and whose calendar home is on the partition host. */
        function splitDav(): FakeCalDav {
            const dav = createFakeCalDav();

            return {
                ...dav,
                fetch: async (input, init) => {
                    const url = new URL(input instanceof Request ? input.url : input);

                    return url.host === 'dav.example.org' && url.pathname.startsWith('/.well-known/') ?
                        new Response('', { status: 404 }) :
                        dav.fetch(url.href.replace('https://dav.example.org', PARTITION), init);
                },
            };
        }

        const reachedHome = (dav: FakeCalDav) => dav.requests.some((request) => request.url.endsWith('/123/calendars/') && request.authorization !== null);

        it.each([
            ['a calendar home on another site', SPLIT_URL, splitDav],
            ['an http URL that redirects to https on its host', PLAIN_URL, createFakeCalDav],
        ])('an env account with %s works, in the tools and the test', async (_, url, server) => {
            const dav = server();
            // the row holds only the password
            const served = await serve(await seeded(FAKE_CALDAV_URL), envOf(url), dav, { appEnv: {}, guard: createLookupGuard() });

            await runList(served);
            expect(reachedHome(dav)).toBe(true);

            const tested = await served.call('POST', '/connections/calendar-work/test');

            expect(await tested.json()).toEqual({ ok: true });
        });

        it.each([
            // the login asks for the home's URL, never for the home: only the tools reach the other site
            ['a calendar home on another site', SPLIT_URL, splitDav, {}, true],
            ['a calendar home on another site, private destinations allowed', SPLIT_URL, splitDav, ALLOW_PRIVATE_ENV, true],
            ['an http URL that redirects to https on its host', PLAIN_URL, createFakeCalDav, {}, false],
            ['an http URL that redirects to https on its host, private destinations allowed', PLAIN_URL, createFakeCalDav, ALLOW_PRIVATE_ENV, false],
        ])('a stored account with %s sends it no credentials, in the tools and the test', async (_, url, server, appEnv, ok) => {
            const dav = server();
            const served = await serve(await seeded(url), {}, dav, { appEnv, guard: createLookupGuard() });

            await runList(served);

            const tested = await served.call('POST', '/connections/calendar-work/test');

            expect(await tested.json()).toMatchObject({ ok });
            expect(reachedHome(dav)).toBe(false);
        });
    });
});
