/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

// A fake Bot API behind `fetch`: it routes by path, records every call, holds
// updates until an offset confirms them and never touches the network or a timer.
// createTelegramFixture() puts a whole chat on it.

import type { TelegramMessage, TelegramUpdate } from '@chat-adapter/telegram';
import { ConsoleLogger } from 'chat';
import type {
    Lock,
    QueueEntry,
    StateAdapter,
} from 'chat';
import { defineModelAgent } from '@chamvi/core';
import type { Agent, ConversationAccess, Engine } from '@chamvi/core';
import type { Run } from '@chamvi/core-kit';
import type { ChatApprovalRef, ChatChannel } from '@chamvi/chat';
import { createTelegramChat } from '@chamvi/chat-telegram';
import type { TelegramChatOptions, TelegramChatSetup } from '@chamvi/chat-telegram';
import { ControllableClock, createTestEngine, textModel } from '@chamvi/test-kit';

/** A bot token the tests look for in every error, run and log. */
export const SENTINEL_TOKEN = '123456:SENTINEL-never-in-any-output';

export const BOT = {
    id: 123456,
    is_bot: true,
    first_name: 'chamvi',
    username: 'chamvi_bot',
};
export const USER = 111;
export const OTHER_USER = 222;
export const GROUP = -1001234567890;

/** The most updates one getUpdates answers. */
const UPDATES_LIMIT = 100;

export type FakeBotApiCall = {
    method: string;
    payload: Record<string, unknown>;
    token: string;
    signal: AbortSignal | undefined;
};

export type FakeBotApiFile = {
    /** The `file_path` getFile answers; without it the answer has none. */
    path?: string;
    /** The `file_size` getFile answers. */
    size?: number;
    bytes: Uint8Array<ArrayBuffer>;
    /** The status of the download instead of 200. */
    status?: number;
    /** The download redirects there: a network failure with `redirect: 'error'`, else a second `file` call. */
    redirect?: string;
};

export type FakeBotApiFailure = { description?: string; parameters?: Record<string, unknown> };

export type FakeBotApi = {
    /** Routes POST {base}/bot<token>/<method> and GET {base}/file/bot<token>/<path>. */
    fetch: typeof fetch;
    /** In order; a download is method `file` with payload `{ path }`. */
    calls: FakeBotApiCall[];
    callsOf(method: string): FakeBotApiCall[];
    /** Answers the pending, else the next, getUpdates; an update stays until a later offset confirms it. */
    deliver(...updates: TelegramUpdate[]): void;
    /** The pending getUpdates ends without an update, as a long poll whose timeout passed. */
    idle(): void;
    /** The pending, else the next, call of the method is answered with this status. */
    fail(method: string, status: number, body?: FakeBotApiFailure): void;
    /** The pending, else the next, call rejects as a network failure whose text holds the URL. */
    drop(method: string): void;
    /** The next call settles only when its signal aborts. */
    hang(method: string): void;
    /** By file id. */
    files: Map<string, FakeBotApiFile>;
    /** sendMessage payloads, each answered with a Message. */
    sent: Record<string, unknown>[];
};

type Outcome =    {
    type: 'fail';
    status: number;
    body: FakeBotApiFailure
} |
    { type: 'drop' } |
    { type: 'hang' };

type PendingPoll = {
    url: string;
    resolve(response: Response): void;
    reject(error: unknown): void;
};

function answerOk(result: unknown): Response {
    return Response.json({ ok: true, result });
}

function answerRefusal(status: number, body: FakeBotApiFailure = {}): Response {
    return Response.json({
        ok: false,
        error_code: status,
        description: body.description ?? `Error ${status}`,
        ...(body.parameters ? { parameters: body.parameters } : {}),
    }, { status });
}

/** What undici throws, with the URL in its text as the worst case. */
function networkFailure(url: string): TypeError {
    return new TypeError(`fetch failed: ${url}`, { cause: new Error(`connect ECONNREFUSED ${url}`) });
}

function hasUpdateId(update: unknown): update is TelegramUpdate {
    return Number.isSafeInteger((update as { update_id?: unknown } | null)?.update_id);
}

/** A message of USER in the private chat with the bot, text `hello`. */
export function telegramMessage(input: Partial<TelegramMessage> = {}): TelegramMessage {
    return {
        message_id: 1,
        date: 1_798_106_400,
        chat: {
            id: USER,
            type: 'private',
            first_name: 'Ada',
        },
        from: {
            id: USER,
            is_bot: false,
            first_name: 'Ada',
            username: 'ada',
        },
        text: 'hello',
        ...input,
    };
}

/** A message of USER without a text: what `input` holds instead. */
export function mediaMessage(input: object): TelegramMessage {
    const message = { ...telegramMessage(), ...input };

    if (!('text' in input)) {
        delete message.text;
    }

    return message;
}

export function telegramUpdate(updateId: number, message: TelegramMessage): TelegramUpdate {
    return { update_id: updateId, message };
}

export function createFakeBotApi(input: { token?: string; me?: typeof BOT } = {}): FakeBotApi {
    const token = input.token ?? SENTINEL_TOKEN;
    const me = input.me ?? BOT;
    const calls: FakeBotApiCall[] = [];
    const sent: Record<string, unknown>[] = [];
    const files = new Map<string, FakeBotApiFile>();
    const outcomes = new Map<string, Outcome[]>();

    let updates: TelegramUpdate[] = [];
    let poll: PendingPoll | undefined;
    let messageId = 1000;

    /** One answer of getUpdates; an update without an id cannot be confirmed, so it is handed out once. */
    const takeBatch = (limit: number): TelegramUpdate[] => {
        const batch = updates.slice(0, limit);

        updates = updates.filter((update) => hasUpdateId(update) || !batch.includes(update));

        return batch;
    };

    const settlePoll = (settle: (pending: PendingPoll) => void): boolean => {
        const pending = poll;

        poll = undefined;

        if (pending) {
            settle(pending);
        }

        return pending !== undefined;
    };

    const plan = (method: string, outcome: Outcome) => {
        outcomes.set(method, [...outcomes.get(method) ?? [], outcome]);
    };

    const getUpdates = (url: string, payload: Record<string, unknown>, signal: AbortSignal | undefined): Promise<Response> => {
        const { offset } = payload;
        const limit = typeof payload.limit === 'number' ? payload.limit : UPDATES_LIMIT;

        if (typeof offset === 'number' && offset < 0) {
            // the last -offset updates stay, the ones before are forgotten
            updates = updates.slice(offset);
        } else if (typeof offset === 'number') {
            updates = updates.filter((update) => !hasUpdateId(update) || update.update_id >= offset);
        }

        // Telegram ends the earlier long poll when another getUpdates arrives
        settlePoll((pending) => pending.resolve(answerRefusal(409, { description: 'Conflict: terminated by other getUpdates request; make sure that only one bot instance is running' })));

        // a short poll never waits
        if (updates.length > 0 || payload.timeout === 0) {
            return Promise.resolve(answerOk(takeBatch(limit)));
        }

        const {
            promise,
            resolve,
            reject,
        } = Promise.withResolvers<Response>();
        const pending: PendingPoll = {
            url,
            resolve,
            reject,
        };

        poll = pending;
        signal?.addEventListener('abort', () => {
            if (poll === pending) {
                poll = undefined;
            }

            reject(signal.reason);
        }, { once: true });

        return promise;
    };

    const sendMessage = (payload: Record<string, unknown>): Response => {
        const chatId = Number(payload.chat_id);

        sent.push(payload);
        messageId += 1;

        return answerOk(telegramMessage({
            message_id: messageId,
            chat: { id: chatId, type: chatId < 0 ? 'supergroup' : 'private' },
            from: me,
            text: String(payload.text),
        }));
    };

    const getFile = (payload: Record<string, unknown>): Response => {
        const fileId = String(payload.file_id);
        const file = files.get(fileId);

        if (!file) {
            return answerRefusal(400, { description: 'Bad Request: invalid file_id' });
        }

        return answerOk({
            file_id: fileId,
            file_unique_id: `unique-${fileId}`,
            ...(file.size === undefined ? {} : { file_size: file.size }),
            ...(file.path === undefined ? {} : { file_path: file.path }),
        });
    };

    const download = (url: string, path: string, init: RequestInit | undefined, call: FakeBotApiCall): Response => {
        const file = files.values().find((entry) => entry.path === path);

        if (!file) {
            return answerRefusal(404, { description: 'Not Found' });
        }

        if (file.redirect !== undefined) {
            if (init?.redirect === 'error') {
                throw networkFailure(url);
            }

            calls.push({ ...call, payload: { path: file.redirect } });
        }

        return new Response(file.bytes, { status: file.status ?? 200 });
    };

    const handle = async (target: string | URL | Request, init?: RequestInit): Promise<Response> => {
        const url = String(target);
        const match = /^.*?\/(file\/)?bot([^/]+)\/(.+)$/.exec(new URL(url).pathname);

        if (!match) {
            return answerRefusal(404, { description: 'Not Found' });
        }

        const [, isFile, urlToken, rest] = match;
        const method = isFile ? 'file' : rest!;
        const signal = init?.signal ?? undefined;
        const call: FakeBotApiCall = {
            method,
            payload: isFile ?
                { path: rest! } :
                JSON.parse(typeof init?.body === 'string' ? init.body : '{}') as Record<string, unknown>,
            token: decodeURIComponent(urlToken!),
            signal,
        };

        calls.push(call);
        signal?.throwIfAborted();

        const outcome = outcomes.get(method)?.shift();

        if (outcome?.type === 'fail') {
            return answerRefusal(outcome.status, outcome.body);
        }

        if (outcome?.type === 'drop') {
            throw networkFailure(url);
        }

        if (outcome?.type === 'hang') {
            return new Promise((_resolve, reject) => {
                signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
            });
        }

        if (call.token !== token) {
            return answerRefusal(401, { description: 'Unauthorized' });
        }

        switch (method) {
            case 'file': return download(url, rest!, init, call);
            case 'getFile': return getFile(call.payload);
            case 'getMe': return answerOk(me);
            case 'getUpdates': return getUpdates(url, call.payload, signal);
            case 'sendMessage': return sendMessage(call.payload);
            default: return answerRefusal(404, { description: 'Not Found: method not found' });
        }
    };

    return {
        fetch: handle as typeof fetch,
        calls,
        callsOf: (method) => calls.filter((call) => call.method === method),
        deliver(...delivered) {
            updates.push(...delivered);

            if (updates.length > 0) {
                settlePoll((pending) => pending.resolve(answerOk(takeBatch(UPDATES_LIMIT))));
            }
        },
        idle() {
            settlePoll((pending) => pending.resolve(answerOk([])));
        },
        fail(method, status, body = {}) {
            if (method !== 'getUpdates' || !settlePoll((pending) => pending.resolve(answerRefusal(status, body)))) {
                plan(method, {
                    type: 'fail',
                    status,
                    body,
                });
            }
        },
        drop(method) {
            if (method !== 'getUpdates' || !settlePoll((pending) => pending.reject(networkFailure(pending.url)))) {
                plan(method, { type: 'drop' });
            }
        },
        hang(method) {
            plan(method, { type: 'hang' });
        },
        files,
        sent,
    };
}

export type FakeBots = {
    /** Routes each request to the fake of the token in its path. */
    fetch: typeof fetch;
    /** The Bot API as `token` sees it, made at its first use. */
    of(token: string): FakeBotApi;
    /** In order: `getMe:<token>`, and `end:<token>` for a getUpdates its caller aborted. */
    trace: string[];
    /** Set: an aborted getUpdates settles only after it. */
    hold?: Promise<void>;
};

/** A Bot API that takes any token, as a bot whose token changes meets it: every token is BOT's. */
export function createFakeBots(): FakeBots {
    const apis = new Map<string, FakeBotApi>();
    const trace: string[] = [];
    const bots: FakeBots = {
        trace,
        of(token) {
            const api = apis.get(token) ?? createFakeBotApi({ token });

            apis.set(token, api);

            return api;
        },
        fetch: (async (target: string | URL | Request, init?: RequestInit) => {
            const [, token, method] = /\/bot([^/]+)\/(.+)$/.exec(new URL(String(target)).pathname)!;

            if (method === 'getMe') {
                trace.push(`getMe:${token}`);
            }

            try {
                return await bots.of(token!).fetch(target, init);
            } catch (error) {
                if (method === 'getUpdates' && init?.signal?.aborted) {
                    trace.push(`end:${token}`);
                    await bots.hold;
                }

                throw error;
            }
        }) as typeof fetch,
    };

    return bots;
}

/** lets queued promise work run (no timers) */
export async function settle(rounds = 10): Promise<void> {
    for (let i = 0; i < rounds; i++) {
        await new Promise((resolve) => {
            setImmediate(resolve);
        });
    }
}

/**
 * An in-memory Chat SDK StateAdapter (the SDK ships none in its main package),
 * every call recorded by method name.
 */
export function createMemoryState(calls: string[] = []): StateAdapter {
    const values = new Map<string, unknown>();
    const lists = new Map<string, unknown[]>();
    const queues = new Map<string, QueueEntry[]>();
    const subscriptions = new Set<string>();
    const locks = new Map<string, Lock>();

    const state: StateAdapter = {
        async acquireLock(threadId, ttlMs) {
            if (locks.has(threadId)) {
                return null;
            }

            const lock = {
                threadId,
                token: `${threadId}:${locks.size}`,
                expiresAt: Date.now() + ttlMs,
            };

            locks.set(threadId, lock);

            return lock;
        },
        async appendToList(key, value, options) {
            const list = [...(lists.get(key) ?? []), value];

            lists.set(key, options?.maxLength ? list.slice(-options.maxLength) : list);
        },
        connect: () => Promise.resolve(),
        async delete(key) {
            values.delete(key);
        },
        async dequeue(threadId) {
            return queues.get(threadId)?.shift() ?? null;
        },
        disconnect: () => Promise.resolve(),
        async enqueue(threadId, entry) {
            const queue = queues.get(threadId) ?? [];

            queue.push(entry);
            queues.set(threadId, queue);

            return queue.length;
        },
        async extendLock(lock) {
            return locks.get(lock.threadId)?.token === lock.token;
        },
        async forceReleaseLock(threadId) {
            locks.delete(threadId);
        },
        async get<T>(key: string) {
            return (values.get(key) as T | undefined) ?? null;
        },
        async getList<T>(key: string) {
            return (lists.get(key) ?? []) as T[];
        },
        async isSubscribed(threadId) {
            return subscriptions.has(threadId);
        },
        async queueDepth(threadId) {
            return queues.get(threadId)?.length ?? 0;
        },
        async releaseLock(lock) {
            if (locks.get(lock.threadId)?.token === lock.token) {
                locks.delete(lock.threadId);
            }
        },
        async set(key, value) {
            values.set(key, value);
        },
        async setIfNotExists(key, value) {
            if (values.has(key)) {
                return false;
            }

            values.set(key, value);

            return true;
        },
        async subscribe(threadId) {
            subscriptions.add(threadId);
        },
        async unsubscribe(threadId) {
            subscriptions.delete(threadId);
        },
    };

    return new Proxy(state, {
        get(target, key, receiver) {
            const value: unknown = Reflect.get(target, key, receiver);

            if (typeof value !== 'function') {
                return value;
            }

            return (...args: unknown[]) => {
                calls.push(String(key));

                return (value as (...input: unknown[]) => unknown).apply(target, args);
            };
        },
    });
}


export const ACCOUNT = 'support';

export const APPROVAL_URL = (ref: ChatApprovalRef) => `https://chamvi.example/ui/approvals?run=${ref.runId}&approval=${ref.approvalId}`;

/** What Telegram marks in `text` as a mention of the bot, at its start. */
export function mentionEntity(): NonNullable<TelegramMessage['entities']> {
    return [{
        type: 'mention',
        offset: 0,
        length: BOT.username.length + 1,
    }];
}

/** A message of USER in GROUP, text `hello`. */
export function groupMessage(input: Partial<TelegramMessage> = {}): TelegramMessage {
    return telegramMessage({
        chat: {
            id: GROUP,
            type: 'supergroup',
            title: 'Team',
        },
        ...input,
    });
}

export type TelegramFixtureInput = {
    patch?: Partial<TelegramChatOptions>;
    agents?: (channel: ChatChannel, setup: TelegramChatSetup) => Agent[];
    /** The Bot API of another fixture, whose unconfirmed updates come again. */
    fake?: FakeBotApi;
    /** The Chat state of another fixture; default a new one of a bot that started before. */
    state?: StateAdapter;
    /** Runs on the store and the clock of this engine, as a restarted process or a second replica. */
    replicaOf?: Engine;
};

export type TelegramFixture = {
    setup: TelegramChatSetup;
    channel: ChatChannel;
    fake: FakeBotApi;
    state: StateAdapter;
    clock: ControllableClock;
    engine: Engine;
    errors: unknown[];
    access: ConversationAccess[];
    /** Starts the engine and waits until the first poll was answered. */
    start(): Promise<void>;
    /** Delivers messages as updates with increasing ids, then waits for their runs. */
    deliver(...messages: TelegramMessage[]): Promise<void>;
    /** Waits for queued promise work and the runs it started. */
    flush(): Promise<void>;
    /** Moves the clock in steps, so what a timer starts runs before the next one. */
    advance(ms: number, step?: number): Promise<void>;
    runs(): Promise<Run[]>;
};

/** The Chat state key of the fake bot's offset. */
export const OFFSET_KEY = `chamvi:telegram:offset:${BOT.id}`;

/** createTelegramChat() over the fake Bot API, on an Engine with a memory store and a controlled clock. */
export function createTelegramFixture(input: TelegramFixtureInput = {}): TelegramFixture {
    const clock = (input.replicaOf?.clock as ControllableClock | undefined) ?? new ControllableClock(new Date('2026-12-24T10:00:00Z'));
    const fake = input.fake ?? createFakeBotApi();
    const errors: unknown[] = [];
    const access: ConversationAccess[] = [];
    const onError = (error: unknown) => {
        errors.push(error);
    };
    let { state } = input;

    if (!state) {
        state = createMemoryState();
        void state.set(OFFSET_KEY, 0);
    }

    // the engine needs the channel first
    const locks = () => engine.lockService;
    const setup = createTelegramChat({
        account: ACCOUNT,
        token: async () => SENTINEL_TOKEN,
        policy: { users: [String(USER)], chats: [String(GROUP)] },
        resolveInvoker: (identity) => ({
            id: identity.author,
            kind: 'telegram',
            bindings: [],
        }),
        state,
        approvalUrl: APPROVAL_URL,
        lock: {
            service: {
                acquire: (...args) => locks().acquire(...args),
                renew: (...args) => locks().renew(...args),
                release: (...args) => locks().release(...args),
            },
        },
        onError,
        logger: new ConsoleLogger('error'),
        fetch: fake.fetch,
        ...input.patch,
    });
    const { channel } = setup;
    const engine: Engine = createTestEngine({
        agents: input.agents ? input.agents(channel, setup) : [defineModelAgent({
            name: 'assistant',
            model: textModel(),
            instructions: 'Answer.',
            channels: [channel.on({ events: ['direct', 'mention', 'message'] })],
        })],
        channels: [channel],
        ...(input.replicaOf ? { replicaOf: input.replicaOf } : { clock }),
        conversations: {
            authorize: (item) => {
                access.push(item);

                return true;
            },
        },
        onError,
    });
    const flush = async () => {
        await settle();
        await engine.idle();
        await settle();
    };
    let updateId = 500;

    return {
        setup,
        channel,
        fake,
        state,
        clock,
        engine,
        errors,
        access,
        start: async () => {
            await engine.start();
            await settle();
        },
        deliver: async (...messages) => {
            fake.deliver(...messages.map((message) => {
                updateId += 1;

                return telegramUpdate(updateId, message);
            }));
            await flush();
        },
        flush,
        advance: async (ms, step = 1000) => {
            for (let left = ms; left > 0; left -= step) {
                clock.advance(Math.min(step, left));
                await settle(3);
            }
        },
        runs: async () => (await engine.runService.find({})).data,
    };
}
