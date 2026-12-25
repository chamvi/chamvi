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
import { Events } from 'discord.js';
import type { StateAdapter } from 'chat';
import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';
import {
    ConnectionConfigService,
    ConnectionNotConfiguredError,
    DecryptionFailedError,
    createConnectionConfigStore,
    createKeyring,
    defineModelAgent,
} from '@chamvi/core';
import type { ChannelMessage, ChannelSendOptions, ConnectionConfigUpdate } from '@chamvi/core';
import {
    AppToken,
    HolderPermissionEvaluator,
    Permission,
    componentsModule,
    configModule,
    connectionsModule,
    createLogger,
    engineModule,
} from '@chamvi/app';
import { createModuleHarness, memoryStoreModule } from '@chamvi/app/testing';
import type { ModuleHarness } from '@chamvi/app/testing';
import { CHAT_START_BLOCKED_MESSAGE, CHAT_START_TIMEOUT_MS } from '@chamvi/chat';
import type { IReloadableChatChannel } from '@chamvi/chat';
import { DISCORD_CONNECTION_TYPE, discordModule } from '@chamvi/chat-discord/module';
import type { DiscordModuleOptions } from '@chamvi/chat-discord/module';
import { ControllableClock, textModel } from '@chamvi/test-kit';
import { isDiscordConnectionUnchanged } from '../../../src/module/reload.ts';
import {
    ALICE,
    CHANNEL,
    GUILD,
    MALLORY,
    ROLE,
    SENTINEL_TOKEN,
    createFakeClients,
    createFakeFetch,
    createMemoryState,
    discordMessage,
    settle,
} from '../../utils/discord.ts';

const APP_ID = '100000000000000009';
const keyring = createKeyring([{ id: 'k1', key: randomBytes(32) }]);
const harnesses: ModuleHarness[] = [];
const dirs: string[] = [];

afterEach(async () => {
    await Promise.all(harnesses.splice(0).map((harness) => harness.stop()));

    for (const dir of dirs.splice(0)) {
        rmSync(dir, { recursive: true, force: true });
    }
});

type StartInput = {
    moduleEnv?: Record<string, string | undefined>;
    patch?: Partial<DiscordModuleOptions>;
    /** Saved before the start. */
    stored?: ConnectionConfigUpdate;
    /** Runs the app's connections watcher. */
    watch?: boolean;
};

/** The app with one Discord module over fake clients, whose logins and destroys go to `trace`. */
async function start(input: StartInput = {}) {
    const clock = new ControllableClock(new Date('2026-12-24T09:00:00Z'));
    const lines: string[] = [];
    const trace: string[] = [];
    const clients = createFakeClients();
    const fakeFetch = createFakeFetch();
    /** Set: the destroys of the clients wait for it. */
    const hold: { destroy?: Promise<void> } = {};
    const state: StateAdapter = createMemoryState();
    const module = discordModule({
        env: input.moduleEnv ?? {},
        resolveInvoker: (identity) => ({
            id: identity.author,
            kind: 'discord',
            bindings: [],
        }),
        state,
        approvalUrl: (ref) => `https://chamvi.example/ui/approvals?run=${ref.runId}`,
        fetch: fakeFetch.fetch,
        clientFactory: (options) => {
            const client = clients.factory(options);
            const number = clients.clients.length;
            const { destroy, login } = client;

            client.login = (token) => {
                trace.push(`login:${number}:${token}`);

                return login(token);
            };
            client.destroy = async () => {
                trace.push(`destroy:${number}`);
                await destroy();
                await hold.destroy;
            };

            return client;
        },
        ...input.patch,
    });
    const harness = await createModuleHarness({
        env: input.watch ? { CONNECTIONS_POLL_MS: '1000' } : {},
        keyring,
        agents: [defineModelAgent({
            name: 'assistant',
            model: textModel(),
            instructions: 'Answer.',
            channels: [module.on()],
        })],
        modules: [
            configModule({
                clock,
                logger: createLogger({
                    level: 'debug',
                    clock,
                    write: (line: string) => {
                        lines.push(line);
                    },
                }),
            }),
            memoryStoreModule(),
            {
                name: 'test:seed',
                dependencies: ['chamvi:store'],
                setup: async (container) => {
                    if (input.stored) {
                        await container.resolve(AppToken.CONNECTION_CONFIGS).create('discord', DISCORD_CONNECTION_TYPE, input.stored);
                    }
                },
            },
            engineModule(),
            ...(input.watch ? [connectionsModule(), componentsModule()] : []),
            module,
        ],
    });

    harnesses.push(harness);

    const { container } = harness;
    const engine = container.resolve(AppToken.ENGINE);
    const configs = container.resolve(AppToken.CONNECTION_CONFIGS);
    const channel = engine.getChannel('discord') as IReloadableChatChannel;
    const connection = () => container.resolveAll(AppToken.CONNECTION_TYPES)[0]!.connections()[0]!;
    const service = new ConnectionConfigService({
        types: () => container.resolveAll(AppToken.CONNECTION_TYPES),
        configs,
        connectionService: container.resolve(AppToken.CONNECTION_SERVICE),
        clock,
    });

    return {
        container,
        clock,
        lines,
        trace,
        clients,
        fetch: fakeFetch,
        hold,
        state,
        module,
        engine,
        configs,
        channel,
        connection,
        create: (update: ConnectionConfigUpdate) => configs.create('discord', DISCORD_CONNECTION_TYPE, update),
        update: (update: ConnectionConfigUpdate) => configs.update('discord', update),
        /** The Save button on an untouched form: the settings as they are, no secret. */
        saveUnchanged: async () => {
            const stored = await configs.describe('discord');

            return service.save('discord', {
                settings: stored?.settings ?? {},
                revision: stored?.revision ?? 0,
                ...(stored && { generation: stored.generation }),
            }, {
                permissionEvaluator: new HolderPermissionEvaluator(
                    { bindings: [{ permission: { name: Permission.CONNECTION_WRITE } }] },
                    { now: () => new Date(clock.now()) },
                ),
            }, 'test');
        },
        /** One pass of the app's watcher (`watch`), its reload and the transition settled. */
        poll: async () => {
            clock.advance(1000);
            await settle();
            await container.resolve(AppToken.COMPONENT_LIST).find((entry) => entry.name === 'connections-watcher')!.component.settled?.();
            await channel.settled();
            await settle();
        },
        reload: (signal = new AbortController().signal) => connection().reload!(signal),
        send: (key = 'k1') => channel.out!({
            kind: 'message',
            key,
            body: 'Hello',
            agent: 'assistant',
            runId: 'r1',
        } as ChannelMessage, module.to({ adapter: 'discord', threadId: `discord:${GUILD}:${CHANNEL}` }), { signal: new AbortController().signal } as ChannelSendOptions),
        /** Hands a mention of `author` to the last client. */
        deliver: async (author: string, id: string) => {
            clients.last().emit(Events.ClientReady, clients.last());
            clients.last().emit(Events.MessageCreate, discordMessage({ id, author: { id: author } }));
            await settle();
            await engine.idle();
        },
        runs: async () => (await engine.runService.find({})).data,
    };
}

const SETTINGS = {
    applicationId: APP_ID,
    guilds: [GUILD],
    users: [ALICE],
};

function storedOf(token: string, settings: Record<string, unknown> = {}): ConnectionConfigUpdate {
    return { settings: { ...SETTINGS, ...settings }, secrets: { set: { token } } };
}

describe('a stored Discord connection changed while the app runs', () => {
    it('a connection not configured at the start logs in after its first save', async () => {
        const app = await start();

        expect(app.connection().resolved.state).toBe('not_configured');
        await app.create(storedOf('token-a'));
        await app.reload();
        await app.channel.settled();

        const view = await app.configs.describe('discord');

        expect(app.trace).toEqual(['login:1:token-a']);
        expect(app.engine.getChannel('discord')).toBe(app.channel);
        expect(app.connection()).toMatchObject({
            editable: true,
            deletable: false,
            loadedRevision: view!.revision,
            loadedGeneration: view!.generation,
            resolved: { state: 'configured' },
            test: expect.any(Function),
            reload: expect.any(Function),
        });

        await app.deliver(ALICE, '300000000000000001');
        expect(await app.runs()).toHaveLength(1);
        await app.send();
        expect(app.fetch.calls).toHaveLength(1);
    });

    it('the hook resolves while the previous client is still being destroyed', async () => {
        const app = await start({ stored: storedOf('token-a') });
        const held = Promise.withResolvers<void>();

        app.hold.destroy = held.promise;
        await app.update(storedOf('token-b'));
        await app.reload();
        await settle();
        expect(app.trace).toEqual(['login:1:token-a', 'destroy:1']);

        // neither token carries a send meanwhile; it is a retryable failure of the new channel
        await expect(app.send()).rejects.toMatchObject({ code: 'chat_request' });
        expect(app.fetch.calls).toEqual([]);

        held.resolve();
        await app.channel.settled();
        expect(app.trace).toEqual(['login:1:token-a', 'destroy:1', 'login:2:token-b']);
        await app.send();
        expect(new Headers(app.fetch.calls[0]!.init.headers).get('authorization')).toBe('Bot token-b');
    });

    it('a changed token ends the old client and logs in with the new one', async () => {
        const app = await start({ stored: storedOf('token-a') });

        await app.update(storedOf('token-b'));
        await app.reload();
        await app.channel.settled();

        expect(app.trace).toEqual(['login:1:token-a', 'destroy:1', 'login:2:token-b']);
    });

    it('three saves in a row end with one client logged in, on the last token', async () => {
        const app = await start({ stored: storedOf('token-a') });
        const held = Promise.withResolvers<void>();

        app.hold.destroy = held.promise;

        for (const token of ['token-b', 'token-c', 'token-d']) {
            await app.update(storedOf(token));
            await app.reload();
        }

        held.resolve();
        await app.channel.settled();
        expect(app.trace).toEqual(['login:1:token-a', 'destroy:1', 'login:2:token-d']);
    });

    it('a changed allowlist rebuilds the channel: the next message of the new user starts a run', async () => {
        const app = await start({ stored: storedOf('token-a') });

        await app.deliver(MALLORY, '300000000000000001');
        expect(await app.runs()).toEqual([]);

        await app.update({ settings: { ...SETTINGS, users: [MALLORY] } });
        await app.reload();
        await app.channel.settled();
        await app.deliver(MALLORY, '300000000000000002');
        await app.deliver(ALICE, '300000000000000003');

        expect((await app.runs()).map((run) => run.trigger.invoker?.id)).toEqual([MALLORY]);
    });

    it('a save that bumps the revision with equal values does not reconnect', async () => {
        const app = await start({ stored: storedOf('token-a', { users: [ALICE, MALLORY] }) });
        const before = app.connection().loadedRevision!;

        await app.update({ secrets: { clear: ['token'] } });
        await app.update(storedOf('token-a', {
            // the same policy, written differently
            users: [MALLORY, ALICE],
            channels: [],
            requireMention: true,
        }));
        await app.reload();
        await app.channel.settled();

        expect(app.trace).toEqual(['login:1:token-a']);
        expect(app.connection().loadedRevision).toBe((await app.configs.describe('discord'))!.revision);
        expect(app.connection().loadedRevision).toBeGreaterThan(before);
        app.clients.last().emit(Events.ClientReady, app.clients.last());
        expect(app.module.status()).toBe('connected');
    });

    it('a stored value the channel refuses goes idle and incomplete with the reason; out rejects with connection_not_configured', async () => {
        const app = await start({ stored: storedOf('token-a') });

        await app.update(storedOf('token-a', { roles: ['not-an-id'] }));
        await app.reload();
        await app.channel.settled();

        expect(app.trace).toEqual(['login:1:token-a', 'destroy:1']);
        expect(app.connection().resolved).toMatchObject({ state: 'incomplete', reason: expect.stringContaining('policy.roles') });
        await expect(app.send()).rejects.toBeInstanceOf(ConnectionNotConfiguredError);
        expect(app.lines.join('\n')).not.toContain('not-an-id');

        await app.update(storedOf('token-a', { roles: [ROLE] }));
        await app.reload();
        await app.channel.settled();
        expect(app.trace.at(-1)).toBe('login:2:token-a');
    });

    it('a row deleted goes idle and not_configured, loadedRevision and loadedGeneration undefined', async () => {
        const app = await start({ stored: storedOf('token-a') });

        await app.configs.delete('discord', 'spec');
        await app.reload();
        await app.channel.settled();

        expect(app.trace).toEqual(['login:1:token-a', 'destroy:1']);
        expect(app.connection().resolved.state).toBe('not_configured');
        expect(app.connection().loadedRevision).toBeUndefined();
        expect(app.connection().loadedGeneration).toBeUndefined();
        expect(app.module.status()).toBe('stopped');
    });

    it('an unreadable stored token goes idle and failed', async () => {
        const app = await start({ stored: storedOf('token-a') });
        const { read } = app.configs;

        await app.update(storedOf('token-b'));
        app.configs.read = () => Promise.reject(new DecryptionFailedError());
        await app.reload();
        await app.channel.settled();

        expect(app.trace).toEqual(['login:1:token-a', 'destroy:1']);
        expect(app.connection().resolved).toMatchObject({ state: 'failed', reason: expect.stringContaining('decryption_failed') });
        await expect(app.send()).rejects.toBeInstanceOf(ConnectionNotConfiguredError);

        app.configs.read = read;
        await app.reload();
        await app.channel.settled();
        expect(app.trace.at(-1)).toBe('login:2:token-b');
    });

    it('a token sealed under a key the keyring lacks is failed; after a reset and a save it logs in', async () => {
        const app = await start();
        const foreign = createConnectionConfigStore({
            connectionService: app.container.resolve(AppToken.CONNECTION_SERVICE),
            lockService: app.engine.lockService,
            clock: app.clock,
            keyring: () => createKeyring([{ id: 'removed', key: randomBytes(32) }]),
        });

        await foreign.create('discord', DISCORD_CONNECTION_TYPE, storedOf('token-a'));
        await app.reload();
        expect(app.connection().resolved.state).toBe('failed');

        expect(await app.configs.reset('discord', 'test')).toBe(2);
        await app.reload();
        expect(app.connection()).toMatchObject({ loadedRevision: 2, resolved: { state: 'incomplete' } });
        expect(app.trace).toEqual([]);

        await app.update({ secrets: { set: { token: 'token-b' } } });
        await app.reload();
        await app.channel.settled();
        expect(app.trace).toEqual(['login:1:token-b']);
    });

    it('an env token stays when the store changes the allowlist, also one from a file rotated meanwhile', async () => {
        const dir = mkdtempSync(path.join(tmpdir(), 'chamvi-discord-reload-'));
        const file = path.join(dir, 'token');

        dirs.push(dir);
        writeFileSync(file, 'env-token');

        const app = await start({ moduleEnv: { DISCORD_TOKEN_FILE: file }, stored: { settings: SETTINGS } });

        writeFileSync(file, 'rotated-token');
        await app.update({ settings: { ...SETTINGS, users: [MALLORY] }, secrets: { set: { token: 'stored-token' } } });
        await app.reload();
        await app.channel.settled();

        expect(app.trace).toEqual(['login:1:env-token', 'destroy:1', 'login:2:env-token']);
        expect(app.connection().resolved.values.users).toEqual([MALLORY]);
    });

    it('what would fail a start is incomplete with its reason on a reload, and the app keeps running', async () => {
        const app = await start({ moduleEnv: { DISCORD_TOKEN: SENTINEL_TOKEN }, stored: { settings: SETTINGS } });

        // the application id was the store's: the environment alone is a gap a start refuses
        await app.update({ settings: { guilds: [GUILD] } });
        await app.reload();
        await app.channel.settled();

        expect(app.trace).toEqual([`login:1:${SENTINEL_TOKEN}`, 'destroy:1']);
        expect(app.connection().resolved).toMatchObject({
            state: 'incomplete',
            missing: ['applicationId'],
            reason: expect.stringContaining('DISCORD_APPLICATION_ID'),
        });
        expect(app.connection().loadedRevision).toBe((await app.configs.describe('discord'))!.revision);
        await expect(app.engine.dispatch({
            agent: 'assistant',
            trigger: 'http',
            channel: 'http',
            payload: {},
        })).resolves.toMatchObject({ deduplicated: false });
    });

    it('an unexpected error names its class only and leaves the connection incomplete and idle', async () => {
        const app = await start({ stored: storedOf('token-a') });
        const { read } = app.configs;

        await app.update(storedOf('token-b'));
        app.configs.read = async (name) => {
            const row = await read.call(app.configs, name);

            return row && {
                ...row,
                values: Object.defineProperty({ ...row.values }, 'token', {
                    enumerable: true,
                    get: () => {
                        // the name is settable, so it may quote a value too
                        throw Object.assign(new TypeError(SENTINEL_TOKEN), { name: SENTINEL_TOKEN });
                    },
                }),
            };
        };
        await app.reload();
        await app.channel.settled();

        expect(app.connection().resolved).toMatchObject({
            state: 'incomplete',
            reason: 'The connection could not be loaded: an unexpected error (TypeError).',
        });
        expect(app.channel.current()).toBeUndefined();
        expect(app.lines.join('\n')).not.toContain(SENTINEL_TOKEN);
    });

    it('a class name in a reason is cut', async () => {
        const app = await start({ stored: storedOf('token-a') });
        const { [`${'X'.repeat(500)}Error`]: LongError } = { [`${'X'.repeat(500)}Error`]: class extends Error {} };

        app.state.connect = () => Promise.reject(new LongError!());
        await app.update(storedOf('token-b'));
        await app.reload();
        await app.channel.settled();
        await settle();

        expect(app.connection().resolved.reason).toBe(`The channel could not be started: an unexpected error (${'X'.repeat(64)}).`);
    });

    it('a channel whose start never settles is given up; the next change waits for its shutdown, listed incomplete', async () => {
        const app = await start({ stored: storedOf('token-a') });
        const { connect } = app.state;
        const held = Promise.withResolvers<void>();

        app.state.connect = () => held.promise;
        await app.update(storedOf('token-b'));
        await app.reload();
        await settle();
        app.clock.advance(CHAT_START_TIMEOUT_MS);
        await app.channel.settled();
        await settle();

        expect(app.trace).toEqual(['login:1:token-a', 'destroy:1']);
        expect(app.connection().resolved).toMatchObject({
            state: 'incomplete',
            reason: 'The channel could not be started: an unexpected error (TimeoutError).',
        });

        app.state.connect = connect;
        await app.update(storedOf('token-c'));
        await app.reload();
        await app.channel.settled();
        await settle();
        expect(app.trace).toEqual(['login:1:token-a', 'destroy:1']);
        expect(app.connection().resolved).toMatchObject({
            state: 'incomplete',
            reason: `The channel could not be started: ${CHAT_START_BLOCKED_MESSAGE}`,
        });
        expect(app.connection().wantsRetry?.()).toBe(true);

        // the state backend is back: saving again starts it
        held.resolve();
        await settle();
        await app.update(storedOf('token-c'));
        await app.reload();
        await app.channel.settled();
        expect(app.trace.at(-1)).toBe('login:2:token-c');
        expect(app.connection().resolved.state).toBe('configured');
    });

    it('a failed bot reconnects after a save with equal values, a healthy one does not', async () => {
        const app = await start({ stored: storedOf('token-a') });

        app.clients.last().rejectLogin(Object.assign(new Error('no'), { code: 'DisallowedIntents' }));
        await settle();
        expect(app.module.status()).toBe('failed');

        // the token entered again
        await app.update(storedOf('token-a'));
        await app.reload();
        await app.channel.settled();
        expect(app.trace).toEqual(['login:1:token-a', 'destroy:1', 'login:2:token-a']);
        expect(app.module.status()).toBe('connecting');

        app.clients.last().emit(Events.ClientReady, app.clients.last());
        await app.update(storedOf('token-a'));
        await app.reload();
        await app.channel.settled();
        expect(app.trace).toHaveLength(3);
        expect(app.module.status()).toBe('connected');
    });

    it.each([
        ['a stored bot', {}, storedOf('token-a'), 'token-a'],
        ['a bot set from env, without a row', { DISCORD_TOKEN: 'env-token', DISCORD_APPLICATION_ID: APP_ID }, undefined, 'env-token'],
    ])('saving an untouched form reconnects a failed bot without a restart, never a healthy one: %s', async (_title, moduleEnv, stored, token) => {
        const app = await start({
            moduleEnv,
            ...(stored && { stored }),
            watch: true,
        });

        app.clients.last().emit(Events.ClientReady, app.clients.last());

        const before = await app.saveUnchanged();

        await app.poll();
        expect(before.applying).toBeFalsy();
        expect(app.trace).toEqual([`login:1:${token}`]);

        app.clients.last().emit(Events.ShardDisconnect, { code: 4014 });
        await settle();
        expect(app.module.status()).toBe('failed');
        expect(app.trace).toEqual([`login:1:${token}`, 'destroy:1']);

        // no retry by itself, only the operator's save
        await app.poll();
        expect(app.trace).toHaveLength(2);

        expect((await app.saveUnchanged()).applying).toBe(true);
        await app.poll();
        expect(app.trace).toEqual([`login:1:${token}`, 'destroy:1', `login:2:${token}`]);

        app.clients.last().emit(Events.ClientReady, app.clients.last());
        expect((await app.saveUnchanged()).applying).toBeFalsy();
        await app.poll();
        expect(app.trace).toHaveLength(3);
        expect(app.module.status()).toBe('connected');
    });

    it('saving an untouched form tries a channel again whose start failed', async () => {
        const app = await start({ stored: storedOf('token-a'), watch: true });
        const { connect } = app.state;

        app.state.connect = () => Promise.reject(new Error('refused'));
        await app.update(storedOf('token-b'));
        await app.poll();
        expect(app.connection().resolved.state).toBe('incomplete');

        app.state.connect = connect;
        await app.saveUnchanged();
        await app.poll();
        expect(app.trace.at(-1)).toBe('login:2:token-b');
        expect(app.connection().resolved.state).toBe('configured');
    });

    it('a channel whose start rejects after the hook resolved is idle and incomplete', async () => {
        const app = await start({ stored: storedOf('token-a') });
        const { connect } = app.state;
        let changes = 0;

        app.container.resolveAll(AppToken.CONNECTIONS)[0]!.subscribe(() => {
            changes += 1;
        });
        // the name is settable, so it may quote a value too
        app.state.connect = () => Promise.reject(Object.assign(new Error(`no state for ${SENTINEL_TOKEN}`), { name: SENTINEL_TOKEN }));
        await app.update(storedOf('token-b'));
        await app.reload();
        expect(app.connection().resolved.state).toBe('configured');

        const before = changes;

        await app.channel.settled();
        await settle();

        expect(app.trace).toEqual(['login:1:token-a', 'destroy:1']);
        expect(app.connection().resolved).toMatchObject({
            state: 'incomplete',
            reason: 'The channel could not be started: an unexpected error (Error).',
        });
        expect(changes).toBeGreaterThan(before);
        await expect(app.send()).rejects.toBeInstanceOf(ConnectionNotConfiguredError);
        expect(app.lines.join('\n')).toContain('discord channel start failed');
        expect(app.lines.join('\n')).not.toContain(SENTINEL_TOKEN);

        // the next save tries again, also with the same values
        app.state.connect = connect;
        await app.update({ secrets: { clear: ['token'] } });
        await app.update(storedOf('token-b'));
        await app.reload();
        await app.channel.settled();
        expect(app.trace.at(-1)).toBe('login:2:token-b');
        expect(app.connection().resolved.state).toBe('configured');
    });

    it('rejects when the store read fails and when the signal is aborted, changing nothing', async () => {
        const app = await start({ stored: storedOf('token-a') });
        const before = app.connection();
        const { read } = app.configs;

        await app.update(storedOf('token-b'));
        await expect(app.reload(AbortSignal.abort(new Error('stopped')))).rejects.toThrow('stopped');
        app.configs.read = () => Promise.reject(new Error('database gone'));
        await expect(app.reload()).rejects.toThrow('the read failed');

        const controller = new AbortController();
        const entered = Promise.withResolvers<void>();

        app.configs.read = () => {
            entered.resolve();

            return new Promise(() => {});
        };

        const reloading = app.reload(controller.signal);

        await entered.promise;
        controller.abort(new Error('timed out'));
        await expect(reloading).rejects.toThrow('timed out');
        app.configs.read = read;
        await app.channel.settled();

        expect(app.connection()).toBe(before);
        expect(app.trace).toEqual(['login:1:token-a']);
    });

    it('a module pinned in code is not editable and offers no reload', async () => {
        const app = await start({
            patch: {
                token: SENTINEL_TOKEN,
                applicationId: APP_ID,
                policy: { guilds: [GUILD], users: [ALICE] },
            },
        });

        expect(app.connection().editable).toBe(false);
        expect(app.connection().reload).toBeUndefined();
    });

    it('the handle reports the new status to its subscribers after a reload', async () => {
        const app = await start({ stored: storedOf('token-a') });
        const [handle] = app.container.resolveAll(AppToken.CONNECTIONS);
        const seen: string[] = [];

        app.clients.last().emit(Events.ClientReady, app.clients.last());
        handle!.subscribe(() => {
            seen.push(handle!.status());
        });
        await app.update(storedOf('token-b'));
        await app.reload();
        await app.channel.settled();
        app.clients.last().emit(Events.ClientReady, app.clients.last());

        expect(seen[0]).toBe('disconnected');
        expect(seen.at(-1)).toBe('connected');
        expect(seen).not.toContain('failed');
    });

    it('the token never appears in a log line, a reason or an error of a reload', async () => {
        const app = await start({ stored: storedOf(`old-${SENTINEL_TOKEN}`) });

        await app.update(storedOf(SENTINEL_TOKEN));
        await app.reload();
        await app.channel.settled();
        app.clients.last().rejectLogin(Object.assign(new Error(`invalid ${SENTINEL_TOKEN}`), { code: 'TokenInvalid' }));
        await settle();
        await app.update(storedOf(SENTINEL_TOKEN, { guilds: [SENTINEL_TOKEN] }));
        await app.reload();
        await app.channel.settled();

        const failure = await app.send().catch((error: unknown) => error);

        expect(app.lines.join('\n')).toContain('Discord refused the bot token');
        expect([...app.lines, app.connection().resolved.reason, String(failure)].join('\n')).not.toContain(SENTINEL_TOKEN);
    });

    it('the app\'s watcher applies a save, a change and a delete within one poll', async () => {
        const app = await start({ watch: true });

        await app.create(storedOf('token-a'));
        await app.poll();
        expect(app.trace).toEqual(['login:1:token-a']);

        await app.update(storedOf('token-b'));
        await app.poll();
        expect(app.trace).toEqual(['login:1:token-a', 'destroy:1', 'login:2:token-b']);

        await app.configs.delete('discord', 'spec');
        await app.poll();
        expect(app.trace.at(-1)).toBe('destroy:2');
        expect(app.connection().resolved.state).toBe('not_configured');
    });
});

describe('isDiscordConnectionUnchanged', () => {
    const resolved = (values: Record<string, string | string[] | boolean>, state: 'configured' | 'incomplete' = 'configured') => ({
        name: 'discord',
        values,
        sources: {},
        missing: [],
        state,
    });

    it.each([
        ['equal lists', { users: ['1', '2'] }, { users: ['1', '2'] }, true],
        ['another order', { users: ['1', '2'] }, { users: ['2', '1'] }, true],
        ['an empty and an unset list', { users: [] }, {}, true],
        ['the default mention rule', { requireMention: true }, {}, true],
        ['another item', { users: ['1', '2'] }, { users: ['1', '3'] }, false],
        ['items that join alike', { users: ['1,2'] }, { users: ['1', '2'] }, false],
        ['another token', { token: 'a' }, { token: 'b' }, false],
        ['another application id', { applicationId: '1' }, {}, false],
        ['another mention rule', { requireMention: false }, {}, false],
    ])('%s', (_title, before, after, unchanged) => {
        expect(isDiscordConnectionUnchanged(resolved(before), resolved(after))).toBe(unchanged);
    });

    it('another state is a change', () => {
        expect(isDiscordConnectionUnchanged(resolved({ token: 'a' }), resolved({ token: 'a' }, 'incomplete'))).toBe(false);
    });
});
