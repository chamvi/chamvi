/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

// Characterization of the external boundary, against the real npm packages
// @chat-adapter/telegram and chat. Tests prefixed "native:" record upstream
// behaviour as it is, limitations included: chamvi parses and encodes with an
// adapter that is never initialized, and never lets it call Telegram.

import { readFileSync } from 'node:fs';
import { findPackageJSON } from 'node:module';
import { createTelegramAdapter } from '@chat-adapter/telegram';
import type { TelegramAdapter, TelegramAdapterConfig, TelegramMessage } from '@chat-adapter/telegram';
import type { ChatInstance, Logger } from 'chat';
import { Message } from 'chat';
import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { chatAddress } from '@chamvi/chat';
import { TELEGRAM_ADAPTER_NAME, TELEGRAM_API_URL } from '@chamvi/chat-telegram';
import {
    BOT,
    GROUP,
    OTHER_USER,
    SENTINEL_TOKEN,
    USER,
    createFakeBotApi,
    telegramMessage,
} from '../../utils/telegram.ts';
import type { FakeBotApi } from '../../utils/telegram.ts';

const ENV = {
    TELEGRAM_BOT_TOKEN: 'sentinel-env-token',
    TELEGRAM_API_BASE_URL: 'https://sentinel.invalid',
    TELEGRAM_WEBHOOK_SECRET_TOKEN: 'sentinel-env-secret',
    TELEGRAM_ALLOW_UNVERIFIED_WEBHOOKS: 'true',
    TELEGRAM_MENTION_ON_REPLY: 'true',
    TELEGRAM_ALLOWED_USER_IDS: '999',
    TELEGRAM_BOT_USERNAME: 'sentinel_env_bot',
} as const;

const TOKEN_REFUSED = 'the adapter gets no token';

const originalEnv = process.env;

let fetchCalls: string[];

function silentLogger(entries: string[] = []): Logger {
    const log = (message: string) => {
        entries.push(message);
    };

    return {
        child: () => silentLogger(entries),
        debug: log,
        info: log,
        warn: log,
        error: log,
    };
}

/** The configuration chamvi builds the adapter with: every env-backed option given, a token that always rejects. */
function explicitConfig(patch: TelegramAdapterConfig = {}): TelegramAdapterConfig {
    return {
        botToken: () => Promise.reject(new Error(TOKEN_REFUSED)),
        apiUrl: TELEGRAM_API_URL,
        mode: 'webhook',
        secretToken: 'a-random-secret',
        allowUnverifiedWebhooks: false,
        mentionOnReply: false,
        allowedUserIds: [],
        persistThreadHistory: false,
        userName: 'chamvi',
        logger: silentLogger(),
        ...patch,
    };
}

function createAdapter(patch: TelegramAdapterConfig = {}): TelegramAdapter {
    return createTelegramAdapter(explicitConfig(patch));
}

/** Replaces process.env by one that records every variable read, asked for or listed (`*`) from now on. */
function recordEnvReads(): string[] {
    const list: string[] = [];
    const record = (key: string | symbol) => {
        if (typeof key !== 'string' || list.includes(key)) {
            return;
        }

        list.push(key);
    };

    process.env = new Proxy({ ...originalEnv, ...ENV }, {
        get(target, key, receiver) {
            record(key);

            return Reflect.get(target, key, receiver);
        },
        has(target, key) {
            record(key);

            return Reflect.has(target, key);
        },
        ownKeys(target) {
            record('*');

            return Reflect.ownKeys(target);
        },
    });

    return list;
}

/** A real adapter with a static token whose global fetch is the fake Bot API. */
function createCallingAdapter(patch: TelegramAdapterConfig = {}): { adapter: TelegramAdapter; fake: FakeBotApi } {
    const fake = createFakeBotApi();

    vi.stubGlobal('fetch', fake.fetch);

    return { adapter: createAdapter({ botToken: SENTINEL_TOKEN, ...patch }), fake };
}

beforeEach(() => {
    fetchCalls = [];
    vi.stubGlobal('fetch', async () => {
        fetchCalls.push('fetch');

        throw new Error('no network in this test');
    });
});

afterEach(() => {
    process.env = originalEnv;
    vi.unstubAllGlobals();
    expect(fetchCalls).toEqual([]);
});

describe('@chat-adapter/telegram packaging', () => {
    it('native: the installed adapter is exactly 4.49.0', () => {
        const manifest = JSON.parse(readFileSync(findPackageJSON('@chat-adapter/telegram', import.meta.url)!, 'utf8'));

        expect(manifest.version).toBe('4.49.0');
    });

    it('native: the adapter resolves the same chat copy as the workspace', () => {
        const adapterPackage = findPackageJSON('@chat-adapter/telegram', import.meta.url);

        expect(findPackageJSON('chat', adapterPackage!)).toBe(findPackageJSON('chat', import.meta.url));
        expect(createAdapter().parseMessage(telegramMessage())).toBeInstanceOf(Message);
    });

    it('native: the adapter is named telegram', () => {
        expect(createAdapter().name).toBe(TELEGRAM_ADAPTER_NAME);
    });
});

describe('@chat-adapter/telegram explicit options', () => {
    it('native: the constructor reads env vars for options left undefined', () => {
        const reads = recordEnvReads();
        const adapter = createTelegramAdapter();

        expect(reads.sort()).toEqual(Object.keys(ENV).sort());
        expect(adapter.userName).toBe(ENV.TELEGRAM_BOT_USERNAME);
    });

    it('native: an adapter with every option explicit reads no env var at all', async () => {
        const reads = recordEnvReads();
        const adapter = createAdapter();

        const { threadId } = adapter.parseMessage(telegramMessage());

        adapter.isDM(adapter.encodeThreadId(adapter.decodeThreadId(threadId)));
        adapter.channelIdFromThreadId(threadId);
        await adapter.initialize({} as ChatInstance);
        await adapter.postMessage(threadId, { raw: 'hi' }).catch(() => undefined);

        expect(reads).toEqual([]);
        expect(adapter.userName).toBe('chamvi');
    });

    it('native: initialize() calls getMe also in webhook mode', async () => {
        const { adapter, fake } = createCallingAdapter();

        await adapter.initialize({} as ChatInstance);

        expect(fake.calls.map((call) => call.method)).toEqual(['getMe']);
        expect(adapter.botUserId).toBe(String(BOT.id));
        expect(adapter.runtimeMode).toBe('webhook');
        expect(adapter.isPolling).toBe(false);
    });

    it('native: initialize() in webhook mode with a rejecting token provider makes no fetch and starts no polling', async () => {
        const adapter = createAdapter();

        await expect(adapter.initialize({} as ChatInstance)).resolves.toBeUndefined();

        expect(fetchCalls).toEqual([]);
        expect(adapter.runtimeMode).toBe('webhook');
        expect(adapter.isPolling).toBe(false);
        expect(adapter.botUserId).toBeUndefined();
    });

    it('native: postMessage rejects without a fetch when the token provider rejects', async () => {
        await expect(createAdapter().postMessage(`telegram:${USER}`, { raw: 'hi' })).rejects.toThrow(TOKEN_REFUSED);
    });

    it('native: fetchData of a parsed attachment rejects without a fetch when the token provider rejects', async () => {
        const message = createAdapter().parseMessage(telegramMessage({
            text: undefined,
            voice: { file_id: 'voice-1', duration: 3 },
        }));

        await expect(message.attachments[0]!.fetchData!()).rejects.toThrow(TOKEN_REFUSED);
    });

    it('native: with a token, fetchData calls getFile and downloads with the global fetch, following redirects', async () => {
        // why chamvi downloads itself: no size bound below the adapter's own 25 MB, no caller signal, real timers
        const { adapter, fake } = createCallingAdapter();

        fake.files.set('voice-1', {
            path: 'voice/file_1.oga',
            bytes: new Uint8Array([1, 2, 3]),
            redirect: 'https://elsewhere.invalid/x',
        });

        const message = adapter.parseMessage(telegramMessage({
            text: undefined,
            voice: { file_id: 'voice-1', duration: 3 },
        }));
        const data = await message.attachments[0]!.fetchData!();

        expect(new Uint8Array(data as ArrayBuffer)).toEqual(new Uint8Array([1, 2, 3]));
        expect(fake.calls.map((call) => [call.method, call.payload])).toEqual([
            ['getFile', { file_id: 'voice-1' }],
            ['file', { path: 'voice/file_1.oga' }],
            ['file', { path: 'https://elsewhere.invalid/x' }],
        ]);
    });

    it('native: fetchData takes no signal of a caller: an aborted one neither stops the download nor reaches fetch', async () => {
        const { adapter, fake } = createCallingAdapter();
        const signal = AbortSignal.abort(new Error('stopped'));

        fake.files.set('voice-1', { path: 'voice/file_1.oga', bytes: new Uint8Array([1]) });

        const { fetchData } = adapter.parseMessage(telegramMessage({
            text: undefined,
            voice: { file_id: 'voice-1', duration: 3 },
        })).attachments[0]!;

        expect(fetchData).toHaveLength(0);

        for (const argument of [signal, { signal }]) {
            fake.calls.length = 0;
            await (fetchData as (input: unknown) => Promise<unknown>)(argument);

            expect(fake.calls.map((call) => call.method)).toEqual(['getFile', 'file']);
            // getFile has no bound at all, the download only the adapter's own timer
            expect(fake.calls[0]!.signal).toBeUndefined();
            expect(fake.calls[1]!.signal).toBeInstanceOf(AbortSignal);
            expect(fake.calls[1]!.signal!.aborted).toBe(false);
        }
    });
});

describe('@chat-adapter/telegram on a never-initialized adapter', () => {
    const group = {
        id: GROUP,
        type: 'supergroup' as const,
        title: 'team',
    };

    it('native: parseMessage gives a private chat the thread telegram:<chat id> and the id <chat id>:<message id>', () => {
        const message = createAdapter().parseMessage(telegramMessage({ message_id: 42 }));

        expect(message.threadId).toBe(`telegram:${USER}`);
        expect(message.id).toBe(`${USER}:42`);
        expect(message.text).toBe('hello');
        expect(message.author.userId).toBe(String(USER));
        expect(message.author.isBot).toBe(false);
        expect(message.author.isMe).toBe(false);
        expect(message.metadata.dateSent).toEqual(new Date(telegramMessage().date * 1000));
        expect(message.attachments).toEqual([]);
    });

    it('native: a forum topic message (is_topic_message, message_thread_id 7) gets telegram:<chat id>:7; message_thread_id without is_topic_message adds no segment', () => {
        const adapter = createAdapter();

        expect(adapter.parseMessage(telegramMessage({
            chat: group,
            is_topic_message: true,
            message_thread_id: 7,
        })).threadId).toBe(`telegram:${GROUP}:7`);
        expect(adapter.parseMessage(telegramMessage({ chat: group, message_thread_id: 7 })).threadId).toBe(`telegram:${GROUP}`);
    });

    it('native: a topic of a private chat gets its own thread too, still a DM', () => {
        const adapter = createAdapter();
        const { threadId } = adapter.parseMessage(telegramMessage({ is_topic_message: true, message_thread_id: 7 }));

        expect(threadId).toBe(`telegram:${USER}:7`);
        expect(adapter.isDM(threadId)).toBe(true);
    });

    it('native: isDM is true exactly for a chat id that does not start with "-"', () => {
        const adapter = createAdapter();

        expect(adapter.isDM(`telegram:${USER}`)).toBe(true);
        expect(adapter.isDM(`telegram:${GROUP}`)).toBe(false);
        expect(adapter.isDM(`telegram:${GROUP}:7`)).toBe(false);
        // not a check of the chat type: a username counts as a DM
        expect(adapter.isDM('telegram:@channel')).toBe(true);
    });

    it('native: encodeThreadId and decodeThreadId round-trip; an id that does not start with telegram: throws', () => {
        const adapter = createAdapter();

        for (const thread of [
            { chatId: String(USER) },
            { chatId: String(GROUP), messageThreadId: 7 },
            { chatId: String(USER), businessConnectionId: 'abc' },
        ]) {
            expect(adapter.decodeThreadId(adapter.encodeThreadId(thread))).toEqual(thread);
        }

        expect(adapter.encodeThreadId({ chatId: String(GROUP), messageThreadId: 7 })).toBe(`telegram:${GROUP}:7`);
        expect(adapter.channelIdFromThreadId(`telegram:${GROUP}:7`)).toBe(`telegram:${GROUP}`);
        expect(() => adapter.decodeThreadId('discord:1:2')).toThrow('Invalid Telegram thread ID');
    });

    it('native: decodeThreadId checks no chat id and cuts a topic to its leading digits', () => {
        const adapter = createAdapter();

        expect(adapter.decodeThreadId('telegram:not-a-number')).toEqual({ chatId: 'not-a-number' });
        expect(adapter.decodeThreadId(`telegram:${GROUP}:7x`)).toEqual({ chatId: String(GROUP), messageThreadId: 7 });
    });

    it('native: a voice note is one audio attachment with size, mimeType and a fetchData', () => {
        const message = createAdapter().parseMessage(telegramMessage({
            text: undefined,
            voice: {
                file_id: 'voice-1',
                file_unique_id: 'unique-1',
                duration: 3,
                mime_type: 'audio/ogg',
                file_size: 1234,
            },
        }));

        expect(message.text).toBe('');
        expect(message.attachments).toHaveLength(1);
        expect(message.attachments[0]).toMatchObject({
            type: 'audio',
            size: 1234,
            mimeType: 'audio/ogg',
            fetchMetadata: { fileId: 'voice-1', fileUniqueId: 'unique-1' },
        });
        expect(message.attachments[0]!.fetchData).toBeTypeOf('function');
        // no key holds the duration: chamvi reads it from the raw message
        expect(Object.keys(message.attachments[0]!).sort()).toEqual([
            'fetchData',
            'fetchMetadata',
            'height',
            'mimeType',
            'name',
            'size',
            'type',
            'width',
        ]);
    });

    it('native: a sticker without text parses to its emoji as text', () => {
        const message = createAdapter().parseMessage(telegramMessage({
            text: undefined,
            sticker: { file_id: 'sticker-1', emoji: '👍' },
        }));

        expect(message.text).toBe('👍');
        expect(message.attachments).toHaveLength(1);
    });

    it('native: a location and a caption become text too', () => {
        const adapter = createAdapter();

        expect(adapter.parseMessage(telegramMessage({
            text: undefined,
            location: { latitude: 1, longitude: 2 },
        })).text).toBe('📍 1, 2');
        expect(adapter.parseMessage(telegramMessage({
            text: undefined,
            caption: 'look',
            photo: [{
                file_id: 'photo-1',
                width: 1,
                height: 1,
            }],
        })).text).toBe('look');
    });

    it('native: reply_to_message becomes replyTo with the id <chat id>:<message id>', () => {
        const message = createAdapter().parseMessage(telegramMessage({
            message_id: 43,
            reply_to_message: telegramMessage({ message_id: 42, text: 'before' }),
        }));

        expect(message.replyTo?.id).toBe(`${USER}:42`);
        expect(message.replyTo?.text).toBe('before');
    });

    it('native: a topic message has replyTo set to the topic\'s first message, as a real reply has', () => {
        const adapter = createAdapter();
        const topic = {
            chat: group,
            is_topic_message: true,
            message_thread_id: 7,
        };
        const root = telegramMessage({
            ...topic,
            message_id: 7,
            from: BOT,
            text: undefined,
        });
        const implicit = adapter.parseMessage(telegramMessage({
            ...topic,
            message_id: 43,
            reply_to_message: root,
        }));
        const real = adapter.parseMessage(telegramMessage({
            ...topic,
            message_id: 44,
            reply_to_message: telegramMessage({ ...topic, message_id: 42 }),
        }));

        expect(implicit.threadId).toBe(`telegram:${GROUP}:7`);
        expect(implicit.replyTo?.id).toBe(`${GROUP}:7`);
        expect(implicit.isMention).toBe(false);
        expect(real.replyTo?.id).toBe(`${GROUP}:42`);
    });

    it('native: formatting entities are written into the text as Markdown', () => {
        const message = createAdapter().parseMessage(telegramMessage({
            text: 'hello world',
            entities: [{
                type: 'bold',
                offset: 6,
                length: 5,
            }],
        }));

        expect(message.text).toBe('hello **world**');
    });

    it('native: isMention matches the configured userName in plain text, never a reply to the bot', () => {
        // why chamvi sets its own verdict: the adapter does not know the bot's id or username
        const adapter = createAdapter();
        const reply: Partial<TelegramMessage> = {
            chat: group,
            reply_to_message: telegramMessage({ chat: group, from: BOT }),
        };

        expect(adapter.parseMessage(telegramMessage({ chat: group, text: 'mail to @chamvi now' })).isMention).toBe(true);
        expect(adapter.parseMessage(telegramMessage({
            chat: group,
            text: `@${BOT.username} hi`,
            entities: [{
                type: 'mention',
                offset: 0,
                length: BOT.username.length + 1,
            }],
        })).isMention).toBe(false);
        expect(adapter.parseMessage(telegramMessage(reply)).isMention).toBe(false);
    });

    it('native: allowedUserIds does not apply to parseMessage', () => {
        const message = createAdapter({ allowedUserIds: [OTHER_USER] }).parseMessage(telegramMessage());

        expect(message.author.userId).toBe(String(USER));
    });

    it('the longest realistic thread id (a 14-digit supergroup id and a topic) stays within the 255 address bound', () => {
        const threadId = createAdapter().encodeThreadId({ chatId: '-10012345678901', messageThreadId: 2_147_483_647 });
        const address = chatAddress({ adapter: TELEGRAM_ADAPTER_NAME, threadId });

        expect(address.length).toBeLessThanOrEqual(255);
    });
});
