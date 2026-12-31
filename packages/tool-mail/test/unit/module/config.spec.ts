/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { connect } from 'node:net';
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
    ConnectionValues,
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
    loadConnectionAccounts,
} from '@chamvi/app';
import type { IModule } from '@chamvi/app';
import { createModuleHarness, memoryStoreModule } from '@chamvi/app/testing';
import type { ModuleHarness, ModuleHarnessOptions } from '@chamvi/app/testing';
import { mailTools } from '@chamvi/tool-mail';
import type { MailAccountView, MailWriteAccount } from '@chamvi/tool-mail';
import {
    MAIL_ACCOUNTS_VARIABLE,
    MAIL_CONNECTION_TYPE,
    TOOL_MAIL_MODULE_NAME,
    toolMailModule,
} from '@chamvi/tool-mail/module';
import type { MailEnvAccount, ToolMailModuleOptions } from '@chamvi/tool-mail/module';
import { mailAccountsSpec } from '../../../src/module/type.ts';
import { createFakeImap } from '../../utils/imap.ts';
import type { FakeImap } from '../../utils/imap.ts';
import {
    PASSWORD,
    accountOf,
    fakeOptions,
    untagged,
} from '../../utils/mail.ts';
import { ALLOW_PRIVATE_ENV } from '../../utils/setup.ts';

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

const STORED_PASSWORD = 'stored-secret-password';

const keyring = createKeyring([{ id: 'k1', key: randomBytes(32) }]);

const harnesses: ModuleHarness[] = [];
const logLines: string[] = [];
const servers: FakeImap[] = [];

afterEach(async () => {
    logLines.length = 0;

    for (const harness of harnesses.splice(0)) {
        await harness.stop();
    }

    for (const server of servers.splice(0)) {
        await server.close();
    }
});

async function fake(): Promise<FakeImap> {
    const server = await createFakeImap(fakeOptions(false));

    servers.push(server);

    return server;
}

function configsOf(store: TestStore) {
    return createConnectionConfigStore({
        connectionService: store.connectionService,
        lockService: createTestEngine({ agents: [] }).lockService,
        keyring: () => keyring,
    });
}

function envAccount(port: number, extra: Record<string, unknown> = {}) {
    return {
        id: 'work',
        address: 'bob@y.test',
        host: '127.0.0.1',
        security: 'plain',
        port,
        ...extra,
    };
}

function envOf(account: Record<string, unknown>): Record<string, string> {
    return {
        [MAIL_ACCOUNTS_VARIABLE]: JSON.stringify([account]),
        MAIL_WORK_PASSWORD: PASSWORD,
    };
}

async function seed(store: TestStore, account: string, port: number, extra: Record<string, unknown> = {}): Promise<void> {
    await configsOf(store).create(`mail-${account}`, MAIL_CONNECTION_TYPE, {
        settings: {
            address: `${account}@y.test`,
            host: '127.0.0.1',
            port,
            security: 'plain',
            ...extra,
        },
        secrets: { set: { password: STORED_PASSWORD } },
    });
}

function accountsAgent(): Agent {
    return defineModelAgent({
        name: 'assistant',
        instructions: 'Read the mail.',
        model: mockModel([
            {
                parts: [{
                    type: 'tool-call',
                    toolName: 'mail_accounts',
                    input: {},
                    toolCallId: 'c0',
                }],
            },
            { parts: [{ type: 'text', text: 'Done.' }] },
        ]),
        tools: mailTools(),
    });
}

type HarnessInput = Omit<ModuleHarnessOptions, 'modules'> & {
    store: TestStore;
    options: ToolMailModuleOptions;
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
            toolMailModule(options),
        ],
    });

    harnesses.push(harness);

    return harness;
}

function providerOf(harness: ModuleHarness): IConnectionTypeProvider {
    const [provider] = harness.container.resolveAll(AppToken.CONNECTION_TYPES).filter(({ definition }) => definition.type === 'mail');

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

async function runAccounts(harness: ModuleHarness) {
    const engine = harness.container.resolve(AppToken.ENGINE);
    const { runId } = await engine.dispatch({
        agent: 'assistant',
        trigger: 'http',
        channel: 'http',
        payload: {},
    });

    await engine.idle();

    const run = await engine.runService.findOne(runId);
    const step = (await engine.stepService.find(runId))
        .find((entry) => entry.kind === 'tool' && entry.name === 'mail_accounts');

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

function testLogger() {
    return createLogger({
        level: 'warn',
        write: (line) => {
            logLines.push(line);
        },
    });
}

type StoredRow = { name: string; values: ConnectionValues };

function storedRow(name: string, values: ConnectionValues): StoredRow {
    return { name, values };
}

/** Loads the accounts as the module does, to assert what its clients are built from. */
async function loadAccounts(input: {
    declared: readonly MailEnvAccount[];
    env: Record<string, string>;
    rows: readonly StoredRow[];
}): Promise<{ accounts: MailWriteAccount[]; connections: readonly DeclaredConnection[] }> {
    const store = storeOf();

    for (const { name, values: { password, ...settings } } of input.rows) {
        await configsOf(store).create(name, MAIL_CONNECTION_TYPE, {
            settings,
            ...(password !== undefined && { secrets: { set: { password: String(password) } } }),
        });
    }

    const harness = await createModuleHarness({
        keyring,
        modules: [configModule({ logger: testLogger() }), storeModuleOf(store), engineModule()],
    });

    harnesses.push(harness);

    const accounts = await loadConnectionAccounts(harness.container, mailAccountsSpec({
        declared: input.declared,
        pinned: false,
        env: input.env,
    }));

    return { accounts, connections: providerOf(harness).connections() };
}

const logins = (server: FakeImap) => untagged(server.commands).filter((command) => command.startsWith('LOGIN'));

describe('toolMailModule() configuration', () => {
    it('declares the mail connection type', async () => {
        const harness = await harnessOf({ store: storeOf(), options: { env: {} } });
        const { definition } = providerOf(harness);

        expect(definition.type).toBe('mail');
        expect(definition.multiple).toBe(true);
        expect(definition.fields.map((field) => field.key)).toEqual([
            'address',
            'host',
            'port',
            'security',
            'user',
            'password',
            'smtpHost',
            'smtpPort',
            'smtpSecurity',
        ]);
        expect(definition.fields.find((field) => field.key === 'password')).toMatchObject({ kind: 'secret', required: true });
        expect(definition.fields.find((field) => field.key === 'security')).toMatchObject({ kind: 'select' });
        expect(definition.uniqueId?.({ address: 'Bob@Y.test' })).toBe('bob@y.test');
    });

    it('declares the smtp fields, each binding the secrets', async () => {
        const harness = await harnessOf({ store: storeOf(), options: { env: {} } });
        const { definition } = providerOf(harness);
        const fieldOf = (key: string) => definition.fields.find((field) => field.key === key);

        expect(fieldOf('smtpHost')).toMatchObject({ kind: 'string', bindsSecrets: true });
        expect(fieldOf('smtpPort')).toMatchObject({ kind: 'number', bindsSecrets: true });
        expect(fieldOf('smtpSecurity')).toMatchObject({
            kind: 'select',
            options: ['tls', 'starttls', 'plain'],
            bindsSecrets: true,
        });
    });

    it('a stored account with smtpHost loads with smtp settings', async () => {
        const loaded = await loadAccounts({
            declared: [],
            env: {},
            rows: [storedRow('mail-home', {
                address: 'home@y.test',
                host: '127.0.0.1',
                password: STORED_PASSWORD,
                smtpHost: 'smtp.y.test',
                smtpSecurity: 'starttls',
            })],
        });

        expect(loaded.accounts).toHaveLength(1);
        expect(loaded.accounts[0]?.smtp).toEqual({ host: 'smtp.y.test', security: 'starttls' });
    });

    it.each([
        ['a port without a host', { smtpPort: 2525 }, 'smtp.host'],
        ['a security without a host', { smtpSecurity: 'starttls' }, 'smtp.host'],
        ['a port out of range', { smtpHost: 'smtp.y.test', smtpPort: 70_000 }, 'smtp.port'],
    ])('a stored-only account with %s drops smtp with a warning and still reads', async (_, smtp, field) => {
        const loaded = await loadAccounts({
            declared: [],
            env: {},
            rows: [storedRow('mail-home', {
                address: 'home@y.test',
                host: '127.0.0.1',
                password: STORED_PASSWORD,
                ...smtp,
            })],
        });

        expect(loaded.accounts).toHaveLength(1);
        expect(loaded.accounts[0]?.id).toBe('home');
        expect(loaded.accounts[0]?.smtp).toBeUndefined();
        expect(loaded.connections[0]?.resolved.state).toBe('incomplete');
        expect(logLines.some((line) => line.includes('home') && line.includes(field) && line.includes('The SMTP settings are dropped; the account reads only.'))).toBe(true);
        expect(logLines.join('\n')).not.toContain('70000');
    });

    it('a refused stored smtp value on a declared account drops only the stored smtp settings', async () => {
        const loaded = await loadAccounts({
            declared: [{
                id: 'work',
                address: 'bob@y.test',
                host: '127.0.0.1',
                user: 'bob@y.test',
                smtp: { host: 'smtp.y.test' },
            }],
            env: { MAIL_WORK_PASSWORD: PASSWORD },
            rows: [storedRow('mail-work', {
                user: 'stored-user',
                port: 1143,
                security: 'starttls',
                smtpPort: 70_000,
                smtpSecurity: 'plain',
            })],
        });

        expect(loaded.accounts).toHaveLength(1);
        expect(loaded.accounts[0]).toMatchObject({
            user: 'stored-user',
            port: 1143,
            security: 'starttls',
            password: PASSWORD,
            smtp: { host: 'smtp.y.test' },
        });
        expect(loaded.accounts[0]?.smtp).toEqual({ host: 'smtp.y.test' });
        expect(loaded.connections[0]?.resolved.state).toBe('incomplete');
        expect(loaded.connections[0]?.resolved.values.user).toBe('stored-user');
        expect(logLines.some((line) => line.includes('work') && line.includes('smtp.port') && line.includes('The stored SMTP settings are dropped.'))).toBe(true);
        expect(logLines.join('\n')).not.toContain('70000');
    });

    it('env smtp settings win per field over the stored row', async () => {
        const loaded = await loadAccounts({
            declared: [{
                id: 'work',
                address: 'bob@y.test',
                host: '127.0.0.1',
                user: 'bob@y.test',
                smtp: { host: 'smtp.env.test' },
            }],
            env: { MAIL_WORK_PASSWORD: PASSWORD },
            rows: [storedRow('mail-work', {
                smtpHost: 'smtp.stored.test',
                smtpPort: 2525,
                smtpSecurity: 'plain',
            })],
        });

        expect(loaded.accounts[0]?.smtp).toEqual({
            host: 'smtp.env.test',
            port: 2525,
            security: 'plain',
        });
        expect(loaded.connections[0]?.resolved.sources.smtpHost).toEqual({ kind: 'env', variable: MAIL_ACCOUNTS_VARIABLE });
        expect(loaded.connections[0]?.resolved.sources.smtpPort).toEqual({ kind: 'store' });
    });

    it('a bad stored smtpPort on a declared account is dropped with a warning and the account listed incomplete', async () => {
        const store = storeOf();

        await configsOf(store).create('mail-work', MAIL_CONNECTION_TYPE, {
            settings: { smtpPort: 70_000, user: 'stored-user' },
            secrets: { set: { password: STORED_PASSWORD } },
        });

        const harness = await harnessOf({
            store,
            options: { env: { [MAIL_ACCOUNTS_VARIABLE]: JSON.stringify([envAccount(1, { smtp: { host: 'smtp.y.test' } })]) } },
        });
        const work = connectionOf(harness, 'mail-work');

        expect(work.resolved.state).toBe('incomplete');
        expect(work.resolved.values.smtpPort).toBeUndefined();
        expect(work.resolved.values.smtpHost).toBe('smtp.y.test');
        expect(work.resolved.sources.password).toEqual({ kind: 'store' });
        expect(logLines.some((line) => line.includes('work') && line.includes('smtp.port') && line.includes('The stored SMTP settings are dropped.'))).toBe(true);
        expect(logLines.join('\n')).not.toContain('70000');
    });

    it('a pinned account keeps its smtp settings and a bad one fails the factory', async () => {
        const harness = await harnessOf({
            store: storeOf(),
            options: { accounts: [{ ...accountOf(1), smtp: { host: 'smtp.y.test', port: 2525 } }] },
        });

        expect(connectionOf(harness, 'mail-work').resolved.values).toMatchObject({ smtpHost: 'smtp.y.test', smtpPort: 2525 });
        expect(() => toolMailModule({
            accounts: [{
                ...accountOf(1),
                smtp: { host: '' },
            }],
        })).toThrow('toolMailModule() accounts[0].smtp.host must be a non-empty string.');
    });

    it('loads env accounts and stored accounts together, env winning per field', async () => {
        const server = await fake();
        const store = storeOf();

        await seed(store, 'home', server.port);
        // the same account as the env one: the env wins, the store fills what the env leaves open
        await configsOf(store).create('mail-work', MAIL_CONNECTION_TYPE, {
            settings: {
                address: 'stored@y.test',
                host: 'stored.test',
                user: 'stored-user',
            },
            secrets: { set: { password: STORED_PASSWORD } },
        });

        const harness = await harnessOf({
            store,
            agents: [accountsAgent()],
            options: { env: envOf(envAccount(server.port)) },
        });
        const { run, step } = await runAccounts(harness);

        expect(run?.status).toBe('completed');
        expect(step?.error).toBeUndefined();
        expect((step?.output as MailAccountView[]).map((account) => account.account).sort()).toEqual(['home', 'work']);

        const commands = logins(server).join('\n');

        // the stored user fills the field no variable sets; the password stays the env's
        expect(commands).toContain('stored-user');
        expect(commands).toContain(PASSWORD);
        expect(commands).toContain('home@y.test');
        expect(commands).toContain(STORED_PASSWORD);

        const work = connectionOf(harness, 'mail-work');

        expect(work.resolved.values.host).toBe('127.0.0.1');
        expect(work.resolved.values.user).toBe('stored-user');
        expect(work.resolved.sources.host).toEqual({ kind: 'env', variable: MAIL_ACCOUNTS_VARIABLE });
        expect(work.resolved.sources.address).toEqual({ kind: 'env', variable: MAIL_ACCOUNTS_VARIABLE });
        expect(work.resolved.sources.user).toEqual({ kind: 'store' });
        expect(work.resolved.sources.password).toEqual({ kind: 'env', variable: 'MAIL_WORK_PASSWORD' });
    });

    it('explicit accounts pin the set: store unread, creatable() false', async () => {
        const server = await fake();
        const store = storeOf();

        await seed(store, 'home', server.port);

        const calls = spyConnections(store);
        const harness = await harnessOf({
            store,
            agents: [accountsAgent()],
            options: { env: {}, accounts: [accountOf(server.port, 'code')] },
        });
        const provider = providerOf(harness);
        const code = connectionOf(harness, 'mail-code');

        // the engine module's one read: the stored model providers
        expect(calls).toEqual(['findMany']);
        expect(provider.creatable()).toBe(false);
        expect(provider.connections().map((entry) => entry.name)).toEqual(['mail-code']);
        expect(code.editable).toBe(false);
        expect(code.deletable).toBe(false);
        expect(code.resolved.sources.password).toEqual({ kind: 'code' });
        expect(code.resolved.state).toBe('configured');

        const { step } = await runAccounts(harness);

        expect((step?.output as MailAccountView[]).map((account) => account.account)).toEqual(['code']);
    });

    it('zero accounts keep the context provided and tools return a not-configured tool error, the run does not fail', async () => {
        const harness = await harnessOf({
            store: storeOf(),
            agents: [accountsAgent()],
            options: { env: {} },
        });

        expect(harness.container.resolveAll(AppToken.LIFECYCLE_HOOKS).some((hook) => hook.name === TOOL_MAIL_MODULE_NAME)).toBe(true);

        const { run, step } = await runAccounts(harness);

        expect(run?.status).toBe('completed');
        expect(step?.error).toMatchObject({ code: 'connection_not_configured' });
        expect(harness.reported).toEqual([]);
    });

    it('a check contacts no server and writes nothing to the store', async () => {
        const server = await fake();
        const store = storeOf();

        await seed(store, 'home', server.port);

        const calls = spyConnections(store);
        const harness = await harnessOf({
            store,
            check: true,
            options: { env: envOf(envAccount(server.port)) },
        });

        expect(providerOf(harness).connections().map((entry) => [entry.name, entry.resolved.state])).toEqual([
            ['mail-work', 'configured'],
            ['mail-home', 'configured'],
        ]);
        expect(calls).toContain('findMany');
        expect(calls.filter((name) => !name.startsWith('find'))).toEqual([]);

        // a connect the setup did not await would be accepted before this one, so it cannot slip by
        const probe = connect(server.port, '127.0.0.1');

        await once(probe, 'data');
        probe.destroy();
        expect(server.opened()).toBe(1);
        expect(server.commands).toEqual([]);
    });

    it('migrate mode reads nothing', async () => {
        const server = await fake();
        const store = storeOf();

        await seed(store, 'home', server.port);

        const calls = spyConnections(store);
        const harness = await harnessOf({
            store,
            mode: 'migrate',
            env: { DATABASE_URL: 'postgres://chamvi@127.0.0.1:1/chamvi' },
            options: { env: envOf(envAccount(server.port)) },
        });

        expect(calls).toEqual([]);
        expect(harness.container.resolveAll(AppToken.CONNECTION_TYPES).filter(({ definition }) => definition.type === 'mail')).toEqual([]);
        expect(harness.container.resolveAll(AppToken.LIFECYCLE_HOOKS).filter((hook) => hook.name === TOOL_MAIL_MODULE_NAME)).toEqual([]);
    });

    it('an invalid MAIL_ACCOUNTS still throws at the factory', () => {
        expect(() => toolMailModule({ env: { [MAIL_ACCOUNTS_VARIABLE]: '{' } })).toThrow(InvalidAgentDefinitionError);
        expect(() => toolMailModule({ env: { [MAIL_ACCOUNTS_VARIABLE]: '{' } })).toThrow(new RegExp(MAIL_ACCOUNTS_VARIABLE));
    });
});
