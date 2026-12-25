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
    ConnectionConfigService,
    ConnectionNotConfiguredError,
    DecryptionFailedError,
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
import { CHAT_START_BLOCKED_MESSAGE, CHAT_START_TIMEOUT_MS, CHAT_STOP_TIMEOUT_MS } from '@chamvi/chat';
import type { IReloadableChatChannel } from '@chamvi/chat';
import { TELEGRAM_POLL_LOCK_PREFIX, TELEGRAM_SHUTDOWN_TIMEOUT_MS } from '@chamvi/chat-telegram';
import { TELEGRAM_CONNECTION_TYPE, telegramModule } from '@chamvi/chat-telegram/module';
import type { TelegramModuleOptions } from '@chamvi/chat-telegram/module';
import { ControllableClock, textModel } from '@chamvi/test-kit';
import { isTelegramConnectionUnchanged } from '../../../src/module/reload.ts';
import {
    BOT,
    GROUP,
    OTHER_USER,
    SENTINEL_TOKEN,
    USER,
    createFakeBots,
    createMemoryState,
    settle,
    telegramMessage,
    telegramUpdate,
} from '../../utils/telegram.ts';

const TOKEN_A = '123456:token-a';
const TOKEN_B = '123456:token-b';
const TOKEN_C = '123456:token-c';
const TOKEN_D = '123456:token-d';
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
    patch?: Partial<TelegramModuleOptions>;
    /** Saved before the start. */
    stored?: ConnectionConfigUpdate;
    /** Runs the app's connections watcher. */
    watch?: boolean;
};

/** The app with one Telegram module over fake Bot APIs, polling once it resolves. */
async function start(input: StartInput = {}) {
    const clock = new ControllableClock(new Date('2026-12-24T09:00:00Z'));
    const lines: string[] = [];
    const bots = createFakeBots();
    const state = createMemoryState();
    const module = telegramModule({
        env: input.moduleEnv ?? {},
        resolveInvoker: (identity) => ({
            id: identity.author,
            kind: 'telegram',
            bindings: [],
        }),
        state,
        approvalUrl: (ref) => `https://chamvi.example/ui/approvals?run=${ref.runId}`,
        fetch: bots.fetch,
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
                        await container.resolve(AppToken.CONNECTION_CONFIGS).create('telegram', TELEGRAM_CONNECTION_TYPE, input.stored);
                    }
                },
            },
            engineModule(),
            ...(input.watch ? [connectionsModule(), componentsModule()] : []),
            module,
        ],
    });

    harnesses.push(harness);
    await settle();

    const { container } = harness;
    const engine = container.resolve(AppToken.ENGINE);
    const configs = container.resolve(AppToken.CONNECTION_CONFIGS);
    const channel = engine.getChannel('telegram') as IReloadableChatChannel;
    const connection = () => container.resolveAll(AppToken.CONNECTION_TYPES)[0]!.connections()[0]!;
    const service = new ConnectionConfigService({
        types: () => container.resolveAll(AppToken.CONNECTION_TYPES),
        configs,
        connectionService: container.resolve(AppToken.CONNECTION_SERVICE),
        clock,
    });
    const settled = async () => {
        await channel.settled();
        await settle();
    };
    /** Calls the hook only, as the watcher does. */
    const callReload = (signal = new AbortController().signal) => connection().reload!(signal);
    let updateId = 500;

    return {
        container,
        clock,
        lines,
        bots,
        trace: bots.trace,
        state,
        module,
        engine,
        configs,
        channel,
        connection,
        callReload,
        settled,
        create: (update: ConnectionConfigUpdate) => configs.create('telegram', TELEGRAM_CONNECTION_TYPE, update),
        update: (update: ConnectionConfigUpdate) => configs.update('telegram', update),
        /** The Save button on an untouched form: the settings as they are, no secret. */
        saveUnchanged: async () => {
            const stored = await configs.describe('telegram');

            return service.save('telegram', {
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
            await settled();
        },
        /** The hook, the transition it began and the first polls after it. */
        reload: async () => {
            await callReload();
            await settled();
        },
        send: () => channel.out!({
            kind: 'message',
            key: 'k1',
            body: 'Hello',
            agent: 'assistant',
            runId: 'r1',
        } as ChannelMessage, module.to({ adapter: 'telegram', threadId: `telegram:${USER}` }), { signal: new AbortController().signal } as ChannelSendOptions),
        /** Delivers a private message of `user` to the bot as `token` sees it. */
        deliver: async (token: string, user: number) => {
            updateId += 1;
            bots.of(token).deliver(telegramUpdate(updateId, telegramMessage({
                message_id: updateId,
                chat: { id: user, type: 'private' },
                from: {
                    id: user,
                    is_bot: false,
                    first_name: 'Ada',
                },
            })));
            await settle();
            await engine.idle();
            await settle();
        },
        invokers: async () => (await engine.runService.find({})).data.map((run) => run.trigger.invoker?.id),
    };
}

const SETTINGS = { users: [String(USER)] };

function storedOf(token: string, settings: Record<string, unknown> = {}): ConnectionConfigUpdate {
    return { settings: { ...SETTINGS, ...settings }, secrets: { set: { token } } };
}

describe('a stored Telegram connection changed while the app runs', () => {
    it('a connection not configured at the start polls after its first save', async () => {
        const app = await start();

        expect(app.connection().resolved.state).toBe('not_configured');
        await app.create(storedOf(TOKEN_A));
        await app.reload();

        const view = await app.configs.describe('telegram');

        expect(app.trace).toEqual([`getMe:${TOKEN_A}`]);
        expect(app.module.status()).toBe('connected');
        expect(app.engine.getChannel('telegram')).toBe(app.channel);
        expect(app.connection()).toMatchObject({
            editable: true,
            deletable: false,
            loadedRevision: view!.revision,
            loadedGeneration: view!.generation,
            resolved: { state: 'configured' },
            test: expect.any(Function),
            reload: expect.any(Function),
        });

        await app.deliver(TOKEN_A, USER);
        expect(await app.invokers()).toEqual([String(USER)]);
        await app.send();
        expect(app.bots.of(TOKEN_A).sent).toHaveLength(1);
    });

    it('the hook resolves without the clock moving, while the previous poll is still being closed', async () => {
        const app = await start({ stored: storedOf(TOKEN_A) });

        // a getUpdates that ignores its abort
        app.bots.hold = Promise.withResolvers<void>().promise;
        await app.update(storedOf(TOKEN_B));
        await app.callReload();
        await settle();
        expect(app.trace).toEqual([`getMe:${TOKEN_A}`, `end:${TOKEN_A}`]);

        // neither token carries a send meanwhile; it is a retryable failure of the new channel
        await expect(app.send()).rejects.toMatchObject({ code: 'chat_request' });

        app.clock.advance(TELEGRAM_SHUTDOWN_TIMEOUT_MS - 1);
        await settle();
        expect(app.trace).toHaveLength(2);

        app.clock.advance(1);
        await app.settled();
        expect(app.trace).toEqual([`getMe:${TOKEN_A}`, `end:${TOKEN_A}`, `getMe:${TOKEN_B}`]);
        expect(app.module.status()).toBe('connected');
        await app.send();
        expect([app.bots.of(TOKEN_A).sent.length, app.bots.of(TOKEN_B).sent.length]).toEqual([0, 1]);

        delete app.bots.hold;
    });

    it('a changed token ends the old poll and starts one with the new token, which goes on from the offset', async () => {
        const app = await start({ stored: storedOf(TOKEN_A) });

        await app.deliver(TOKEN_A, USER);
        await app.update(storedOf(TOKEN_B));
        await app.reload();
        await app.deliver(TOKEN_B, USER);

        expect(app.trace).toEqual([`getMe:${TOKEN_A}`, `end:${TOKEN_A}`, `getMe:${TOKEN_B}`]);
        expect(app.bots.of(TOKEN_B).callsOf('getUpdates')[0]!.payload).toMatchObject({ offset: 502 });
        expect(await app.invokers()).toHaveLength(2);
    });

    it('three saves in a row end with one poll, on the last token', async () => {
        const app = await start({ stored: storedOf(TOKEN_A) });
        const held = Promise.withResolvers<void>();

        app.bots.hold = held.promise;

        for (const token of [TOKEN_B, TOKEN_C, TOKEN_D]) {
            await app.update(storedOf(token));
            await app.callReload();
        }

        held.resolve();
        await app.settled();
        expect(app.trace).toEqual([`getMe:${TOKEN_A}`, `end:${TOKEN_A}`, `getMe:${TOKEN_D}`]);
        expect(app.module.status()).toBe('connected');
    });

    it('a changed allowlist applies to the next message', async () => {
        const app = await start({ stored: storedOf(TOKEN_A) });

        await app.deliver(TOKEN_A, OTHER_USER);
        expect(await app.invokers()).toEqual([]);

        await app.update({ settings: { users: [String(OTHER_USER)] } });
        await app.reload();
        await app.deliver(TOKEN_A, OTHER_USER);
        await app.deliver(TOKEN_A, USER);

        expect(await app.invokers()).toEqual([String(OTHER_USER)]);
    });

    it('a save that bumps the revision with equal values does not reconnect', async () => {
        const app = await start({ stored: storedOf(TOKEN_A, { users: [String(USER), String(OTHER_USER)] }) });
        const before = app.connection().loadedRevision!;
        const chat = app.channel.current();
        const seen: string[] = [];
        const locks = app.container.resolve(AppToken.LOCK_SERVICE);

        app.container.resolveAll(AppToken.CONNECTIONS)[0]!.subscribe(() => {
            seen.push(app.module.status());
        });
        await app.update({ secrets: { clear: ['token'] } });
        // the same values, written differently
        await app.update(storedOf(`${TOKEN_A}\n`, {
            users: [String(OTHER_USER), String(USER)],
            chats: [],
            requireMention: true,
        }));
        await app.reload();

        expect(app.trace).toEqual([`getMe:${TOKEN_A}`]);
        expect(app.channel.current()).toBe(chat);
        expect(app.connection().loadedRevision).toBe((await app.configs.describe('telegram'))!.revision);
        expect(app.connection().loadedRevision).toBeGreaterThan(before);
        expect(new Set(seen)).toEqual(new Set(['connected']));
        await expect(locks.acquire(`${TELEGRAM_POLL_LOCK_PREFIX}${BOT.id}`, 'spec', 1000)).resolves.toBeUndefined();
    });

    it('a reconnect releases the poll lock before the new chat asks for it', async () => {
        const app = await start({ stored: storedOf(TOKEN_A) });
        const [handle] = app.container.resolveAll(AppToken.CONNECTIONS);
        const seen: string[] = [];

        handle!.subscribe(() => {
            seen.push(handle!.status());
        });
        await app.update(storedOf(TOKEN_B));
        await app.reload();

        expect(seen[0]).toBe('disconnected');
        expect(seen).toContain('connecting');
        expect(seen.at(-1)).toBe('connected');
        expect(seen).not.toContain('held_elsewhere');
        expect(seen).not.toContain('failed');
    });

    it('a stored value the chat refuses goes idle and incomplete with the reason; out rejects with connection_not_configured', async () => {
        const app = await start({ stored: storedOf(TOKEN_A) });

        await app.update(storedOf(TOKEN_A, { chats: ['not-an-id'] }));
        await app.reload();

        expect(app.trace).toEqual([`getMe:${TOKEN_A}`, `end:${TOKEN_A}`]);
        expect(app.connection().resolved).toMatchObject({ state: 'incomplete', reason: expect.stringContaining('policy.chats') });
        expect(app.module.status()).toBe('stopped');
        await expect(app.send()).rejects.toBeInstanceOf(ConnectionNotConfiguredError);
        expect(app.lines.join('\n')).not.toContain('not-an-id');

        await app.update(storedOf(TOKEN_A, { chats: [String(GROUP)] }));
        await app.reload();
        expect(app.trace).toEqual([`getMe:${TOKEN_A}`, `end:${TOKEN_A}`, `getMe:${TOKEN_A}`]);
        expect(app.connection().resolved.state).toBe('configured');
    });

    it('a row deleted goes idle and not_configured, loadedRevision and loadedGeneration undefined', async () => {
        const app = await start({ stored: storedOf(TOKEN_A) });

        await app.configs.delete('telegram', 'spec');
        await app.reload();

        expect(app.trace).toEqual([`getMe:${TOKEN_A}`, `end:${TOKEN_A}`]);
        expect(app.connection().resolved.state).toBe('not_configured');
        expect(app.connection().loadedRevision).toBeUndefined();
        expect(app.connection().loadedGeneration).toBeUndefined();
        expect(app.module.status()).toBe('stopped');
    });

    it('an unreadable stored token goes idle and failed', async () => {
        const app = await start({ stored: storedOf(TOKEN_A) });
        const { read } = app.configs;

        await app.update(storedOf(TOKEN_B));
        app.configs.read = () => Promise.reject(new DecryptionFailedError());
        await app.reload();

        expect(app.trace).toEqual([`getMe:${TOKEN_A}`, `end:${TOKEN_A}`]);
        expect(app.connection().resolved).toMatchObject({ state: 'failed', reason: expect.stringContaining('decryption_failed') });
        await expect(app.send()).rejects.toBeInstanceOf(ConnectionNotConfiguredError);

        app.configs.read = read;
        await app.reload();
        expect(app.trace.at(-1)).toBe(`getMe:${TOKEN_B}`);
    });

    it('an env token stays when the store changes, also one from a file rotated meanwhile', async () => {
        const dir = mkdtempSync(path.join(tmpdir(), 'chamvi-telegram-reload-'));
        const file = path.join(dir, 'token');

        dirs.push(dir);
        writeFileSync(file, `${TOKEN_A}\n`);

        const app = await start({ moduleEnv: { TELEGRAM_TOKEN_FILE: file }, stored: { settings: SETTINGS } });

        writeFileSync(file, `${TOKEN_B}\n`);
        await app.update(storedOf(TOKEN_C, { users: [String(OTHER_USER)] }));
        await app.reload();

        expect(app.trace).toEqual([`getMe:${TOKEN_A}`, `end:${TOKEN_A}`, `getMe:${TOKEN_A}`]);
        expect(app.connection().resolved.values.users).toEqual([String(OTHER_USER)]);

        // a stored token behind the env one is no change
        await app.update(storedOf(TOKEN_D, { users: [String(OTHER_USER)] }));
        await app.reload();
        expect(app.trace).toHaveLength(3);
    });

    it('what would fail a start is incomplete with its reason on a reload, and the app keeps running', async () => {
        const app = await start({ moduleEnv: { TELEGRAM_USERS: String(USER) }, stored: { secrets: { set: { token: TOKEN_A } } } });

        // the environment alone is a gap a start refuses
        await app.update({ secrets: { clear: ['token'] } });
        await app.reload();

        expect(app.trace).toEqual([`getMe:${TOKEN_A}`, `end:${TOKEN_A}`]);
        expect(app.connection().resolved).toMatchObject({
            state: 'incomplete',
            missing: ['token'],
            reason: expect.stringContaining('TELEGRAM_TOKEN'),
        });
        expect(app.connection().loadedRevision).toBe((await app.configs.describe('telegram'))!.revision);
        await expect(app.engine.dispatch({
            agent: 'assistant',
            trigger: 'http',
            channel: 'http',
            payload: {},
        })).resolves.toMatchObject({ deduplicated: false });
    });

    it('an unexpected error names its class only and leaves the connection incomplete and idle', async () => {
        const app = await start({ stored: storedOf(TOKEN_A) });
        const { read } = app.configs;

        await app.update(storedOf(TOKEN_B));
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

        expect(app.connection().resolved).toMatchObject({
            state: 'incomplete',
            reason: 'The connection could not be loaded: an unexpected error (TypeError).',
        });
        expect(app.channel.current()).toBeUndefined();
        expect(app.lines.join('\n')).not.toContain(SENTINEL_TOKEN);
    });

    it('a class name in a reason is cut', async () => {
        const app = await start({ stored: storedOf(TOKEN_A) });
        const { [`${'X'.repeat(500)}Error`]: LongError } = { [`${'X'.repeat(500)}Error`]: class extends Error {} };

        app.state.connect = () => Promise.reject(new LongError!());
        await app.update(storedOf(TOKEN_B));
        await app.reload();

        expect(app.connection().resolved.reason).toBe(`The channel could not be started: an unexpected error (${'X'.repeat(64)}).`);
    });

    it('a channel whose start never settles is given up; the next change waits for its shutdown, listed incomplete', async () => {
        const app = await start({ stored: storedOf(TOKEN_A) });
        const { connect } = app.state;
        const held = Promise.withResolvers<void>();

        app.state.connect = () => held.promise;
        await app.update(storedOf(TOKEN_B));
        await app.callReload();
        await settle();
        app.clock.advance(CHAT_START_TIMEOUT_MS);
        await app.settled();

        expect(app.trace).toEqual([`getMe:${TOKEN_A}`, `end:${TOKEN_A}`]);
        expect(app.connection().resolved).toMatchObject({
            state: 'incomplete',
            reason: 'The channel could not be started: an unexpected error (TimeoutError).',
        });

        app.state.connect = connect;
        await app.update(storedOf(TOKEN_C));
        await app.reload();
        expect(app.trace).toHaveLength(2);
        expect(app.connection().resolved).toMatchObject({
            state: 'incomplete',
            reason: `The channel could not be started: ${CHAT_START_BLOCKED_MESSAGE}`,
        });
        expect(app.connection().wantsRetry?.()).toBe(true);

        // the state backend is back: saving again starts it
        held.resolve();
        await settle();
        await app.update(storedOf(TOKEN_C));
        await app.reload();
        expect(app.trace.at(-1)).toBe(`getMe:${TOKEN_C}`);
        expect(app.connection().resolved.state).toBe('configured');
    });

    it('a channel whose start rejects after the hook resolved is idle and incomplete', async () => {
        const app = await start({ stored: storedOf(TOKEN_A) });
        const { connect } = app.state;
        let changes = 0;

        app.container.resolveAll(AppToken.CONNECTIONS)[0]!.subscribe(() => {
            changes += 1;
        });
        // the name is settable, so it may quote a value too
        app.state.connect = () => Promise.reject(Object.assign(new TypeError(`no state for ${SENTINEL_TOKEN}`), { name: SENTINEL_TOKEN }));
        await app.update(storedOf(TOKEN_B));
        await app.callReload();
        expect(app.connection().resolved.state).toBe('configured');

        const before = changes;

        await app.settled();

        expect(app.trace).toEqual([`getMe:${TOKEN_A}`, `end:${TOKEN_A}`]);
        expect(app.connection().resolved).toMatchObject({
            state: 'incomplete',
            reason: 'The channel could not be started: an unexpected error (TypeError).',
        });
        expect(changes).toBeGreaterThan(before);
        await expect(app.send()).rejects.toBeInstanceOf(ConnectionNotConfiguredError);
        expect(app.lines.join('\n')).toContain('telegram channel start failed');
        expect(app.lines.join('\n')).not.toContain(SENTINEL_TOKEN);

        // the next save tries again, also with the same values
        app.state.connect = connect;
        await app.update(storedOf(TOKEN_B));
        await app.reload();
        expect(app.trace.at(-1)).toBe(`getMe:${TOKEN_B}`);
        expect(app.connection().resolved.state).toBe('configured');
    });

    it.each([
        ['a stored bot', {}, storedOf(TOKEN_A)],
        ['a bot set from env, without a row', { TELEGRAM_TOKEN: TOKEN_A }, undefined],
    ])('saving an untouched form polls again after the bot failed, never while it is healthy: %s', async (_title, moduleEnv, stored) => {
        const app = await start({
            moduleEnv,
            ...(stored && { stored }),
            watch: true,
        });

        expect(app.connection().wantsRetry?.()).toBe(false);
        expect((await app.saveUnchanged()).applying).toBeFalsy();
        await app.poll();
        expect(app.trace).toEqual([`getMe:${TOKEN_A}`]);

        app.bots.of(TOKEN_A).fail('getUpdates', 401);
        await settle();
        expect(app.module.status()).toBe('failed');
        expect(app.connection().wantsRetry?.()).toBe(true);

        // no retry by itself, only the operator's save
        await app.poll();
        expect(app.trace).toHaveLength(1);

        expect((await app.saveUnchanged()).applying).toBe(true);
        await app.poll();
        expect(app.trace).toEqual([`getMe:${TOKEN_A}`, `getMe:${TOKEN_A}`]);
        expect(app.module.status()).toBe('connected');

        expect((await app.saveUnchanged()).applying).toBeFalsy();
        await app.poll();
        expect(app.trace).toHaveLength(2);
    });

    it('a 404 of the poll is failed and stays so until a save', async () => {
        const app = await start({ stored: storedOf(TOKEN_A) });

        app.bots.of(TOKEN_A).fail('getUpdates', 404);
        await settle();
        app.clock.advance(3_600_000);
        await settle();
        expect(app.module.status()).toBe('failed');
        expect(app.connection().wantsRetry?.()).toBe(true);
        expect(app.trace).toEqual([`getMe:${TOKEN_A}`]);

        await app.update(storedOf(TOKEN_A));
        await app.reload();
        expect(app.module.status()).toBe('connected');
        expect(app.trace).toHaveLength(2);
    });

    it('a message whose accept the reload interrupted comes again to the new chat', async () => {
        let calls = 0;
        const app = await start({
            stored: storedOf(TOKEN_A),
            patch: {
                resolveInvoker: (identity) => {
                    calls += 1;

                    return calls === 1 ?
                        Promise.withResolvers<undefined>().promise :
                        {
                            id: identity.author,
                            kind: 'telegram',
                            bindings: [],
                        };
                },
            },
        });

        await app.deliver(TOKEN_A, USER);
        expect(calls).toBe(1);

        await app.update(storedOf(TOKEN_A, { users: [String(USER), String(OTHER_USER)] }));
        await app.callReload();
        await settle();
        // one bound after the other: the poll's, then the one on the messages being accepted
        app.clock.advance(TELEGRAM_SHUTDOWN_TIMEOUT_MS);
        await settle();
        app.clock.advance(CHAT_STOP_TIMEOUT_MS);
        await app.settled();
        await app.engine.idle();

        expect(calls).toBe(2);
        expect(await app.invokers()).toEqual([String(USER)]);
    });

    it('a bot that is only disconnected is left to its own retry', async () => {
        const app = await start({ stored: storedOf(TOKEN_A) });

        app.bots.of(TOKEN_A).fail('getUpdates', 502);
        await settle();
        expect(app.module.status()).toBe('disconnected');

        await app.update(storedOf(TOKEN_A));
        await app.reload();
        expect(app.trace).toEqual([`getMe:${TOKEN_A}`]);
        expect(app.connection().wantsRetry?.()).toBe(false);
    });

    it('saving an untouched form tries a channel again whose start failed', async () => {
        const app = await start({ stored: storedOf(TOKEN_A), watch: true });
        const { connect } = app.state;

        app.state.connect = () => Promise.reject(new TypeError('refused'));
        await app.update(storedOf(TOKEN_B));
        await app.poll();
        expect(app.connection().resolved.state).toBe('incomplete');

        app.state.connect = connect;
        await app.saveUnchanged();
        await app.poll();
        expect(app.trace.at(-1)).toBe(`getMe:${TOKEN_B}`);
        expect(app.connection().resolved.state).toBe('configured');
    });

    it('rejects when the store read fails and when the signal is aborted, changing nothing', async () => {
        const app = await start({ stored: storedOf(TOKEN_A) });
        const before = app.connection();
        const { read } = app.configs;

        await app.update(storedOf(TOKEN_B));
        await expect(app.callReload(AbortSignal.abort(new Error('stopped')))).rejects.toThrow('stopped');
        app.configs.read = () => Promise.reject(new Error('database gone'));
        await expect(app.callReload()).rejects.toThrow('the read failed');

        const controller = new AbortController();
        const entered = Promise.withResolvers<void>();

        app.configs.read = () => {
            entered.resolve();

            return new Promise(() => {});
        };

        const reloading = app.callReload(controller.signal);

        await entered.promise;
        controller.abort(new Error('timed out'));
        await expect(reloading).rejects.toThrow('timed out');
        app.configs.read = read;
        await app.settled();

        expect(app.connection()).toBe(before);
        expect(app.trace).toEqual([`getMe:${TOKEN_A}`]);
    });

    it('a module pinned in code is not editable and offers no reload', async () => {
        const app = await start({ patch: { token: SENTINEL_TOKEN, policy: { users: [String(USER)] } } });

        expect(app.connection().editable).toBe(false);
        expect(app.connection().reload).toBeUndefined();
    });

    it('the token never appears in a log line, a reason or an error of a reload', async () => {
        const app = await start({ stored: storedOf(TOKEN_A) });

        app.bots.of(SENTINEL_TOKEN).fail('getMe', 401, { description: `bad ${SENTINEL_TOKEN}` });
        await app.update(storedOf(SENTINEL_TOKEN));
        await app.reload();
        expect(app.module.status()).toBe('failed');
        expect(app.lines.join('\n')).toContain('Telegram refused the bot token');

        await app.update(storedOf(`malformed ${SENTINEL_TOKEN}`));
        await app.reload();
        expect(app.module.status()).toBe('failed');

        await app.update(storedOf(SENTINEL_TOKEN, { users: [SENTINEL_TOKEN] }));
        await app.reload();

        const failure = await app.send().catch((error: unknown) => error);

        expect(app.connection().resolved.state).toBe('incomplete');
        expect([...app.lines, app.connection().resolved.reason, String(failure)].join('\n')).not.toContain(SENTINEL_TOKEN);
    });

    it('the app\'s watcher applies a save, a change and a delete within one poll', async () => {
        const app = await start({ watch: true });

        await app.create(storedOf(TOKEN_A));
        await app.poll();
        expect(app.trace).toEqual([`getMe:${TOKEN_A}`]);

        await app.update(storedOf(TOKEN_B));
        await app.poll();
        expect(app.trace).toEqual([`getMe:${TOKEN_A}`, `end:${TOKEN_A}`, `getMe:${TOKEN_B}`]);

        await app.configs.delete('telegram', 'spec');
        await app.poll();
        expect(app.trace.at(-1)).toBe(`end:${TOKEN_B}`);
        expect(app.connection().resolved.state).toBe('not_configured');
    });
});

describe('isTelegramConnectionUnchanged', () => {
    const resolved = (values: Record<string, string | string[] | boolean>, state: 'configured' | 'incomplete' = 'configured') => ({
        name: 'telegram',
        values,
        sources: {},
        missing: [],
        state,
    });

    it.each([
        ['equal lists', { users: ['1', '2'] }, { users: ['1', '2'] }, true],
        ['another order', { users: ['1', '2'] }, { users: ['2', '1'] }, true],
        ['an empty and an unset list', { chats: [] }, {}, true],
        ['the default mention rule', { requireMention: true }, {}, true],
        ['another user', { users: ['1', '2'] }, { users: ['1', '3'] }, false],
        ['another chat', { chats: ['-1'] }, {}, false],
        ['items that join alike', { users: ['1,2'] }, { users: ['1', '2'] }, false],
        ['another token', { token: 'a' }, { token: 'b' }, false],
        ['another mention rule', { requireMention: false }, {}, false],
    ])('%s', (_title, before, after, unchanged) => {
        expect(isTelegramConnectionUnchanged(resolved(before), resolved(after))).toBe(unchanged);
    });

    it('another state is a change', () => {
        expect(isTelegramConnectionUnchanged(resolved({ token: 'a' }), resolved({ token: 'a' }, 'incomplete'))).toBe(false);
    });
});
