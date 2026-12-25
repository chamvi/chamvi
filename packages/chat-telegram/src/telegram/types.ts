/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { TelegramUpdate } from '@chat-adapter/telegram';
import type { IClock, ILockService } from '@chamvi/core';
import type { StateAdapter } from 'chat';

export type TelegramApiOptions = {
    /** The base of every request, e.g. TELEGRAM_API_URL. */
    apiUrl: string;
    /** Read per request; its error is never repeated, it could carry the token. */
    token: () => Promise<string>;
    fetch: typeof fetch;
};

/** A file whose download was accepted, its body unread: read it once, or cancel it. */
export type TelegramFileDownload = {
    /** The length the answer announces; a hint, `read` counts itself. */
    size: number | undefined;
    /**
     * The whole body; a TelegramRequestError once it holds more than
     * `maxBytes` (the rest is cancelled) or when reading fails. An abort of
     * `signal` or of the signal given to `file()` rejects with its reason.
     */
    read(options: { maxBytes: number; signal: AbortSignal }): Promise<Uint8Array>;
    /** Lets an unread body go. */
    cancel(): void;
};

/**
 * The Bot API over `fetch`: one request per call, no retry, no timer of its
 * own (the signal bounds it, also a token provider or a body that ignores
 * it). A failure is a TelegramRequestError; an abort rethrows the signal's reason.
 */
export interface ITelegramApi {
    /** `POST {apiUrl}/bot<token>/<method>` with a JSON body; resolves the answer's `result`. */
    call<T>(method: string, payload: Record<string, unknown> | undefined, signal: AbortSignal): Promise<T>;
    /** `GET {apiUrl}/file/bot<token>/<filePath>` without following a redirect; resolves a 2xx answer, its body unread. */
    file(filePath: string, signal: AbortSignal): Promise<TelegramFileDownload>;
}

export type TelegramTokenVerifyOptions = {
    signal: AbortSignal;
    /** Default TELEGRAM_API_URL. */
    apiUrl?: string;
    fetch?: typeof fetch;
};

export type TelegramPolicy = {
    /** User ids that may start runs, in a private chat and in the chats; empty: nobody. */
    users: readonly string[];
    /** Group and supergroup chat ids (negative) whose messages may start runs; default none. */
    chats?: readonly string[];
    /** A group message must mention the bot or reply to it; default true. */
    requireMention?: boolean;
};

/** The bot as `getMe` names it. */
export type TelegramBot = { id: string; username: string };

export type TelegramIdentity = {
    account: string;
    /** The adapter thread id: `telegram:<chat id>[:<topic>]`. */
    chat: string;
    chatId: string;
    /** The topic, in a forum supergroup or a private chat. */
    topic?: number;
    /** The sender's user id. */
    author: string;
    /** A private chat with the bot, also in one of its topics. */
    direct: boolean;
    /** The bot is mentioned or the message replies to one of its messages. */
    mentioned: boolean;
};

/**
 * `connecting`: until the first answered poll. `disconnected`: a call failed,
 * or a hand-over was given up, and is retried. `held-elsewhere`: another replica polls this bot.
 * `failed`: Telegram refused the token, or the loop ended on an unexpected error; nothing reconnects.
 */
export type TelegramConnectionStatus = 'stopped' | 'connecting' | 'connected' | 'disconnected' | 'held-elsewhere' | 'failed';

/** The store lock that lets one replica poll a bot (Telegram answers a second getUpdates with a conflict). */
export type TelegramPollLock = {
    service: Pick<ILockService, 'acquire' | 'renew' | 'release'>;
    /** Names this process in the lease, each acquire adds its own suffix; default a random uuid per connection object. */
    owner?: string;
};

export type TelegramConnectionOptions = {
    api: ITelegramApi;
    /** Keeps the offset of each bot. */
    state: Pick<StateAdapter, 'get' | 'set'>;
    /**
     * One batch in update_id order; resolves when every update was handed over
     * or dropped, never rejects (a rejection is reported and the whole batch
     * passed). The next poll waits for it, at most
     * TELEGRAM_HAND_OVER_TIMEOUT_MS. `signal` aborts when the batch is given up
     * (a stop, a lost lock, that bound): Telegram then delivers it again.
     */
    onUpdates: (updates: TelegramUpdate[], bot: TelegramBot, signal: AbortSignal) => Promise<void>;
    onError: (error: unknown) => void;
    onStatusChange?: () => void;
    /** Without it nothing keeps a second process from polling the same bot. */
    lock?: TelegramPollLock;
    /** The source of the jitter, 0 to 1; default Math.random. */
    random?: () => number;
};

export interface ITelegramConnection {
    /** Starts the loop and resolves; nothing Telegram answers rejects it. InvalidRunStateError while connected. */
    connect(ctx: { signal: AbortSignal; clock: IClock }): Promise<void>;
    /** Ends the loop within TELEGRAM_SHUTDOWN_TIMEOUT_MS; never rejects. */
    close(): Promise<void>;
    status(): TelegramConnectionStatus;
    /** The identity of the last getMe; undefined before it. */
    bot(): TelegramBot | undefined;
}

/** What the loop of one connect needs beyond the connection's options. */
export type TelegramPollContext = {
    options: Pick<TelegramConnectionOptions, 'api' | 'state' | 'onUpdates'>;
    lock?: Required<TelegramPollLock>;
    random: () => number;
    clock: IClock;
    /** Aborts when the connection closes. */
    signal: AbortSignal;
    onStatus: (status: TelegramConnectionStatus) => void;
    onBot: (bot: TelegramBot) => void;
    report: (error: unknown) => void;
};

export type TelegramPollLeaseContext = Required<TelegramPollLock> & {
    key: string;
    clock: IClock;
    report: (error: unknown) => void;
};
