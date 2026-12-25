/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { TelegramAdapter } from '@chat-adapter/telegram';
import { InvalidAgentDefinitionError } from '@chamvi/core';
import type { IEngine } from '@chamvi/core';
import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { createTelegramChat } from '@chamvi/chat-telegram';
import type { TelegramChatOptions } from '@chamvi/chat-telegram';
import {
    ACCOUNT,
    APPROVAL_URL,
    SENTINEL_TOKEN,
    USER,
    createFakeBotApi,
    createMemoryState,
    createTelegramFixture,
    settle,
} from '../../utils/telegram.ts';

const engines: IEngine[] = [];

afterEach(async () => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    await Promise.all(engines.map((engine) => engine.stop()));
    engines.length = 0;
});

function optionsOf(patch: Record<string, unknown> = {}): TelegramChatOptions {
    return {
        account: ACCOUNT,
        token: SENTINEL_TOKEN,
        policy: { users: [String(USER)] },
        resolveInvoker: () => undefined,
        state: createMemoryState(),
        approvalUrl: APPROVAL_URL,
        fetch: createFakeBotApi().fetch,
        onError: () => undefined,
        ...patch,
    } as TelegramChatOptions;
}

describe('createTelegramChat', () => {
    it.each<[string, Record<string, unknown>]>([
        ['account', { account: '' }],
        ['account', { account: 'a\0b' }],
        ['token', { token: '' }],
        ['token', { token: 42 }],
        ['state', { state: undefined }],
        ['resolveInvoker', { resolveInvoker: undefined }],
        ['approvalUrl', { approvalUrl: 'https://secret.example' }],
        ['onError', { onError: 'secret' }],
        ['fetch', { fetch: 'secret' }],
        ['clock', { clock: 'secret' }],
        ['lock', { lock: {} }],
        ['lock', { lock: { service: { acquire: () => undefined } } }],
        ['userName', { userName: '' }],
        ['apiUrl', { apiUrl: 'https://user:secret@telegram.example' }],
        ['apiUrl', { apiUrl: 'https://telegram.example/?secret=1' }],
        ['apiUrl', { apiUrl: 'ftp://secret.example' }],
        ['policy', { policy: undefined }],
        ['policy.users', { policy: { users: ['secret'] } }],
        ['policy.chats', { policy: { users: [], chats: ['secret'] } }],
        ['policy.requireMention', { policy: { users: [], requireMention: 'secret' } }],
    ])('refuses a wrong %s, naming the option and never a value (%#)', (option, patch) => {
        let error: unknown;

        try {
            createTelegramChat(optionsOf(patch));
        } catch (thrown) {
            error = thrown;
        }

        expect(error).toBeInstanceOf(InvalidAgentDefinitionError);
        expect((error as Error).message).toMatch(new RegExp(`^createTelegramChat: ${option.replace('.', '\\.')}\\b`));
        expect((error as Error).message).not.toMatch(/secret/i);
    });

    it('refuses options that are not an object', () => {
        expect(() => createTelegramChat(undefined as never)).toThrow('createTelegramChat: options must be an object.');
    });

    it('builds nothing and calls nothing at the factory', async () => {
        const fake = createFakeBotApi();
        const calls: string[] = [];
        const token = vi.fn(async () => SENTINEL_TOKEN);
        const setup = createTelegramChat(optionsOf({
            token, 
            fetch: fake.fetch, 
            state: createMemoryState(calls), 
        }));

        await settle();
        expect(token).not.toHaveBeenCalled();
        expect(fake.calls).toEqual([]);
        expect(calls).toEqual([]);
        expect(setup.status()).toBe('stopped');
        expect(setup.channel.name).toBe('chat');
        expect(createTelegramChat(optionsOf({ name: 'telegram' })).channel.name).toBe('telegram');
    });

    it('reads no TELEGRAM_* variable of the adapter and never calls its initialize', async () => {
        vi.stubEnv('TELEGRAM_BOT_TOKEN', 'sentinel-env-token');
        vi.stubEnv('TELEGRAM_API_BASE_URL', 'https://sentinel.invalid');
        vi.stubEnv('TELEGRAM_ALLOWED_USER_IDS', 'not-an-id');

        const reads: string[] = [];
        const { env } = process;

        process.env = new Proxy(env, {
            get(target, key, receiver) {
                reads.push(String(key));

                return Reflect.get(target, key, receiver);
            },
        });

        const initialize = vi.spyOn(TelegramAdapter.prototype, 'initialize');

        try {
            const value = createTelegramFixture();

            engines.push(value.engine);
            await value.start();
            expect(value.setup.status()).toBe('connected');
        } finally {
            process.env = env;
        }

        expect(reads.filter((key) => key.startsWith('TELEGRAM_'))).toEqual([]);
        expect(initialize).not.toHaveBeenCalled();
    });

    it('the adapter itself cannot reach Telegram', async () => {
        const global = vi.spyOn(globalThis, 'fetch');
        const { ingress } = createTelegramChat(optionsOf());

        await expect(ingress.postMessage(`telegram:${USER}`, { raw: 'hi' })).rejects.toThrow();
        expect(global).not.toHaveBeenCalled();
    });

    it('status() follows the connection and onStatusChange tells each change', async () => {
        const seen: string[] = [];
        const value = createTelegramFixture({
            patch: {
                onStatusChange: () => {
                    seen.push(value.setup.status());
                },
            },
        });

        engines.push(value.engine);
        await value.start();
        value.fake.fail('getUpdates', 401);
        await settle();
        expect(value.setup.status()).toBe('failed');
        await value.engine.stop();
        expect(seen).toEqual(['connecting', 'connected', 'failed', 'stopped']);
    });

    it('a second replica on the same store is held-elsewhere', async () => {
        const value = createTelegramFixture();
        const other = createTelegramFixture({ fake: value.fake, replicaOf: value.engine });

        engines.push(value.engine, other.engine);
        await value.start();
        await other.start();
        expect([value.setup.status(), other.setup.status()]).toEqual(['connected', 'held-elsewhere']);
    });
});
