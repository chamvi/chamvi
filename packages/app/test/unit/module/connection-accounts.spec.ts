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
    InvalidAgentDefinitionError,
    createConnectionConfigStore,
    createKeyring,
    storedConnectionAccount,
} from '@chamvi/core';
import type {
    ConnectionConfigUpdate,
    ConnectionField,
    ConnectionTypeDefinition,
    ConnectionValue,
    ConnectionValues,
    DeclaredConnection,
    IConnectionConfigStore,
    IConnectionTypeProvider,
} from '@chamvi/core';
import {
    AppToken,
    ModuleName,
    configModule,
    createLogger,
    credentialField,
    engineModule,
    loadConnectionAccounts,
} from '@chamvi/app';
import type { ConnectionAccountInput, ConnectionAccountOptionalFields, ConnectionAccountsSpec } from '@chamvi/app';
import { createModuleHarness } from '@chamvi/app/testing';
import type { ModuleHarness, ModuleHarnessOptions } from '@chamvi/app/testing';
import { createTestStore, storeModuleOf } from '../../utils/store.ts';
import type { TestStore } from '../../utils/store.ts';

const PASSWORD = 'env-secret-password';
const STORED_PASSWORD = 'stored-secret-password';
const ACCOUNTS_VARIABLE = 'FAKE_ACCOUNTS';
const HOST = { kind: 'env', variable: ACCOUNTS_VARIABLE };

const keyring = createKeyring([{ id: 'k1', key: randomBytes(32) }]);
/** Holds no key the rows are sealed under. */
const otherKeyring = createKeyring([{ id: 'k1', key: randomBytes(32) }]);

const harnesses: ModuleHarness[] = [];
const logLines: string[] = [];

afterEach(async () => {
    logLines.length = 0;

    for (const harness of harnesses.splice(0)) {
        await harness.stop();
    }
});

type FakeEntry = {
    id: string;
    host?: string;
    password?: string
};

type FakeAccount = {
    id: string;
    host: string;
    password: string;
    region?: string;
    sendHost?: string;
    replyHost?: string;
};

function variableOf(connection: string): string | undefined {
    const id = storedConnectionAccount('fake', connection);

    return id === undefined ? undefined : `FAKE_${id.toUpperCase().replaceAll('-', '_')}_PASSWORD`;
}

const REPLY_FIELD: ConnectionField = {
    key: 'replyHost',
    label: 'Reply host',
    kind: 'string',
};

function definitionOf(extra: readonly ConnectionField[] = []): ConnectionTypeDefinition {
    return {
        type: 'fake',
        label: 'Fake',
        multiple: true,
        fields: [
            {
                key: 'host',
                label: 'Host',
                kind: 'string',
                required: true,
                bindsSecrets: true,
            },
            {
                key: 'password',
                label: 'Password',
                kind: 'secret',
                required: true,
                env: variableOf,
            },
            // a setting of no optional group
            {
                key: 'region',
                label: 'Region',
                kind: 'string',
            },
            {
                key: 'sendHost',
                label: 'Send host',
                kind: 'string',
            },
            ...extra,
        ],
    };
}

const SEND: ConnectionAccountOptionalFields = {
    keys: ['sendHost'],
    label: 'send settings',
    consequence: 'the account receives only',
};

const REPLY: ConnectionAccountOptionalFields = {
    keys: ['replyHost'],
    label: 'reply settings',
    consequence: 'the account never replies',
};

/** Refuses `bad` naming the field; `boom` is an error that is no refusal. The host is checked last. */
function accountOf({ id, values }: { id: string; values: ConnectionValues }): FakeAccount {
    for (const key of ['sendHost', 'replyHost', 'region', 'host']) {
        if (values[key] === 'boom') {
            // the name is settable, so it may quote a value too
            throw Object.assign(new TypeError(`broken ${key}`), { name: `broken ${key}` });
        }

        if (values[key] === 'bad') {
            throw new InvalidAgentDefinitionError(`Fake account "${id}".${key} must be a reachable host.`);
        }
    }

    return { id, ...values } as FakeAccount;
}

type LoadInput = Omit<ModuleHarnessOptions, 'modules' | 'env'> & {
    store?: Omit<TestStore, 'connectionRepository'> & { connectionRepository: TestStore['connectionRepository'] | null };
    env?: Record<string, string>;
    declared?: readonly FakeEntry[];
    pinned?: boolean;
    definition?: ConnectionTypeDefinition;
    optional?: readonly ConnectionAccountOptionalFields[];
    apply?: (accounts: FakeAccount[]) => Promise<void>;
    /** Read per account: refuses it whatever its values. */
    refuse?: () => boolean;
    /** Read per account: its preset throws, which resolving meets each time. */
    breakPreset?: () => boolean;
};

type Loaded = {
    accounts: FakeAccount[];
    /** Every input `account()` was called with, refused ones too. */
    inputs: ConnectionAccountInput<FakeEntry>[];
    provider: IConnectionTypeProvider;
    names(): string[];
    connection(name: string): DeclaredConnection;
};

/** One start (or check) of an app with a module that loads the fake accounts. */
async function loadFake(input: LoadInput): Promise<Loaded> {
    const {
        store = createTestStore(),
        env = {},
        declared = [],
        pinned = false,
        definition = definitionOf(),
        optional = [SEND],
        apply,
        refuse,
        breakPreset,
        ...rest
    } = input;
    const inputs: ConnectionAccountInput<FakeEntry>[] = [];
    const spec: ConnectionAccountsSpec<FakeEntry, FakeAccount> = {
        definition,
        variable: ACCOUNTS_VARIABLE,
        declared,
        pinned,
        env,
        idOf: (entry) => entry.id,
        preset: (entry) => {
            if (breakPreset?.() && entry.id === 'work') {
                throw new TypeError('broken preset');
            }

            return { host: entry.host, password: pinned ? entry.password : undefined };
        },
        account: (entry) => {
            inputs.push(entry);

            if (refuse?.()) {
                throw new InvalidAgentDefinitionError(`Fake account "${entry.id}" is refused.`);
            }

            return accountOf(entry);
        },
        optional,
        ...(apply && { apply }),
    };
    let accounts: FakeAccount[] = [];
    const harness = await createModuleHarness({
        keyring,
        ...rest,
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
            {
                name: 'test:fake',
                dependencies: [ModuleName.CONFIG, ModuleName.STORE],
                setup: async (container) => {
                    accounts = await loadConnectionAccounts(container, spec);
                },
            },
        ],
    });

    harnesses.push(harness);

    const providers = harness.container.resolveAll(AppToken.CONNECTION_TYPES).filter(({ definition }) => definition.type === 'fake');

    expect(providers).toHaveLength(1);

    const provider = providers[0]!;

    return {
        accounts,
        inputs,
        provider,
        names: () => provider.connections().map((entry) => entry.name),
        connection: (name) => {
            const connection = provider.connections().find((entry) => entry.name === name);

            if (!connection) {
                throw new Error(`expected the connection ${name}`);
            }

            return connection;
        },
    };
}

function configsOf(store: TestStore): IConnectionConfigStore {
    return createConnectionConfigStore({
        connectionService: store.connectionService,
        lockService: store.lockService,
        keyring: () => keyring,
    });
}

async function seedRow(store: TestStore, name: string, update: ConnectionConfigUpdate): Promise<void> {
    await configsOf(store).create(name, 'fake', update);
}

/** A row with a host and a password, `settings` on top. */
function seedAccount(store: TestStore, id: string, settings: Record<string, ConnectionValue> = {}): Promise<void> {
    return seedRow(store, `fake-${id}`, {
        settings: { host: `${id}.stored.test`, ...settings },
        secrets: { set: { password: STORED_PASSWORD } },
    });
}

/** What TypeORM throws for a table a migration has not created yet. */
function behindSchemaError(): Error {
    return Object.assign(new Error('relation "connection" does not exist'), { driverError: { code: '42P01' } });
}

function failReads(store: TestStore, error: () => Error): void {
    store.connectionRepository.findMany = async () => {
        throw error();
    };
}

/** Every call of a connection repository method (and its entries' and secrets'), by name: `find*` reads, the rest writes. */
function spyConnections({ connectionRepository }: TestStore): string[] {
    const calls: string[] = [];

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

async function rejectionOf(promise: Promise<unknown>): Promise<Error> {
    try {
        await promise;
    } catch (error) {
        return error as Error;
    }

    throw new Error('expected a rejection');
}

const messagesOf = () => logLines.map((line) => (JSON.parse(line) as { msg: string }).msg);

const idsOf = (accounts: readonly FakeAccount[]) => accounts.map((account) => account.id);

const WORK: FakeEntry = { id: 'work', host: 'work.env.test' };
const WORK_ENV = { FAKE_WORK_PASSWORD: PASSWORD };

describe('credentialField()', () => {
    it('is a string field read from the variable of the account a connection name holds', () => {
        const field = credentialField({
            type: 'fake',
            key: 'user',
            label: 'User',
            description: 'Default the address.',
            variable: (account) => `FAKE_${account.toUpperCase()}_USER`,
        });

        expect(field).toEqual({
            key: 'user',
            label: 'User',
            kind: 'string',
            description: 'Default the address.',
            env: expect.any(Function),
        });
        expect(field.env!('fake-home')).toBe('FAKE_HOME_USER');
        expect(field.env!('other-home')).toBeUndefined();
    });

    it('keeps the kind and the required flag', () => {
        expect(credentialField({
            type: 'fake',
            key: 'password',
            label: 'Password',
            kind: 'secret',
            required: true,
            variable: () => 'X',
        })).toMatchObject({ kind: 'secret', required: true });
    });
});

describe('loadConnectionAccounts()', () => {
    it('registers the type: definition, creatable() true with a connection store', async () => {
        const definition = definitionOf();
        const { accounts, provider } = await loadFake({ definition });

        expect(provider.definition).toBe(definition);
        expect(provider.creatable()).toBe(true);
        expect(provider.connections()).toEqual([]);
        expect(accounts).toEqual([]);
        expect(logLines).toEqual([]);
    });

    it('loads declared and stored accounts together, env winning per field', async () => {
        const store = createTestStore();

        await seedAccount(store, 'home');
        // the same accounts as the declared ones: the env wins, the store fills what the env leaves open
        await seedAccount(store, 'work', { region: 'stored-region' });
        await seedAccount(store, 'side');

        const loaded = await loadFake({
            store,
            declared: [WORK, { id: 'side', host: 'side.env.test' }],
            env: WORK_ENV,
        });

        expect(loaded.accounts).toEqual([
            {
                id: 'work',
                host: 'work.env.test',
                password: PASSWORD,
                region: 'stored-region',
            },
            {
                id: 'side',
                host: 'side.env.test',
                password: STORED_PASSWORD,
            },
            {
                id: 'home',
                host: 'home.stored.test',
                password: STORED_PASSWORD,
            },
        ]);
        expect(loaded.names()).toEqual(['fake-work', 'fake-side', 'fake-home']);
        expect(loaded.connection('fake-work').resolved.sources).toEqual({
            host: HOST,
            password: { kind: 'env', variable: 'FAKE_WORK_PASSWORD' },
            region: { kind: 'store' },
            sendHost: { kind: 'unset' },
        });
        expect(loaded.connection('fake-side').resolved.sources).toMatchObject({ host: HOST, password: { kind: 'store' } });
        expect(logLines).toEqual([]);
    });

    it('a declared account is listed locked and not deletable', async () => {
        const loaded = await loadFake({ declared: [WORK], env: WORK_ENV });
        const work = loaded.connection('fake-work');

        expect(work).toMatchObject({
            account: 'work',
            editable: true,
            deletable: false,
        });
        expect(work).not.toHaveProperty('loadedRevision');
        expect(work).not.toHaveProperty('loadedGeneration');
        expect(work.resolved.state).toBe('configured');
        expect(work.resolved.sources).toMatchObject({ host: HOST, password: { kind: 'env', variable: 'FAKE_WORK_PASSWORD' } });
        expect(loaded.provider.creatable()).toBe(true);
    });

    it('a stored account is listed under its account id, named fake-<id>', async () => {
        const store = createTestStore();

        await seedAccount(store, 'home');

        const row = await store.connectionService.findOneOrFail('fake-home');
        const home = (await loadFake({ store })).connection('fake-home');

        expect(home).toMatchObject({
            account: 'home',
            editable: true,
            deletable: true,
            loadedRevision: 1,
            loadedGeneration: row.id,
        });
        expect(home.resolved.state).toBe('configured');
        expect(home.resolved.sources.password).toEqual({ kind: 'store' });
    });

    it.each([
        ['FAKE_HOME_PASSWORD', PASSWORD],
        // never read: a file that does not exist stays untouched
        ['FAKE_HOME_PASSWORD_FILE', '/no/such/file'],
    ])('a stored account ignores the variables named after it, with a warning (%s)', async (variable, value) => {
        const store = createTestStore();

        await seedAccount(store, 'home');

        const loaded = await loadFake({ store, env: { [variable]: value } });

        expect(messagesOf()).toEqual([
            `The variable ${variable} is ignored: the fake account "home" is not listed in FAKE_ACCOUNTS and takes its values from the store.`,
        ]);
        expect(loaded.accounts).toEqual([{
            id: 'home',
            host: 'home.stored.test',
            password: STORED_PASSWORD,
        }]);
        expect(loaded.connection('fake-home').resolved.sources.password).toEqual({ kind: 'store' });
        expect(logLines.join('\n')).not.toContain(value);
    });

    it('a stored account missing a required field is listed incomplete and not used', async () => {
        const store = createTestStore();

        await seedRow(store, 'fake-home', { secrets: { set: { password: STORED_PASSWORD } } });

        const loaded = await loadFake({ store });

        expect(loaded.accounts).toEqual([]);
        expect(loaded.connection('fake-home')).toMatchObject({ deletable: true, resolved: { state: 'incomplete', missing: ['host'] } });
        expect(messagesOf()).toEqual(['Fake account "home" is incomplete and is not used.']);
    });

    it('a stored account with a value the type refuses is listed incomplete and not used', async () => {
        const store = createTestStore();

        await seedAccount(store, 'home', { region: 'bad' });

        const loaded = await loadFake({ store });
        const refusal = 'Fake account "home".region must be a reachable host.';

        expect(loaded.accounts).toEqual([]);
        expect(loaded.connection('fake-home')).toMatchObject({ deletable: true, resolved: { state: 'incomplete', reason: refusal } });
        expect(messagesOf()).toEqual([`${refusal} The account is not used.`]);
    });

    it('a stored account without its password stays incomplete whatever its variables hold', async () => {
        const store = createTestStore();

        await seedRow(store, 'fake-home', { settings: { host: 'home.stored.test' } });

        const loaded = await loadFake({ store, env: { FAKE_HOME_PASSWORD: PASSWORD } });

        expect(loaded.accounts).toEqual([]);
        expect(loaded.connection('fake-home').resolved).toMatchObject({ state: 'incomplete', missing: ['password'] });
    });

    it('ignores a row of the type that is no account name', async () => {
        const store = createTestStore();

        await seedRow(store, 'fake', { settings: { host: 'x.test' } });

        const loaded = await loadFake({ store });

        expect(loaded.accounts).toEqual([]);
        expect(loaded.provider.connections()).toEqual([]);
        expect(logLines).toEqual([]);
    });

    it('an account whose stored name would exceed 64 characters is used but not listed', async () => {
        const listed = 'a'.repeat(64 - 'fake-'.length);
        const unlisted = `${listed}a`;
        const loaded = await loadFake({
            declared: [{ id: listed, host: 'a.test' }, { id: unlisted, host: 'b.test' }],
            env: {
                [`FAKE_${listed.toUpperCase()}_PASSWORD`]: PASSWORD,
                [`FAKE_${unlisted.toUpperCase()}_PASSWORD`]: PASSWORD,
            },
        });

        expect(idsOf(loaded.accounts)).toEqual([listed, unlisted]);
        expect(loaded.names()).toEqual([`fake-${listed}`]);
    });

    it('pinned accounts: store unread, creatable() false, sources code, not editable', async () => {
        const store = createTestStore();

        await seedAccount(store, 'home');

        const calls = spyConnections(store);
        const loaded = await loadFake({
            store,
            pinned: true,
            declared: [{
                id: 'code',
                host: 'code.test',
                password: PASSWORD,
            }],
        });
        const code = loaded.connection('fake-code');

        // the engine module's one read: the stored model providers
        expect(calls).toEqual(['findMany']);
        expect(idsOf(loaded.accounts)).toEqual(['code']);
        expect(loaded.names()).toEqual(['fake-code']);
        expect(loaded.provider.creatable()).toBe(false);
        expect(code).toMatchObject({ editable: false, deletable: false });
        expect(code.resolved.state).toBe('configured');
        expect(code.resolved.sources).toMatchObject({ host: { kind: 'code' }, password: { kind: 'code' } });
    });

    it('a store without connections stays env-only: nothing creatable', async () => {
        const loaded = await loadFake({
            store: { ...createTestStore(), connectionRepository: null },
            declared: [WORK],
            env: WORK_ENV,
        });

        expect(idsOf(loaded.accounts)).toEqual(['work']);
        expect(loaded.provider.creatable()).toBe(false);
        expect(loaded.connection('fake-work')).toMatchObject({ editable: false, deletable: false });
    });

    it('a check reads and writes nothing to the store', async () => {
        const store = createTestStore();

        await seedAccount(store, 'home');

        const calls = spyConnections(store);
        const loaded = await loadFake({
            store,
            check: true,
            declared: [WORK],
            env: WORK_ENV,
        });

        // the read half: the stored account is seen
        expect(calls).toContain('findMany');
        expect(calls).toContain('findManyBy');
        expect(loaded.names()).toEqual(['fake-work', 'fake-home']);
        // the write half: only reads reached the repository
        expect(calls.filter((name) => !name.startsWith('find'))).toEqual([]);
    });

    it('a check lists an incomplete stored account as incomplete', async () => {
        const store = createTestStore();

        await seedRow(store, 'fake-home', { settings: { host: 'home.stored.test' } });

        const loaded = await loadFake({ store, check: true });

        expect(loaded.connection('fake-home').resolved.state).toBe('incomplete');
    });

    it('a check on a store behind its migrations warns and continues env-only', async () => {
        const store = createTestStore();

        failReads(store, behindSchemaError);

        const loaded = await loadFake({
            store,
            check: true,
            declared: [WORK],
            env: WORK_ENV,
        });

        expect(messagesOf().some((message) => message.includes('behind'))).toBe(true);
        expect(idsOf(loaded.accounts)).toEqual(['work']);
        expect(loaded.names()).toEqual(['fake-work']);
    });

    it('a check on a behind store still fails a declared account with no password in env', async () => {
        const store = createTestStore();

        failReads(store, behindSchemaError);

        await expect(loadFake({
            store,
            check: true,
            declared: [WORK],
        })).rejects.toThrow(/FAKE_WORK_PASSWORD/);
    });

    it('a check still fails on a read error that is not a behind schema', async () => {
        const store = createTestStore();

        failReads(store, () => new Error('boom'));

        await expect(loadFake({ store, check: true })).rejects.toThrow('boom');
    });

    it('a start fails on a behind schema: only a check tolerates it', async () => {
        const store = createTestStore();

        failReads(store, behindSchemaError);

        await expect(loadFake({ store })).rejects.toThrow('does not exist');
    });

    it('an unreadable stored account is listed failed and not used; the declared account works', async () => {
        const store = createTestStore();

        await seedAccount(store, 'home');

        // the row was sealed under a key this keyring does not hold
        const loaded = await loadFake({
            store,
            keyring: otherKeyring,
            declared: [WORK],
            env: WORK_ENV,
        });

        expect(idsOf(loaded.accounts)).toEqual(['work']);
        expect(loaded.connection('fake-home')).toMatchObject({
            deletable: true,
            resolved: { state: 'failed', reason: expect.stringContaining('decryption_failed') },
        });
        expect(messagesOf().some((message) => message.includes('fake-home') && message.includes('decryption_failed'))).toBe(true);
        expect(messagesOf()).toContain('Fake account "home" is failed and is not used.');
        expect(logLines.join('\n')).not.toContain(STORED_PASSWORD);
    });

    it('a declared account whose password only an unreadable row holds is listed failed and not used', async () => {
        const store = createTestStore();

        await seedRow(store, 'fake-work', { secrets: { set: { password: STORED_PASSWORD } } });

        const loaded = await loadFake({
            store,
            keyring: otherKeyring,
            declared: [WORK],
        });

        expect(loaded.accounts).toEqual([]);
        expect(loaded.connection('fake-work')).toMatchObject({ deletable: false, resolved: { state: 'failed' } });
        // the read's warning only
        expect(messagesOf().filter((message) => message.includes('not used'))).toEqual([]);
    });

    it('a declared account whose env password shadows an unreadable row stays in use', async () => {
        const store = createTestStore();

        await seedRow(store, 'fake-work', { secrets: { set: { password: STORED_PASSWORD } } });

        const loaded = await loadFake({
            store,
            keyring: otherKeyring,
            declared: [WORK],
            env: WORK_ENV,
        });

        expect(loaded.accounts).toEqual([{
            id: 'work',
            host: 'work.env.test',
            password: PASSWORD,
        }]);
        expect(loaded.connection('fake-work').resolved.state).toBe('configured');
    });

    it('an invalid stored value on a declared account is dropped and the account listed incomplete', async () => {
        const store = createTestStore();

        await seedAccount(store, 'work', { region: 'bad', sendHost: 'send.stored.test' });

        const loaded = await loadFake({ store, declared: [WORK] });
        const work = loaded.connection('fake-work');
        const refusal = 'Fake account "work".region must be a reachable host.';

        expect(loaded.accounts).toEqual([{
            id: 'work',
            host: 'work.env.test',
            password: STORED_PASSWORD,
        }]);
        expect(work).toMatchObject({
            deletable: false,
            loadedRevision: 1,
            resolved: { state: 'incomplete', reason: refusal },
        });
        expect(work.resolved.values.region).toBeUndefined();
        // a stored secret is no refused value: the dashboard's password stays
        expect(work.resolved.sources).toEqual({
            host: HOST,
            password: { kind: 'store' },
            region: { kind: 'unset' },
            sendHost: { kind: 'unset' },
        });
        expect(messagesOf()).toEqual([`${refusal} The stored settings are dropped.`]);
        expect(logLines.join('\n')).not.toContain(STORED_PASSWORD);
    });

    it('a declared account takes a password missing from env from the store', async () => {
        const store = createTestStore();

        await seedRow(store, 'fake-work', { secrets: { set: { password: STORED_PASSWORD } } });

        const loaded = await loadFake({ store, declared: [WORK] });
        const work = loaded.connection('fake-work');

        expect(loaded.accounts).toEqual([{
            id: 'work',
            host: 'work.env.test',
            password: STORED_PASSWORD,
        }]);
        expect(work.deletable).toBe(false);
        expect(work.resolved.sources).toMatchObject({ host: HOST, password: { kind: 'store' } });
    });

    it.each([
        ['with a connection store', true],
        ['without one', false],
    ])('a declared account with its password in neither env nor store fails naming the variable (%s)', async (_, connections) => {
        const store = createTestStore();

        await expect(loadFake({
            store: connections ? store : { ...store, connectionRepository: null },
            declared: [WORK],
        })).rejects.toThrow(/FAKE_WORK_PASSWORD/);
    });

    it('never places a stored password in a listed source, reason or log line', async () => {
        const store = createTestStore();

        await seedAccount(store, 'home');
        await seedAccount(store, 'refused', { region: 'bad' });
        await seedAccount(store, 'work', { region: 'bad' });

        const loaded = await loadFake({ store, declared: [WORK] });

        expect(loaded.names()).toEqual(['fake-work', 'fake-home', 'fake-refused']);

        for (const { resolved } of loaded.provider.connections()) {
            expect(JSON.stringify([resolved.sources, resolved.reason])).not.toContain(STORED_PASSWORD);
        }

        expect(logLines).toHaveLength(2);
        expect(logLines.join('\n')).not.toContain(STORED_PASSWORD);
    });

    it('a refused optional group on a declared account drops only that group', async () => {
        const store = createTestStore();

        await seedAccount(store, 'work', { region: 'stored-region', sendHost: 'bad' });

        const loaded = await loadFake({ store, declared: [WORK] });
        const work = loaded.connection('fake-work');
        const refusal = 'Fake account "work".sendHost must be a reachable host.';

        expect(loaded.accounts).toEqual([{
            id: 'work',
            host: 'work.env.test',
            password: STORED_PASSWORD,
            region: 'stored-region',
        }]);
        expect(work.resolved).toMatchObject({ state: 'incomplete', reason: refusal });
        expect(work.resolved.sources).toMatchObject({ region: { kind: 'store' }, sendHost: { kind: 'unset' } });
        expect(messagesOf()).toEqual([`${refusal} The stored send settings are dropped.`]);
    });

    it('a refused optional group on a stored account keeps the account in use', async () => {
        const store = createTestStore();

        await seedAccount(store, 'home', { sendHost: 'bad' });

        const loaded = await loadFake({ store });
        const home = loaded.connection('fake-home');
        const refusal = 'Fake account "home".sendHost must be a reachable host.';

        expect(loaded.accounts).toEqual([{
            id: 'home',
            host: 'home.stored.test',
            password: STORED_PASSWORD,
        }]);
        expect(home).toMatchObject({ deletable: true, resolved: { state: 'incomplete', reason: refusal } });
        // the listing keeps what the store holds, for the repair
        expect(home.resolved.sources.sendHost).toEqual({ kind: 'store' });
        expect(messagesOf()).toEqual([`${refusal} The send settings are dropped; the account receives only.`]);
    });

    it('a refusal the last rung repeats fails the start without a dropped warning', async () => {
        const store = createTestStore();

        // the stored value is refused first, the declared host still is once it is gone
        await seedAccount(store, 'work', { region: 'bad' });

        const error = await rejectionOf(loadFake({ store, declared: [{ id: 'work', host: 'bad' }] }));

        expect(error).toBeInstanceOf(InvalidAgentDefinitionError);
        expect(error.message).toBe('Fake account "work".host must be a reachable host.');
        expect(logLines.join('\n')).not.toContain('are dropped');
    });

    it.each([
        ['declared with a row', [WORK], { region: 'boom' }, 'broken region'],
        ['declared with a row, on a rung', [WORK], { region: 'boom', sendHost: 'bad' }, 'broken region'],
        ['stored', [], { region: 'boom' }, 'broken region'],
        ['stored, without an optional group', [], { region: 'boom', sendHost: 'bad' }, 'broken region'],
    ])('another error from account() is rethrown, declared with a row and stored (%s)', async (_, declared, settings, message) => {
        const store = createTestStore();

        await seedAccount(store, 'work', settings);

        const error = await rejectionOf(loadFake({ store, declared }));

        expect(error).toBeInstanceOf(TypeError);
        expect(error.message).toBe(message);
        expect(logLines).toEqual([]);
    });

    it.each([
        ['the first', { sendHost: 'bad', replyHost: 'reply.test' }, SEND, { replyHost: 'reply.test' }, 'sendHost'],
        ['the second', { sendHost: 'send.test', replyHost: 'bad' }, REPLY, { sendHost: 'send.test' }, 'replyHost'],
    ])('two optional groups: the first that passes wins (%s)', async (_, settings, group, kept, dropped) => {
        const store = createTestStore();

        await seedAccount(store, 'home', settings);
        await seedAccount(store, 'work', settings);

        const loaded = await loadFake({
            store,
            definition: definitionOf([REPLY_FIELD]),
            optional: [SEND, REPLY],
            declared: [WORK],
        });

        expect(loaded.accounts).toEqual([
            {
                id: 'work',
                host: 'work.env.test',
                password: STORED_PASSWORD,
                ...kept,
            },
            {
                id: 'home',
                host: 'home.stored.test',
                password: STORED_PASSWORD,
                ...kept,
            },
        ]);
        expect(loaded.connection('fake-work').resolved.values).toMatchObject(kept);
        expect(loaded.connection('fake-work').resolved.sources[dropped]).toEqual({ kind: 'unset' });
        expect(loaded.connection('fake-home').resolved.sources[dropped]).toEqual({ kind: 'store' });
        expect(messagesOf()).toEqual([
            `Fake account "work".${dropped} must be a reachable host. The stored ${group.label} are dropped.`,
            `Fake account "home".${dropped} must be a reachable host. The ${group.label} are dropped; ${group.consequence}.`,
        ]);
    });

    it('two optional groups, both refused: both are dropped and the account stays in use', async () => {
        const store = createTestStore();
        // the region is no optional group: it stays, on a declared account too
        const settings = {
            sendHost: 'bad', 
            replyHost: 'bad', 
            region: 'stored-region', 
        };

        await seedAccount(store, 'home', settings);
        await seedAccount(store, 'work', settings);

        const loaded = await loadFake({
            store,
            definition: definitionOf([REPLY_FIELD]),
            optional: [SEND, REPLY],
            declared: [WORK],
        });

        expect(loaded.accounts).toEqual([
            {
                id: 'work',
                host: 'work.env.test',
                password: STORED_PASSWORD,
                region: 'stored-region',
            },
            {
                id: 'home',
                host: 'home.stored.test',
                password: STORED_PASSWORD,
                region: 'stored-region',
            },
        ]);
        expect(loaded.connection('fake-work').resolved).toMatchObject({ state: 'incomplete', reason: 'Fake account "work".sendHost must be a reachable host.' });
        expect(loaded.connection('fake-home').resolved).toMatchObject({ state: 'incomplete' });
        expect(messagesOf()).toEqual([
            'Fake account "work".sendHost must be a reachable host. The stored send settings and reply settings are dropped.',
            'Fake account "home".sendHost must be a reachable host. The send settings and reply settings are dropped; the account receives only and the account never replies.',
        ]);
    });

    it('two optional groups and a setting, all refused: a declared account drops every stored setting, a stored one is not used', async () => {
        const store = createTestStore();
        const settings = {
            sendHost: 'bad', 
            replyHost: 'bad', 
            region: 'bad', 
        };

        await seedAccount(store, 'home', settings);
        await seedAccount(store, 'work', settings);

        const loaded = await loadFake({
            store,
            definition: definitionOf([REPLY_FIELD]),
            optional: [SEND, REPLY],
            declared: [WORK],
        });

        expect(loaded.accounts).toEqual([{
            id: 'work', 
            host: 'work.env.test', 
            password: STORED_PASSWORD, 
        }]);
        expect(messagesOf()[0]).toContain('The stored settings are dropped.');
        expect(messagesOf()[1]).toContain('The account is not used.');
    });

    it('hands a stored account every key of its values as stored', async () => {
        const store = createTestStore();

        await seedAccount(store, 'home', { region: 'stored-region' });

        const { inputs } = await loadFake({ store });

        expect(inputs).toHaveLength(1);
        expect(inputs[0]?.stored.toSorted()).toEqual(['host', 'password', 'region']);
        expect(inputs[0]?.stored.toSorted()).toEqual(Object.keys(inputs[0]!.values).toSorted());
    });

    it('hands a declared account only the keys its row won', async () => {
        const store = createTestStore();

        await seedAccount(store, 'work', { region: 'stored-region' });

        const { inputs } = await loadFake({
            store,
            declared: [WORK, { id: 'side', host: 'side.env.test' }],
            env: { ...WORK_ENV, FAKE_SIDE_PASSWORD: PASSWORD },
        });

        // the row's host and password lose to the variables, and an account without a row has none
        expect(inputs.map(({ id, stored }) => [id, stored])).toEqual([['work', ['region']], ['side', []]]);
    });

    it('hands the recovery attempts the stored keys of the values they carry', async () => {
        const store = createTestStore();

        await seedAccount(store, 'home', { region: 'stored-region', sendHost: 'bad' });
        await seedAccount(store, 'work', { region: 'bad', sendHost: 'send.test' });

        const { inputs } = await loadFake({ store, declared: [WORK] });

        expect(inputs.map(({ id, stored }) => [id, stored.toSorted()])).toEqual([
            ['work', ['password', 'region', 'sendHost']],
            // without the optional group, then without every stored setting
            ['work', ['password', 'region']],
            ['work', ['password']],
            ['home', ['host', 'password', 'region', 'sendHost']],
            ['home', ['host', 'password', 'region']],
        ]);
    });

    it('hands a pinned account an empty stored list', async () => {
        const store = createTestStore();

        await seedAccount(store, 'code');

        const { inputs } = await loadFake({
            store,
            pinned: true,
            declared: [{
                id: 'code',
                host: 'code.test',
                password: PASSWORD,
            }],
        });

        expect(inputs.map(({ stored }) => stored)).toEqual([[]]);
    });
});

describe('the reload of loadConnectionAccounts()', () => {
    const live = () => new AbortController().signal;

    it('offers no reload without apply, for a pinned set, and without a connection service', async () => {
        const apply = async () => {};

        expect((await loadFake({})).provider).not.toHaveProperty('reload');
        expect((await loadFake({ apply, pinned: true })).provider).not.toHaveProperty('reload');
        expect((await loadFake({ apply, store: { ...createTestStore(), connectionRepository: null } })).provider).not.toHaveProperty('reload');
        expect((await loadFake({ apply })).provider.reload).toBeTypeOf('function');
    });

    it('reload hands apply the accounts of the store as it is now: a row created, changed and deleted since the start', async () => {
        const store = createTestStore();
        const applied: FakeAccount[][] = [];

        await seedAccount(store, 'gone');
        await seedAccount(store, 'home');

        const loaded = await loadFake({
            store,
            apply: async (accounts) => {
                applied.push(accounts);
            },
        });

        expect(idsOf(loaded.accounts)).toEqual(['gone', 'home']);
        // the start returns its accounts, only a reload applies them
        expect(applied).toEqual([]);

        const configs = configsOf(store);

        await configs.delete('fake-gone', 'test');
        await configs.update('fake-home', { settings: { host: 'moved.test' }, secrets: { set: { password: 'rotated' } } });
        await seedAccount(store, 'late');
        await loaded.provider.reload!(live());

        expect(applied).toEqual([[
            {
                id: 'home',
                host: 'moved.test',
                password: 'rotated',
            },
            {
                id: 'late',
                host: 'late.stored.test',
                password: STORED_PASSWORD,
            },
        ]]);
        expect(loaded.names()).toEqual(['fake-home', 'fake-late']);
    });

    it('connections() carries the stored revision and generation after reload, and shows the new list only after apply resolved', async () => {
        const store = createTestStore();
        const gate = Promise.withResolvers<void>();
        const entered = Promise.withResolvers<void>();

        await seedAccount(store, 'home');

        const loaded = await loadFake({
            store,
            apply: () => {
                entered.resolve();

                return gate.promise;
            },
        });

        await configsOf(store).delete('fake-home', 'test');
        await seedAccount(store, 'home');
        await configsOf(store).update('fake-home', { settings: { host: 'moved.test' } });

        const row = await store.connectionService.findOneOrFail('fake-home');
        const before = loaded.connection('fake-home');
        const reloading = loaded.provider.reload!(live());

        await entered.promise;
        expect(loaded.connection('fake-home')).toBe(before);
        gate.resolve();
        await reloading;
        expect(loaded.connection('fake-home')).toMatchObject({ loadedRevision: 2, loadedGeneration: row.id });
        expect(before.loadedGeneration).not.toBe(row.id);
    });

    it('an env field keeps its value when the row changes another field', async () => {
        const store = createTestStore();
        const env: Record<string, string> = { ...WORK_ENV };
        let applied: FakeAccount[] = [];

        await seedAccount(store, 'work', { region: 'one' });

        const loaded = await loadFake({
            store,
            env,
            declared: [WORK],
            apply: async (accounts) => {
                applied = accounts;
            },
        });

        // the process read its environment once: a later value waits for a restart
        env.FAKE_WORK_PASSWORD = 'changed-later';
        await configsOf(store).update('fake-work', { settings: { host: 'other.test', region: 'two' } });
        await loaded.provider.reload!(live());

        expect(applied).toEqual([{
            id: 'work',
            host: 'work.env.test',
            password: PASSWORD,
            region: 'two',
        }]);
    });

    it('a declared account the start would fail for is listed incomplete with the message and not used; the reload resolves and the other accounts stay', async () => {
        const store = createTestStore();
        let applied: FakeAccount[] = [];

        // its password is in the store only
        await seedAccount(store, 'work');
        await seedAccount(store, 'home');

        const loaded = await loadFake({
            store,
            declared: [WORK, { id: 'side', host: 'side.env.test' }],
            env: { FAKE_SIDE_PASSWORD: PASSWORD },
            apply: async (accounts) => {
                applied = accounts;
            },
        });

        expect(idsOf(loaded.accounts)).toEqual(['work', 'side', 'home']);
        await configsOf(store).delete('fake-work', 'test');
        await loaded.provider.reload!(live());

        const work = loaded.connection('fake-work');

        expect(idsOf(applied)).toEqual(['side', 'home']);
        expect(work).toMatchObject({
            account: 'work',
            editable: true,
            deletable: false,
            resolved: {
                state: 'incomplete',
                missing: ['password'],
                reason: 'The connection "fake-work" is partly set from the environment but is missing FAKE_WORK_PASSWORD.',
                sources: { host: HOST, password: { kind: 'unset' } },
            },
        });
        expect(work).not.toHaveProperty('loadedRevision');
        expect(messagesOf()).toEqual([`${work.resolved.reason} The account is not used.`]);
    });

    it('a declared account refused even without its stored settings is listed incomplete with the last refusal', async () => {
        const store = createTestStore();
        let refuse = false;
        const loaded = await loadFake({
            store,
            declared: [WORK],
            env: WORK_ENV,
            apply: async () => {},
            refuse: () => refuse,
        });

        await seedAccount(store, 'work', { region: 'bad' });
        refuse = true;
        await loaded.provider.reload!(live());

        expect(loaded.connection('fake-work')).toMatchObject({
            loadedRevision: 1,
            resolved: { state: 'incomplete', reason: 'Fake account "work" is refused.' },
        });
    });

    it.each([
        ['declared', [WORK]],
        ['stored', []],
    ])('an unexpected error of account() lists that account incomplete, never failed (unreadable secrets), its message never shown (%s)', async (_, declared) => {
        const store = createTestStore();
        let applied: FakeAccount[] = [];

        await seedAccount(store, 'home');

        const loaded = await loadFake({
            store,
            declared,
            env: declared.length > 0 ? WORK_ENV : {},
            apply: async (accounts) => {
                applied = accounts;
            },
        });

        // accountOf() throws a TypeError that is no refusal
        await seedAccount(store, 'work', { region: 'boom' });
        await loaded.provider.reload!(live());

        expect(idsOf(applied)).toEqual(['home']);
        expect(loaded.connection('fake-work').resolved).toMatchObject({
            state: 'incomplete',
            reason: 'The account could not be loaded: an unexpected error (TypeError).',
        });
        expect(logLines.join('\n')).not.toContain('broken region');
    });

    it('an account that cannot even be resolved for its listing degrades only itself', async () => {
        const store = createTestStore();
        let broken = false;
        let applied: FakeAccount[] = [];
        const loaded = await loadFake({
            store,
            declared: [WORK],
            env: WORK_ENV,
            breakPreset: () => broken,
            apply: async (accounts) => {
                applied = accounts;
            },
        });

        broken = true;
        await seedAccount(store, 'work');
        await seedAccount(store, 'home');
        await loaded.provider.reload!(live());

        expect(idsOf(applied)).toEqual(['home']);
        expect(loaded.connection('fake-work')).toMatchObject({
            loadedRevision: 1,
            resolved: {
                values: {},
                state: 'incomplete',
                reason: 'The account could not be loaded: an unexpected error (TypeError).',
            },
        });
        expect(logLines.join('\n')).not.toContain('broken preset');
    });

    it('an account the start would fail for whose stored secrets do not open stays failed with that reason', async () => {
        const store = createTestStore();

        await seedRow(store, 'fake-work', { secrets: { set: { password: STORED_PASSWORD } } });

        const loaded = await loadFake({
            store,
            keyring: otherKeyring,
            declared: [WORK],
            definition: definitionOf([{
                key: 'token',
                label: 'Token',
                kind: 'secret',
            }]),
            apply: async () => {},
        });

        // now the required password is nowhere, and another secret of the row does not open
        await configsOf(store).update('fake-work', { secrets: { clear: ['password'], set: { token: STORED_PASSWORD } } });
        await loaded.provider.reload!(live());

        expect(loaded.connection('fake-work').resolved).toMatchObject({
            state: 'failed',
            missing: ['password'],
            reason: expect.stringContaining('decryption_failed'),
        });
    });

    it('warns once per message, however often it reloads', async () => {
        const store = createTestStore();

        await seedAccount(store, 'home');
        await seedAccount(store, 'refused', { region: 'bad' });
        await seedRow(store, 'fake-bare', { settings: { host: 'h' } });

        const loaded = await loadFake({
            store, 
            env: { FAKE_HOME_PASSWORD: PASSWORD }, 
            apply: async () => {}, 
        });
        const warned = messagesOf();

        expect(warned).toHaveLength(3);
        await loaded.provider.reload!(live());
        await loaded.provider.reload!(live());
        expect(messagesOf()).toEqual(warned);
    });

    it('reload rejects when the store read fails and when the signal is aborted, changing nothing', async () => {
        const store = createTestStore();
        const applied: FakeAccount[][] = [];

        await seedAccount(store, 'home');

        const loaded = await loadFake({
            store,
            apply: async (accounts) => {
                applied.push(accounts);
            },
        });
        const before = loaded.provider.connections();
        const find = store.connectionRepository.findMany;

        await configsOf(store).update('fake-home', { settings: { host: 'moved.test' } });

        const reason = new Error('stopped');

        await expect(loaded.provider.reload!(AbortSignal.abort(reason))).rejects.toBe(reason);

        // aborted while the rows are read
        const controller = new AbortController();

        store.connectionRepository.findMany = async function aborting(this: typeof store.connectionRepository, ...args) {
            controller.abort(reason);

            return Reflect.apply(find, this, args);
        };
        await expect(loaded.provider.reload!(controller.signal)).rejects.toBe(reason);

        failReads(store, () => new Error('store down'));
        await expect(loaded.provider.reload!(live())).rejects.toThrow('store down');

        expect(applied).toEqual([]);
        expect(loaded.provider.connections()).toBe(before);

        store.connectionRepository.findMany = find;
        await loaded.provider.reload!(live());
        expect(applied).toHaveLength(1);
    });

    it('a reload stuck in a store read that never answers rejects once its signal aborts, so it can be tried again', async () => {
        const store = createTestStore();
        const applied: string[][] = [];

        await seedAccount(store, 'home');

        const loaded = await loadFake({
            store,
            apply: async (accounts) => {
                applied.push(idsOf(accounts));
            },
        });
        const find = store.connectionRepository.findMany;
        const controller = new AbortController();
        const reason = new Error('timed out');

        store.connectionRepository.findMany = () => new Promise(() => {});

        const reloading = loaded.provider.reload!(controller.signal);

        controller.abort(reason);
        await expect(reloading).rejects.toBe(reason);
        expect(applied).toEqual([]);

        store.connectionRepository.findMany = find;
        await loaded.provider.reload!(live());
        expect(applied).toEqual([['home']]);
    });

    it('accounts apply refuses leave none in use: the hook resolves and lists them incomplete with a fixed reason', async () => {
        const store = createTestStore();
        const applied: string[][] = [];
        let refuse = true;
        const loaded = await loadFake({
            store,
            apply: async (accounts) => {
                applied.push(idsOf(accounts));

                if (refuse && accounts.length > 0) {
                    throw Object.assign(new TypeError(`refused ${STORED_PASSWORD}`), { name: STORED_PASSWORD });
                }
            },
        });

        await seedAccount(store, 'home');
        await seedAccount(store, 'refused', { region: 'bad' });

        await loaded.provider.reload!(live());

        const ownReason = loaded.connection('fake-refused')!.resolved.reason;

        expect(applied).toEqual([['home'], []]);
        expect(loaded.connection('fake-home')).toMatchObject({
            loadedRevision: expect.any(Number),
            resolved: { state: 'incomplete', reason: 'The account could not be used: the client refused the accounts (TypeError).' },
        });
        // an account that was not in use keeps its own reason
        expect(ownReason).toContain('region');
        expect(logLines.join('\n')).not.toContain(STORED_PASSWORD);

        refuse = false;
        await loaded.provider.reload!(live());
        expect(loaded.connection('fake-home')!.resolved.state).toBe('configured');
    });

    it('warns about an unreadable row once per generation, however often it reloads', async () => {
        const store = createTestStore();

        await seedAccount(store, 'home');

        const loaded = await loadFake({
            store, 
            keyring: otherKeyring, 
            apply: async () => {}, 
        });
        const unreadable = () => messagesOf().filter((message) => message.includes('The stored secrets cannot be read')).length;

        expect(unreadable()).toBe(1);
        await loaded.provider.reload!(live());
        await loaded.provider.reload!(live());
        expect(unreadable()).toBe(1);

        await configsOf(store).delete('fake-home', 'spec');
        await seedAccount(store, 'home');
        await loaded.provider.reload!(live());
        expect(unreadable()).toBe(2);
    });

    it('an apply that cannot even take no accounts keeps the listed connections and rejects', async () => {
        const store = createTestStore();
        const loaded = await loadFake({ store, apply: () => Promise.reject(new Error('not applied')) });

        await seedAccount(store, 'home');
        await expect(loaded.provider.reload!(live())).rejects.toThrow('not applied');
        expect(loaded.names()).toEqual([]);
    });

    it('registers the connection type once, however often it reloads', async () => {
        const loaded = await loadFake({ apply: async () => {} });

        await loaded.provider.reload!(live());
        await loaded.provider.reload!(live());

        expect(harnesses.at(-1)!.container.resolveAll(AppToken.CONNECTION_TYPES).filter(({ definition }) => definition.type === 'fake')).toEqual([loaded.provider]);
    });
});
