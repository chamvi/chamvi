/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';
import {
    ConnectionNotConfiguredError,
    ConnectionService,
    InvalidAgentDefinitionError,
    createConnectionConfigStore,
    createKeyring,
    declareConnection,
    defineModelAgent,
    systemClock,
} from '@chamvi/core';
import type {
    ConnectionConfigUpdate,
    DeclaredConnection,
    IConnectionTypeProvider,
    IKeyring,
} from '@chamvi/core';
import { MemoryConnectionRepository, MemoryRegistry } from '@chamvi/store-memory';
import {
    AppToken,
    configModule,
    createLogger,
    engineModule,
    storeModule,
} from '@chamvi/app';
import type { IModule } from '@chamvi/app';
import { buildModuleHarness, memoryStoreModule } from '@chamvi/app/testing';
import type { ModuleHarness } from '@chamvi/app/testing';
import { TELEGRAM_POLL_LOCK_PREFIX, TELEGRAM_POLL_LOCK_TTL_MS } from '@chamvi/chat-telegram';
import { TELEGRAM_CONNECTION_TYPE, telegramModule } from '@chamvi/chat-telegram/module';
import type { TelegramModuleOptions } from '@chamvi/chat-telegram/module';
import { ControllableClock, createTestEngine, textModel } from '@chamvi/test-kit';
import {
    BOT,
    GROUP,
    OTHER_USER,
    SENTINEL_TOKEN,
    USER,
    createFakeBots,
    createMemoryState,
    settle,
} from '../../utils/telegram.ts';
import type { FakeBots } from '../../utils/telegram.ts';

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

const STORED_TOKEN = '123456:stored-token';
const keyring = createKeyring([{ id: 'k1', key: randomBytes(32) }]);
const harnesses: ModuleHarness[] = [];
const dirs: string[] = [];

afterEach(async () => {
    await Promise.all(harnesses.splice(0).map((harness) => harness.stop()));

    for (const dir of dirs.splice(0)) {
        rmSync(dir, { recursive: true, force: true });
    }
});

type WorldInput = {
    moduleEnv?: Record<string, string | undefined>;
    patch?: Partial<TelegramModuleOptions>;
    check?: boolean;
    mode?: 'start' | 'job' | 'migrate';
    store?: TestStore;
    appEnv?: Record<string, string>;
    extraModules?: IModule[];
    clock?: ControllableClock;
    bots?: FakeBots;
};

function telegramEnv(patch: Record<string, string | undefined> = {}): Record<string, string | undefined> {
    return {
        TELEGRAM_TOKEN: SENTINEL_TOKEN,
        TELEGRAM_USERS: String(USER),
        ...patch,
    };
}

function world(input: WorldInput = {}) {
    const clock = input.clock ?? new ControllableClock(new Date('2026-12-24T09:00:00Z'));
    const lines: string[] = [];
    const stateCalls: string[] = [];
    const logger = createLogger({
        level: 'debug',
        clock,
        write: (line: string) => {
            lines.push(line);
        },
    });
    const bots = input.bots ?? createFakeBots();
    const module = telegramModule({
        env: input.moduleEnv ?? telegramEnv(),
        resolveInvoker: (identity) => ({
            id: identity.author,
            kind: 'telegram',
            bindings: [],
        }),
        state: createMemoryState(stateCalls),
        approvalUrl: (ref) => `https://chamvi.example/ui/approvals?run=${ref.runId}`,
        fetch: bots.fetch,
        ...input.patch,
    });
    const harness = buildModuleHarness({
        env: input.appEnv ?? {},
        keyring,
        ...(input.check !== undefined ? { check: input.check } : {}),
        ...(input.mode !== undefined ? { mode: input.mode } : {}),
        agents: [defineModelAgent({
            name: 'assistant',
            model: textModel(),
            instructions: 'Answer.',
            channels: [module.on()],
        })],
        modules: [
            configModule({ clock, logger }),
            input.store ?
                memoryStoreModule({ registry: input.store.registry, connections: input.store.connections }) :
                storeModule(),
            engineModule(),
            module,
            ...(input.extraModules ?? []),
        ],
    });

    harnesses.push(harness);

    const providers = () => harness.container.resolveAll(AppToken.CONNECTION_TYPES)
        .filter(({ definition }) => definition.type !== 'model-provider') as IConnectionTypeProvider[];

    return {
        clock,
        lines,
        stateCalls,
        bots,
        module,
        harness,
        providers,
        setup: async () => {
            await harness.setup();
            await settle();
        },
        channel: () => harness.container.resolveAll(AppToken.CHANNELS).find((channel) => channel.name === 'telegram')!,
        channels: () => harness.container.resolveAll(AppToken.CHANNELS),
        handles: () => harness.container.resolveAll(AppToken.CONNECTIONS),
        connection: (): DeclaredConnection => providers()[0]!.connections()[0]!,
    };
}

/** A store holding the connection `name`. */
async function storedWorld(
    update: ConnectionConfigUpdate,
    options: {
        name?: string;
        type?: string;
        sealedWith?: IKeyring
    } = {},
): Promise<TestStore> {
    const store = storeOf();
    const configs = createConnectionConfigStore({
        connectionService: store.connectionService,
        lockService: createTestEngine({ agents: [] }).lockService,
        keyring: () => options.sealedWith ?? keyring,
    });

    await configs.create(options.name ?? 'telegram', options.type ?? TELEGRAM_CONNECTION_TYPE, update);

    return store;
}

const STORED: ConnectionConfigUpdate = {
    settings: { users: [String(USER)] },
    secrets: { set: { token: STORED_TOKEN } },
};

function thrownBy(work: () => unknown): Error {
    try {
        work();
    } catch (error) {
        return error as Error;
    }

    throw new TypeError('nothing was thrown');
}

function sendTo(channel: ReturnType<ReturnType<typeof world>['channel']>): Promise<unknown> {
    return channel.out!({} as never, 'address', {} as never);
}

describe('telegramModule', () => {
    it('is named after its instance and contributes the channel and a type provider', async () => {
        const w = world();

        await w.setup();

        expect(w.module.name).toBe('chamvi:telegram:telegram');
        expect(w.channels().map((channel) => channel.name)).toContain('telegram');

        const [provider] = w.providers();

        expect(provider?.definition).toMatchObject({
            type: 'telegram',
            label: 'Telegram bot',
            multiple: false,
        });
        expect(provider?.creatable()).toBe(false);
        expect(provider?.definition.fields.map((field) => [field.key, field.kind, field.required ?? false, field.env?.('telegram')])).toEqual([
            ['token', 'secret', true, 'TELEGRAM_TOKEN'],
            ['users', 'list', false, 'TELEGRAM_USERS'],
            ['chats', 'list', false, 'TELEGRAM_CHATS'],
            ['requireMention', 'boolean', false, 'TELEGRAM_REQUIRE_MENTION'],
        ]);
        expect(w.connection()).toMatchObject({
            name: 'telegram',
            editable: true,
            deletable: false,
            resolved: { state: 'configured', sources: { token: { kind: 'env', variable: 'TELEGRAM_TOKEN' } } },
        });
        expect(w.connection().loadedRevision).toBeUndefined();
    });

    it('builds the policy from the variables', async () => {
        const w = world({
            moduleEnv: telegramEnv({
                TELEGRAM_USERS: ` ${USER} , ${OTHER_USER}`,
                TELEGRAM_CHATS: String(GROUP),
                TELEGRAM_REQUIRE_MENTION: 'false',
            }),
        });

        await w.setup();

        expect(w.connection().resolved.values).toEqual({
            token: SENTINEL_TOKEN,
            users: [String(USER), String(OTHER_USER)],
            chats: [String(GROUP)],
            requireMention: false,
        });
    });

    it('a named instance reads its own variables, channel and account', async () => {
        const w = world({
            patch: { name: 'support-bot' },
            moduleEnv: {
                TELEGRAM_TOKEN: '123456:the-default-token',
                TELEGRAM_SUPPORT_BOT_TOKEN: SENTINEL_TOKEN,
                TELEGRAM_SUPPORT_BOT_USERS: String(USER),
            },
        });

        await w.setup();

        expect(w.module.name).toBe('chamvi:telegram:support-bot');
        expect(w.channels().map((channel) => channel.name)).toContain('support-bot');
        expect(w.bots.trace).toEqual([`getMe:${SENTINEL_TOKEN}`]);
        expect(w.connection().name).toBe('support-bot');
        expect(w.connection().resolved.sources.users).toEqual({ kind: 'env', variable: 'TELEGRAM_SUPPORT_BOT_USERS' });
    });

    it('reads none of the adapter\'s own variables', async () => {
        const w = world({
            moduleEnv: {
                TELEGRAM_BOT_TOKEN: SENTINEL_TOKEN,
                TELEGRAM_BOT_USERNAME: 'x',
                TELEGRAM_API_BASE_URL: 'https://elsewhere.example',
                TELEGRAM_ALLOWED_USER_IDS: String(USER),
            },
        });

        await w.setup();

        expect(w.connection().resolved.state).toBe('not_configured');
        expect(w.bots.trace).toEqual([]);
    });

    it.each([
        ['TELEGRAM_TOKEN', ` ${SENTINEL_TOKEN}\n`],
        ['TELEGRAM_TOKEN_FILE', `${SENTINEL_TOKEN}\n`],
        ['TELEGRAM_TOKEN_FILE', `${SENTINEL_TOKEN} \n\n`],
    ])('takes a token with surrounding whitespace from %s', async (variable, text) => {
        const dir = mkdtempSync(path.join(tmpdir(), 'chamvi-telegram-module-'));
        const file = path.join(dir, 'token');

        dirs.push(dir);
        writeFileSync(file, text);

        const w = world({
            moduleEnv: {
                [variable]: variable.endsWith('_FILE') ? file : text,
                TELEGRAM_USERS: String(USER),
            },
        });

        await w.setup();

        expect(w.bots.trace).toEqual([`getMe:${SENTINEL_TOKEN}`]);
        expect(w.module.status()).toBe('connected');
    });

    it.each([
        ['whitespace only', ' \n'],
        ['no colon', 'SENTINEL'],
        ['whitespace inside', '123456:SENTINEL inner'],
        ['a path', '123456:SENTINEL/../x'],
    ])('a token of the environment with %s fails setup naming its variable, never the value', async (_title, text) => {
        const dir = mkdtempSync(path.join(tmpdir(), 'chamvi-telegram-module-'));
        const file = path.join(dir, 'token');

        dirs.push(dir);
        writeFileSync(file, text);

        for (const [variable, value] of [['TELEGRAM_TOKEN', text], ['TELEGRAM_TOKEN_FILE', file]] as const) {
            const w = world({ moduleEnv: { [variable]: value } });
            const error: unknown = await w.harness.setup().catch((reason: unknown) => reason);

            expect(error).toBeInstanceOf(InvalidAgentDefinitionError);
            expect((error as Error).message).toMatch(new RegExp(`^${variable} must`));
            expect([String(error), ...w.lines].join('\n')).not.toMatch(/SENTINEL|123456/);
            expect(w.bots.trace).toEqual([]);
        }
    });

    it('a code token without the shape of one is refused at the factory, never echoed', () => {
        const error = thrownBy(() => world({ patch: { token: '123456 SENTINEL' } }));

        expect(error).toBeInstanceOf(InvalidAgentDefinitionError);
        expect(error.message).toMatch(/^telegramModule: token must/);
        expect(error.message).not.toMatch(/SENTINEL|123456/);
    });

    it('takes a stored token with surrounding whitespace; one of whitespace only is missing', async () => {
        const padded = world({ moduleEnv: {}, store: await storedWorld({ ...STORED, secrets: { set: { token: `${STORED_TOKEN}\n` } } }) });
        const blank = world({ moduleEnv: {}, store: await storedWorld({ ...STORED, secrets: { set: { token: ' \n' } } }) });

        await padded.setup();
        await blank.setup();

        expect(padded.bots.trace).toEqual([`getMe:${STORED_TOKEN}`]);
        expect(blank.bots.trace).toEqual([]);
        expect(blank.connection().resolved).toMatchObject({ state: 'incomplete', missing: ['token'] });
    });

    it.each([
        ['TELEGRAM_USERS', 'user ids'],
        ['TELEGRAM_CHATS', 'group ids'],
    ])('refuses a malformed %s at the factory, naming the variable and not the value', (variable, kind) => {
        const error = thrownBy(() => world({ moduleEnv: telegramEnv({ [variable]: SENTINEL_TOKEN }) }));

        expect(error).toBeInstanceOf(InvalidAgentDefinitionError);
        expect(error.message).toContain(variable);
        expect(error.message).toContain(kind);
        expect(error.message).not.toContain(SENTINEL_TOKEN);
    });

    it('refuses a user id among the chats and a group id among the users', () => {
        expect(() => world({ moduleEnv: telegramEnv({ TELEGRAM_CHATS: String(USER) }) })).toThrow(/TELEGRAM_CHATS/);
        expect(() => world({ moduleEnv: telegramEnv({ TELEGRAM_USERS: String(GROUP) }) })).toThrow(/TELEGRAM_USERS/);
        expect(() => world({ moduleEnv: telegramEnv({ TELEGRAM_REQUIRE_MENTION: 'maybe' }) })).toThrow(/TELEGRAM_REQUIRE_MENTION/);
    });

    it.each([
        [{ name: 'Not Valid' }, /telegramModule: name/],
        [{ env: 'x' as never }, /telegramModule: env/],
        [{ token: '' }, /telegramModule: token/],
        [{ resolveInvoker: undefined as never }, /telegramModule: resolveInvoker/],
        [{ state: undefined as never }, /telegramModule: state/],
        [{ approvalUrl: 'x' as never }, /telegramModule: approvalUrl/],
        [{ policy: { users: ['nope'] } }, /policy\.users\[0\]/],
    ])('refuses the options %j at the factory', (patch, message) => {
        const error = thrownBy(() => world({ patch }));

        expect(error).toBeInstanceOf(InvalidAgentDefinitionError);
        expect(error.message).toMatch(message);
    });

    it.each([
        ['bot', 'TELEGRAM_BOT_TOKEN'],
        ['webhook-secret', 'TELEGRAM_WEBHOOK_SECRET_TOKEN'],
    ])('refuses the name %s, whose token variable is the adapter\'s %s', (name, variable) => {
        const error = thrownBy(() => world({ moduleEnv: {}, patch: { name } }));

        expect(error).toBeInstanceOf(InvalidAgentDefinitionError);
        expect(error.message).toMatch(/^telegramModule: name must not be/);
        expect(error.message).toContain(variable);
    });

    it.each(['bots', 'my-bot', 'webhook'])('accepts the name %s', (name) => {
        expect(() => world({ moduleEnv: {}, patch: { name } })).not.toThrow();
    });

    it('env wins over the store', async () => {
        const store = await storedWorld({
            ...STORED,
            settings: { users: [String(OTHER_USER)], chats: [String(GROUP)] },
        });
        const w = world({ store });

        await w.setup();

        expect(w.bots.trace).toEqual([`getMe:${SENTINEL_TOKEN}`]);
        expect(w.connection().resolved.values.users).toEqual([String(USER)]);
        expect(w.connection().resolved.sources).toMatchObject({
            token: { kind: 'env' },
            users: { kind: 'env' },
            chats: { kind: 'store' },
        });
    });

    it('explicit code options win, a policy fixes all its fields and both pin the connection', async () => {
        const w = world({
            store: await storedWorld({ settings: { chats: [String(GROUP)] } }),
            moduleEnv: { TELEGRAM_USERS: String(OTHER_USER), TELEGRAM_TOKEN: STORED_TOKEN },
            patch: { token: `${SENTINEL_TOKEN}\n`, policy: { users: [String(USER)] } },
        });

        await w.setup();

        expect(w.bots.trace).toEqual([`getMe:${SENTINEL_TOKEN}`]);
        expect(w.connection().editable).toBe(false);
        expect(w.connection().loadedRevision).toBeUndefined();
        expect(w.connection().resolved.values).toMatchObject({
            users: [String(USER)],
            chats: [],
            requireMention: true,
        });
        expect(w.connection().resolved.sources.chats).toEqual({ kind: 'code' });
    });

    it('a stored connection polls with its token and lists the loaded row', async () => {
        const store = await storedWorld(STORED);
        const w = world({ moduleEnv: {}, store });

        await w.setup();

        expect(w.bots.trace).toEqual([`getMe:${STORED_TOKEN}`]);
        expect(w.connection()).toMatchObject({
            loadedRevision: 1,
            loadedGeneration: (await store.connectionService.findOne('telegram'))!.id,
            resolved: { state: 'configured', sources: { token: { kind: 'store' } } },
        });
    });

    it('a missing token beside an env field fails setup naming the variable; a store-only gap is incomplete', async () => {
        await expect(world({ moduleEnv: { TELEGRAM_USERS: String(USER) } }).harness.setup()).rejects.toThrow(/TELEGRAM_TOKEN/);

        const stored = world({ moduleEnv: {}, store: await storedWorld({ settings: { users: [String(USER)] } }) });

        await stored.setup();
        expect(stored.connection().resolved).toMatchObject({ state: 'incomplete', missing: ['token'] });
        expect(stored.bots.trace).toEqual([]);
    });

    it.each([
        ['configured', undefined],
        ['not configured', {}],
    ])('registers the same reloadable channel object and, in start mode, the handle, when %s', async (_title, moduleEnv) => {
        const w = world({ ...(moduleEnv && { moduleEnv }) });

        await w.setup();

        const channels = w.channels().filter((channel) => channel.name === 'telegram');

        expect(channels).toHaveLength(1);
        expect(w.harness.container.resolve(AppToken.ENGINE).getChannel('telegram')).toBe(channels[0]);
        expect(channels[0]).toMatchObject({
            untrusted: true,
            start: expect.any(Function),
            in: expect.any(Function),
            out: expect.any(Function),
        });
        expect(w.handles().map((handle) => [handle.name, handle.type])).toEqual([['telegram', 'telegram']]);
    });

    it('idle: out rejects with ConnectionNotConfiguredError and nothing is called', async () => {
        const w = world({ moduleEnv: {} });

        await w.setup();

        await expect(sendTo(w.channel())).rejects.toBeInstanceOf(ConnectionNotConfiguredError);
        expect(w.bots.trace).toEqual([]);
        expect(w.stateCalls).toEqual([]);
        expect(w.connection()).toMatchObject({ editable: true, resolved: { state: 'not_configured' } });
        expect(w.module.status()).toBe('stopped');
        expect(w.lines.join('\n')).toContain('is not configured');
    });

    it('a job registers the channel and no handle; migrate mode registers nothing', async () => {
        const job = world({ mode: 'job' });
        const migrate = world({
            mode: 'migrate',
            store: storeOf(),
            appEnv: { DATABASE_URL: 'postgres://chamvi@127.0.0.1:1/chamvi' },
        });

        await job.setup();
        await migrate.setup();

        expect(job.channels().map((channel) => channel.name)).toContain('telegram');
        expect(job.handles()).toEqual([]);
        expect(job.connection().resolved.state).toBe('configured');
        expect(job.bots.trace).toEqual([]);
        expect(job.bots.of(SENTINEL_TOKEN).calls).toEqual([]);
        expect(job.stateCalls).toEqual([]);
        await expect(job.harness.container.resolve(AppToken.LOCK_SERVICE).acquire(`${TELEGRAM_POLL_LOCK_PREFIX}${BOT.id}`, 'spec', 1000))
            .resolves.toBeDefined();
        expect([migrate.channels(), migrate.handles(), migrate.providers()]).toEqual([[], [], []]);
        expect(migrate.bots.trace).toEqual([]);
    });

    it('a check calls nothing, takes no lock and writes nothing', async () => {
        const w = world({ check: true });

        await w.setup();

        const locks = w.harness.container.resolve(AppToken.LOCK_SERVICE);

        expect(w.bots.trace).toEqual([]);
        expect(w.stateCalls).toEqual([]);
        await expect(locks.acquire(`${TELEGRAM_POLL_LOCK_PREFIX}${BOT.id}`, 'spec', 1000)).resolves.toBeDefined();
        expect(w.connection().resolved.state).toBe('configured');
        expect(w.lines.join('\n')).not.toContain(SENTINEL_TOKEN);
    });

    it('polls after the engine started, under the lock service of the app', async () => {
        const w = world();

        await w.setup();

        const locks = w.harness.container.resolve(AppToken.LOCK_SERVICE);

        expect(w.bots.of(SENTINEL_TOKEN).callsOf('getUpdates').length).toBeGreaterThan(0);
        await expect(locks.acquire(`${TELEGRAM_POLL_LOCK_PREFIX}${BOT.id}`, 'spec', 1000)).resolves.toBeUndefined();
    });

    it('two replicas on one store: the second shows held_elsewhere and takes over when the first stops', async () => {
        const store = storeOf();
        const clock = new ControllableClock(new Date('2026-12-24T09:00:00Z'));
        const bots = createFakeBots();
        const first = world({
            store,
            clock,
            bots,
        });
        const second = world({
            store,
            clock,
            bots,
        });

        await first.setup();
        await second.setup();

        expect(first.handles()[0]!.status()).toBe('connected');
        expect(second.handles()[0]!.status()).toBe('held_elsewhere');

        await harnesses.splice(harnesses.indexOf(first.harness), 1)[0]!.stop();
        // the retry of a refused acquire, long before a lease would expire
        clock.advance(TELEGRAM_POLL_LOCK_TTL_MS / 6);
        await settle();

        expect(second.handles()[0]!.status()).toBe('connected');
    });

    it('two modules on one token in one process: the second waits for the lock and never polls', async () => {
        const bots = createFakeBots();
        const stateCalls: string[] = [];
        const w = world({
            bots,
            extraModules: [telegramModule({
                name: 'second',
                env: { TELEGRAM_SECOND_TOKEN: SENTINEL_TOKEN },
                resolveInvoker: () => undefined,
                state: createMemoryState(stateCalls),
                approvalUrl: () => 'https://chamvi.example',
                fetch: bots.fetch,
            })],
        });
        const statuses = () => Object.fromEntries(w.handles().map((handle) => [handle.name, handle.status()]));

        await w.setup();

        const polls = bots.of(SENTINEL_TOKEN).callsOf('getUpdates').length;

        expect(statuses()).toEqual({ telegram: 'connected', second: 'held_elsewhere' });

        // past the second one's next acquire
        w.clock.advance(TELEGRAM_POLL_LOCK_TTL_MS / 6);
        await settle();

        expect(statuses()).toEqual({ telegram: 'connected', second: 'held_elsewhere' });
        expect(bots.of(SENTINEL_TOKEN).callsOf('getUpdates')).toHaveLength(polls);
        // it read no offset, and Telegram refused nobody
        expect(stateCalls).not.toContain('get');
        expect(w.lines.join('\n')).not.toContain('telegram error');
    });

    it('the handle reports the poll and tells its subscribers even when onStatusChange throws', async () => {
        const w = world({
            patch: {
                onStatusChange: () => {
                    throw new TypeError('app callback');
                },
            },
        });
        const seen: string[] = [];

        await w.harness.application.setup();

        const [handle] = w.handles();

        expect(handle!.status()).toBe('disconnected');
        expect(handle!.widgets()).toEqual([]);
        expect(handle!.actions).toEqual({});
        handle!.subscribe(() => {
            throw new TypeError('subscriber');
        });

        const unsubscribe = handle!.subscribe(() => {
            seen.push(handle!.status());
        });

        await w.harness.container.resolve(AppToken.ENGINE).start();
        await settle();
        w.bots.of(SENTINEL_TOKEN).fail('getUpdates', 401);
        await settle();

        expect(seen[0]).toBe('connecting');
        expect(seen).toContain('connected');
        expect(seen.at(-1)).toBe('failed');

        const { length } = seen;

        unsubscribe();
        await w.harness.container.resolve(AppToken.ENGINE).stop();
        await settle();
        expect(seen).toHaveLength(length);
    });

    it('two modules share one connection type provider and list two connections', async () => {
        const w = world({
            extraModules: [telegramModule({
                name: 'other',
                env: {},
                resolveInvoker: () => undefined,
                state: createMemoryState(),
            })],
        });

        await w.setup();

        expect(w.providers()).toHaveLength(1);
        expect(w.providers()[0]?.connections().map((connection) => connection.name)).toEqual(['telegram', 'other']);
    });

    it('a provider of another connection type stands beside the bot\'s', async () => {
        const w = world({
            extraModules: [{
                name: 'test:user-login',
                setup: async (container) => {
                    container.registerMany(AppToken.CONNECTION_TYPES, {
                        useValue: {
                            definition: {
                                type: 'telegram-user',
                                label: 'Telegram user',
                                multiple: false,
                                fields: [],
                            },
                            creatable: () => false,
                            connections: () => [declareConnection('me', {
                                name: 'me',
                                values: {},
                                sources: {},
                                missing: [],
                                state: 'not_configured',
                            }, undefined, { editable: false, deletable: false })],
                        },
                    });
                },
            }],
        });

        await w.setup();

        expect(Object.fromEntries(w.providers().map((provider) => [
            provider.definition.type,
            provider.connections().map((connection) => connection.name),
        ]))).toEqual({ telegram: ['telegram'], 'telegram-user': ['me'] });
    });

    it('loads no stored row of another connection type that has its name', async () => {
        const w = world({ moduleEnv: {}, store: await storedWorld(STORED, { type: 'mail' }) });

        await w.setup();

        expect(w.connection().resolved.state).toBe('not_configured');
        expect(w.bots.trace).toEqual([]);
    });

    it('a policy in code alone is not configured, not incomplete', async () => {
        const w = world({ moduleEnv: {}, patch: { policy: { users: [String(USER)] } } });

        await w.setup();

        expect(w.bots.trace).toEqual([]);
        expect(w.connection().resolved.state).toBe('not_configured');
    });

    it('a stored value the chat refuses leaves it idle and repairable', async () => {
        const w = world({ moduleEnv: {}, store: await storedWorld({ ...STORED, settings: { users: [SENTINEL_TOKEN] } }) });

        await w.setup();

        expect(w.bots.trace).toEqual([]);
        expect(w.connection()).toMatchObject({
            loadedRevision: 1,
            resolved: { state: 'incomplete', reason: expect.stringContaining('policy.users') },
        });
        expect(w.lines.join('\n')).not.toContain(SENTINEL_TOKEN);
    });

    it('a refused stored field next to an env token leaves it idle too', async () => {
        const w = world({ store: await storedWorld({ settings: { chats: ['not-an-id'] } }) });

        await w.setup();

        expect(w.bots.trace).toEqual([]);
        expect(w.connection().resolved).toMatchObject({ state: 'incomplete', reason: expect.stringContaining('policy.chats') });
    });

    it.each([
        [{ apiUrl: 'ftp://nope' }, /apiUrl/],
        [{ userName: '' }, /userName/],
        [{ answers: { timeoutMs: 0 } }, /answers\.timeoutMs/],
    ])('a refused code option %j fails the start although the connection is stored', async (patch, message) => {
        const w = world({
            moduleEnv: {},
            store: await storedWorld(STORED),
            patch,
        });

        await expect(w.harness.setup()).rejects.toThrow(message);
    });

    it('a stored connection without PUBLIC_URL stays idle and incomplete, an env deployment fails setup', async () => {
        const stored = world({
            moduleEnv: {},
            store: await storedWorld(STORED),
            patch: { approvalUrl: undefined },
        });

        await stored.setup();
        expect(stored.bots.trace).toEqual([]);
        expect(stored.connection().resolved).toMatchObject({ state: 'incomplete', reason: expect.stringContaining('PUBLIC_URL') });

        await expect(world({ patch: { approvalUrl: undefined } }).harness.setup()).rejects.toThrow(/PUBLIC_URL/);
        await expect(world({
            store: await storedWorld({ settings: { chats: [String(GROUP)] } }),
            patch: { approvalUrl: undefined },
        }).harness.setup()).rejects.toThrow(/PUBLIC_URL/);
    });

    it('a stored token that cannot be read leaves it idle and listed failed: the app starts', async () => {
        const w = world({
            moduleEnv: { TELEGRAM_USERS: String(USER) },
            store: await storedWorld(STORED, { sealedWith: createKeyring([{ id: 'k1', key: randomBytes(32) }]) }),
        });

        await w.setup();

        expect(w.bots.trace).toEqual([]);
        await expect(sendTo(w.channel())).rejects.toBeInstanceOf(ConnectionNotConfiguredError);
        expect(w.connection().resolved).toMatchObject({ state: 'failed', reason: expect.stringContaining('decryption_failed') });
        expect(w.lines.join('\n')).not.toContain(STORED_TOKEN);
    });

    it('a store without connections is env-only and read-only', async () => {
        const w = world({ moduleEnv: {}, store: storeOf({ connections: false }) });

        await w.setup();

        expect(w.connection()).toMatchObject({ editable: false, resolved: { state: 'not_configured' } });
        expect(w.connection().reload).toBeUndefined();
    });

    it.each([
        ['refused', SENTINEL_TOKEN, 'Telegram refused the bot token'],
        ['malformed', `SENTINEL malformed ${SENTINEL_TOKEN}`, 'token is malformed'],
    ])('a %s stored token is failed, repairable and never in a log line', async (_title, token, text) => {
        const w = world({ moduleEnv: {}, store: await storedWorld({ ...STORED, secrets: { set: { token } } }) });

        w.bots.of(SENTINEL_TOKEN).fail('getMe', 401, { description: `bad ${SENTINEL_TOKEN}` });
        await w.setup();

        expect(w.handles()[0]!.status()).toBe('failed');
        expect(w.connection().editable).toBe(true);
        expect(w.connection().wantsRetry?.()).toBe(true);
        expect(w.lines.join('\n')).toContain(text);
        expect(w.lines.join('\n')).not.toContain('SENTINEL');
    });
});
