/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { randomBytes } from 'node:crypto';
import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';
import {
    ConnectionService,
    InvalidAgentDefinitionError,
    createConnectionConfigStore,
    createKeyring,
    defineModelAgent,
    systemClock,
} from '@chamvi/core';
import { MemoryConnectionRepository, MemoryRegistry } from '@chamvi/store-memory';
import type {
    Agent,
    DeclaredConnection,
    IConnectionTypeProvider,
} from '@chamvi/core';
import { createTestEngine, mockModel } from '@chamvi/test-kit';
import {
    AppToken,
    ModuleName,
    configModule,
    createLogger,
    engineModule,
} from '@chamvi/app';
import type { IModule } from '@chamvi/app';
import { createModuleHarness, memoryStoreModule } from '@chamvi/app/testing';
import type { ModuleHarness, ModuleHarnessOptions } from '@chamvi/app/testing';
import { calendarTools } from '@chamvi/tool-calendar';
import type { CalendarListResult } from '@chamvi/tool-calendar';
import {
    CALENDAR_ACCOUNTS_VARIABLE,
    CALENDAR_CONNECTION_TYPE,
    TOOL_CALENDAR_MODULE_NAME,
    toolCalendarModule,
} from '@chamvi/tool-calendar/module';
import type { ToolCalendarModuleOptions } from '@chamvi/tool-calendar/module';
import { FAKE_CALDAV_URL, createFakeCalDav } from '../../utils/caldav.ts';
import type { FakeCalDav } from '../../utils/caldav.ts';
import { weeklyStandup } from '../../utils/ics.ts';
import { ALLOW_PRIVATE_ENV } from '../../utils/tools.ts';

/**
 * The registry the app's memory repositories share with the spec and a
 * connection service on it, to seed and read the rows the app sees.
 */
function storeOf() {
    const registry = new MemoryRegistry();
    const connectionRepository = new MemoryConnectionRepository({ registry });

    return {
        registry,
        connectionRepository,
        connectionService: new ConnectionService({ repository: connectionRepository, clock: systemClock }),
    };
}

type TestStore = ReturnType<typeof storeOf>;

/**
 * A module replacing the store module, as a third-party store would: the
 * memory store on the spec's registry with the spec's connection
 * repository (whose methods a spec replaces).
 */
function storeModuleOf(store: TestStore): IModule {
    return {
        name: ModuleName.STORE,
        dependencies: [ModuleName.CONFIG],
        async setup(container) {
            await memoryStoreModule({ registry: store.registry, connections: false }).setup(container);
            container.register(AppToken.CONNECTION_REPOSITORY, { useValue: store.connectionRepository });
        },
    };
}

const PASSWORD = 'app-specific-secret';
const STORED_PASSWORD = 'stored-secret-password';

const keyring = createKeyring([{ id: 'k1', key: randomBytes(32) }]);

const harnesses: ModuleHarness[] = [];
const logLines: string[] = [];

afterEach(async () => {
    logLines.length = 0;

    for (const harness of harnesses.splice(0)) {
        await harness.stop();
    }
});

function fake(): FakeCalDav {
    return createFakeCalDav([{
        slug: 'home',
        name: 'Home',
        objects: [weeklyStandup()],
    }]);
}

function configsOf(store: TestStore) {
    return createConnectionConfigStore({
        connectionService: store.connectionService,
        lockService: createTestEngine({ agents: [] }).lockService,
        keyring: () => keyring,
    });
}

function envOf(extra: Record<string, unknown> = {}): Record<string, string> {
    return {
        [CALENDAR_ACCOUNTS_VARIABLE]: JSON.stringify([{
            id: 'work',
            url: FAKE_CALDAV_URL,
            address: 'work@icloud.com',
            ...extra,
        }]),
        CALENDAR_WORK_PASSWORD: PASSWORD,
    };
}

async function seed(store: TestStore, account: string, settings: Record<string, unknown> = {}): Promise<void> {
    await configsOf(store).create(`calendar-${account}`, CALENDAR_CONNECTION_TYPE, {
        settings: {
            url: FAKE_CALDAV_URL,
            address: `${account}@icloud.com`,
            ...settings,
        },
        secrets: { set: { password: STORED_PASSWORD } },
    });
}

function listAgent(): Agent {
    return defineModelAgent({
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
    });
}

type HarnessInput = Omit<ModuleHarnessOptions, 'modules'> & {
    store: TestStore;
    options: ToolCalendarModuleOptions;
};

async function harnessOf(input: HarnessInput): Promise<ModuleHarness> {
    const {
        store,
        options,
        ...rest
    } = input;
    const harness = await createModuleHarness({
        keyring,
        ...rest,
        env: { ...ALLOW_PRIVATE_ENV, ...rest.env },
        modules: [
            configModule({
                logger: createLogger({
                    level: 'warn',
                    write: (line) => {
                        logLines.push(line);
                    },
                }),
            }),
            storeModuleOf(store),
            engineModule(),
            toolCalendarModule(options),
        ],
    });

    harnesses.push(harness);

    return harness;
}

function providerOf(harness: ModuleHarness): IConnectionTypeProvider {
    const [provider] = harness.container.resolveAll(AppToken.CONNECTION_TYPES).filter(({ definition }) => definition.type === 'calendar');

    if (!provider) {
        throw new Error('expected a connection type provider');
    }

    return provider;
}

function connectionOf(harness: ModuleHarness, name: string): DeclaredConnection {
    const connection = providerOf(harness).connections().find((entry) => entry.name === name);

    if (!connection) {
        throw new Error(`expected the connection ${name}`);
    }

    return connection;
}

async function runList(harness: ModuleHarness) {
    const engine = harness.container.resolve(AppToken.ENGINE);
    const { runId } = await engine.dispatch({
        agent: 'planner',
        trigger: 'http',
        channel: 'http',
        payload: {},
    });

    await engine.idle();

    const run = await engine.runService.findOne(runId);
    const step = (await engine.stepService.find(runId))
        .find((entry) => entry.kind === 'tool' && entry.name === 'calendar_list');

    return { run, step };
}

/** Every call of a connection repository method (and its entries' and secrets'), by name: `find*` reads, the rest writes. */
function spyConnections(store: TestStore): string[] {
    const calls: string[] = [];
    const { connectionRepository } = store;

    if (!connectionRepository) {
        throw new Error('expected a connection repository');
    }

    for (const repository of [connectionRepository, connectionRepository.entries, connectionRepository.secrets] as object[]) {
        for (const key of ['findMany', 'findOneById', 'findOneBy', 'findManyBy', 'save', 'upsert', 'remove', 'removeMany']) {
            const method = (repository as Record<string, (...args: unknown[]) => unknown>)[key]!;

            // an own property: the copies a transaction binds take it along
            (repository as Record<string, unknown>)[key] = function spied(this: unknown, ...args: unknown[]) {
                calls.push(key);

                return Reflect.apply(method, this, args);
            };
        }
    }

    return calls;
}

const basic = (user: string, password: string) => `Basic ${btoa(`${user}:${password}`)}`;

const authorizationsOf = (server: FakeCalDav) => new Set(server.requests.map((request) => request.authorization));

describe('toolCalendarModule() configuration', () => {
    it('declares the calendar connection type', async () => {
        const harness = await harnessOf({ store: storeOf(), options: { env: {} } });
        const { definition } = providerOf(harness);

        expect(definition.type).toBe('calendar');
        expect(definition.multiple).toBe(true);
        expect(definition.fields.map((field) => field.key)).toEqual(['url', 'address', 'user', 'password']);
        expect(definition.fields.find((field) => field.key === 'password')).toMatchObject({ kind: 'secret', required: true });
        expect(definition.uniqueId?.({ url: 'https://DAV.example.com/x', user: 'Peter' })).toBe('https://dav.example.com/x\npeter');
        expect(definition.uniqueId?.({ url: 'https://DAV.example.com/x', address: 'Me@X.test' })).toBe('https://dav.example.com/x\nme@x.test');
    });

    it('loads env accounts and stored accounts together, env winning per field', async () => {
        const server = fake();
        const store = storeOf();

        await seed(store, 'home');
        await configsOf(store).create('calendar-work', CALENDAR_CONNECTION_TYPE, {
            settings: {
                url: 'https://stored.example.com',
                address: 'stored@icloud.com',
                user: 'stored-user',
            },
            secrets: { set: { password: STORED_PASSWORD } },
        });

        const harness = await harnessOf({
            store,
            agents: [listAgent()],
            options: { env: envOf(), fetch: server.fetch },
        });
        const { run, step } = await runList(harness);

        expect(run?.status).toBe('completed');
        expect(step?.error).toBeUndefined();
        expect((step?.output as CalendarListResult).calendars.map((calendar) => calendar.account).sort()).toEqual(['home', 'work']);

        const authorizations = authorizationsOf(server);

        expect(authorizations.has(basic('stored-user', PASSWORD))).toBe(true);
        expect(authorizations.has(basic('home@icloud.com', STORED_PASSWORD))).toBe(true);

        const work = connectionOf(harness, 'calendar-work');

        expect(work.resolved.values.url).toBe(FAKE_CALDAV_URL);
        expect(work.resolved.sources.url).toEqual({ kind: 'env', variable: CALENDAR_ACCOUNTS_VARIABLE });
        expect(work.resolved.sources.address).toEqual({ kind: 'env', variable: CALENDAR_ACCOUNTS_VARIABLE });
        expect(work.resolved.sources.user).toEqual({ kind: 'store' });
        expect(work.resolved.sources.password).toEqual({ kind: 'env', variable: 'CALENDAR_WORK_PASSWORD' });
    });

    it('a stored account with neither user nor address is listed incomplete and not used', async () => {
        const store = storeOf();

        await configsOf(store).create('calendar-home', CALENDAR_CONNECTION_TYPE, {
            settings: { url: FAKE_CALDAV_URL },
            secrets: { set: { password: STORED_PASSWORD } },
        });

        const harness = await harnessOf({
            store,
            agents: [listAgent()],
            options: { env: {} },
        });

        expect(connectionOf(harness, 'calendar-home').resolved.state).toBe('incomplete');

        const { step } = await runList(harness);

        expect(step?.error).toMatchObject({ code: 'connection_not_configured' });
    });

    it('explicit accounts pin the set: store unread, creatable() false', async () => {
        const server = fake();
        const store = storeOf();

        await seed(store, 'home');

        const calls = spyConnections(store);
        const harness = await harnessOf({
            store,
            agents: [listAgent()],
            options: {
                env: {},
                fetch: server.fetch,
                accounts: [{
                    id: 'code',
                    url: FAKE_CALDAV_URL,
                    user: 'code@icloud.com',
                    password: PASSWORD,
                }],
            },
        });
        const provider = providerOf(harness);
        const code = connectionOf(harness, 'calendar-code');

        // the engine module's one read: the stored model providers
        expect(calls).toEqual(['findMany']);
        expect(provider.creatable()).toBe(false);
        expect(provider.connections().map((entry) => entry.name)).toEqual(['calendar-code']);
        expect(code.editable).toBe(false);
        expect(code.deletable).toBe(false);
        expect(code.resolved.sources.password).toEqual({ kind: 'code' });
        expect(code.resolved.state).toBe('configured');

        const { step } = await runList(harness);

        expect((step?.output as CalendarListResult).calendars.map((calendar) => calendar.account)).toEqual(['code']);
    });

    it('zero accounts keep the context provided and tools return a not-configured tool error, the run does not fail', async () => {
        const harness = await harnessOf({
            store: storeOf(),
            agents: [listAgent()],
            options: { env: {} },
        });

        expect(harness.container.resolveAll(AppToken.LIFECYCLE_HOOKS).some((hook) => hook.name === TOOL_CALENDAR_MODULE_NAME)).toBe(true);

        const { run, step } = await runList(harness);

        expect(run?.status).toBe('completed');
        expect(step?.error).toMatchObject({ code: 'connection_not_configured' });
        expect(harness.reported).toEqual([]);
    });

    it('a check contacts no server and writes nothing to the store', async () => {
        const server = fake();
        const store = storeOf();

        await seed(store, 'home');

        const calls = spyConnections(store);
        const harness = await harnessOf({
            store,
            check: true,
            options: { env: envOf(), fetch: server.fetch },
        });

        expect(providerOf(harness).connections().map((entry) => [entry.name, entry.resolved.state])).toEqual([
            ['calendar-work', 'configured'],
            ['calendar-home', 'configured'],
        ]);
        expect(calls).toContain('findMany');
        expect(calls.filter((name) => !name.startsWith('find'))).toEqual([]);
        expect(server.requests).toEqual([]);
    });

    it('migrate mode reads nothing', async () => {
        const store = storeOf();

        await seed(store, 'home');

        const calls = spyConnections(store);
        const harness = await harnessOf({
            store,
            mode: 'migrate',
            env: { DATABASE_URL: 'postgres://chamvi@127.0.0.1:1/chamvi' },
            options: { env: envOf() },
        });

        expect(calls).toEqual([]);
        expect(harness.container.resolveAll(AppToken.CONNECTION_TYPES).filter(({ definition }) => definition.type === 'calendar')).toEqual([]);
        expect(harness.container.resolveAll(AppToken.LIFECYCLE_HOOKS).filter((hook) => hook.name === TOOL_CALENDAR_MODULE_NAME)).toEqual([]);
    });

    it('a declared account with no user and no address fails in setup naming the user variable', async () => {
        const env = {
            [CALENDAR_ACCOUNTS_VARIABLE]: JSON.stringify([{ id: 'work', url: FAKE_CALDAV_URL }]),
            CALENDAR_WORK_PASSWORD: PASSWORD,
        };

        expect(() => toolCalendarModule({ env })).not.toThrow();
        await expect(harnessOf({ store: storeOf(), options: { env } })).rejects.toThrow(/CALENDAR_WORK_USER/);
    });

    it('a declared account with no user and no address takes the user from the store', async () => {
        const store = storeOf();

        await configsOf(store).create('calendar-work', CALENDAR_CONNECTION_TYPE, { settings: { user: 'stored-user' } });

        const harness = await harnessOf({
            store,
            options: {
                env: {
                    [CALENDAR_ACCOUNTS_VARIABLE]: JSON.stringify([{ id: 'work', url: FAKE_CALDAV_URL }]),
                    CALENDAR_WORK_PASSWORD: PASSWORD,
                },
            },
        });

        expect(connectionOf(harness, 'calendar-work').resolved.sources.user).toEqual({ kind: 'store' });
    });

    it('a declared account with a stored row and no user anywhere fails naming the user variable, without a dropped warning', async () => {
        const store = storeOf();

        await configsOf(store).create('calendar-work', CALENDAR_CONNECTION_TYPE, { secrets: { set: { password: STORED_PASSWORD } } });

        await expect(harnessOf({
            store,
            options: { env: { [CALENDAR_ACCOUNTS_VARIABLE]: JSON.stringify([{ id: 'work', url: FAKE_CALDAV_URL }]) } },
        })).rejects.toThrow('CALENDAR_WORK_USER is required for the connection "calendar-work" (it has no address).');
        expect(logLines.join('\n')).not.toContain('are dropped');
    });

    it('an invalid CALENDAR_ACCOUNTS still throws at the factory', () => {
        expect(() => toolCalendarModule({ env: { [CALENDAR_ACCOUNTS_VARIABLE]: '{' } })).toThrow(InvalidAgentDefinitionError);
        expect(() => toolCalendarModule({ env: { [CALENDAR_ACCOUNTS_VARIABLE]: '{' } })).toThrow(new RegExp(CALENDAR_ACCOUNTS_VARIABLE));
    });
});
