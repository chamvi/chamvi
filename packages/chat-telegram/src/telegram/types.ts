/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { TelegramMessage, TelegramUpdate } from '@chat-adapter/telegram';
import type {
    ChatAnswerOptions,
    ChatApprovalRef,
    ChatChannel,
    ChatIngress,
    ChatVoiceOptions,
} from '@chamvi/chat';
import type { IClock, ILockService } from '@chamvi/core';
import type { Invoker } from '@chamvi/core-kit';
import type {
    Chat,
    Logger,
    Message,
    StateAdapter,
} from 'chat';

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
 * it, but not a `fetch` that does). A failure is a TelegramRequestError; an
 * abort rethrows the signal's reason.
 */
export interface ITelegramApi {
    /**
     * The same client for one bot, the first request's: a later token of
     * another one (the id in front of its colon) is refused before a request,
     * a new token of the same bot is not.
     */
    pinned(): ITelegramApi;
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
 * `failed`: Telegram refused the token, it is of another bot now, or the loop ended on an unexpected error; nothing reconnects.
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

/** A message the policy let in, unparsed. */
export type TelegramIncoming = {
    updateId: number;
    message: TelegramMessage;
    identity: TelegramIdentity;
};

/** One hand-over of a batch. */
export type TelegramHandOver = {
    bot: TelegramBot;
    clock: IClock;
    /** Aborts when the batch is given up: nothing more of it is begun. */
    signal: AbortSignal;
    /** Aborts when the channel stops, which ends what is being accepted. */
    stopped: AbortSignal;
};

export type TelegramIntakeContext = {
    account: string;
    policy: Required<TelegramPolicy>;
    /** Whether voice notes are taken; else they are dropped as any other kind. */
    hasVoice: boolean;
    /** Marks each accepted update. */
    state: Pick<StateAdapter, 'get' | 'set'>;
    parse: (incoming: TelegramIncoming, run: TelegramHandOver) => Message;
    /**
     * Resolves once the channel accepted or refused the message; the channel
     * reports what it rejects with, but not the reason of `signal`, whose abort
     * gives the message up.
     */
    process: (message: Message, identity: TelegramIdentity, signal: AbortSignal) => Promise<void>;
    report: (error: unknown) => void;
};

export type TelegramChatOptions = {
    /** The channel's name; default `chat`. */
    name?: string;
    /** The operator's non-secret alias of the bot (the conversation account): not the token, not an id. */
    account: string;
    /**
     * The bot token, or a provider read per request (never in a store, run, log
     * or error). A provider keeps to one bot: a token of another one ends the
     * poll as `failed`.
     */
    token: string | (() => string | Promise<string>);
    /** Who may start runs: ids only, everyone else is denied. */
    policy: TelegramPolicy;
    /**
     * The invoker of an allowed message's runs; undefined denies the message.
     * It has to answer fast and must not throw for an outage: a message it
     * throws for is passed without a retry, one it hangs on is given up after
     * 300 s, or comes again when the channel stops meanwhile.
     */
    resolveInvoker: (identity: TelegramIdentity) => Invoker | undefined | Promise<Invoker | undefined>;
    /** The Chat SDK state adapter of the Chat; it also keeps the poll's offset, so a persistent one. */
    state: StateAdapter;
    /** The approval link (ids only); approvals are answered there, or in a private chat with `answers`. */
    approvalUrl: (ref: ChatApprovalRef) => string;
    /** One poller per bot across processes; without it run one process per token. */
    lock?: TelegramPollLock;
    /** The Bot API base; default TELEGRAM_API_URL. An absolute http(s) URL without credentials, query or fragment. */
    apiUrl?: string;
    /** Default the global fetch. */
    fetch?: typeof fetch;
    /** The clock of the poll and the intake; default the engine's. */
    clock?: IClock;
    /** The logger of the Chat and the adapter; default a console logger at level `warn`. */
    logger?: Logger;
    /** The Chat's bot user name; default `chamvi`. A mention is matched by the name Telegram gives the bot. */
    userName?: string;
    /** Default true (runs are tainted). */
    untrusted?: boolean;
    /** Bound of one send; default `CHAT_TIMEOUT_MS`. */
    timeoutMs?: number;
    /**
     * Answers to approvals in a private chat (see chatChannel's `answers`); off
     * by default. Telegram assigns the message ids, so no quote is matched: a
     * reply never answers, a plain message only when exactly one approval is
     * open in that chat. A topic of a private chat counts as a chat of its own.
     */
    answers?: ChatAnswerOptions;
    /**
     * Voice notes (see chatChannel's `voice`); off by default. A download is
     * capped at TELEGRAM_FILE_MAX_BYTES too, and `timeoutMs` is at most 180 s.
     * In a group with `requireMention` a voice note passes only as a reply to
     * the bot.
     */
    voice?: ChatVoiceOptions;
    /** Failures nobody awaits; default console.error. Never gets the token. */
    onError?: (error: unknown) => void;
    /** Called after every change of `status()`. */
    onStatusChange?: () => void;
};

export type TelegramChatSetup = {
    chat: Chat;
    ingress: ChatIngress;
    channel: ChatChannel;
    status(): TelegramConnectionStatus;
};

/** One send the channel prepares. */
export type TelegramSend = {
    /** The adapter thread id the address names. */
    threadId: string;
    /** The rendered text, at most TELEGRAM_TEXT_MAX_CHARS. */
    text: string;
};

export type TelegramSenderOptions = { api: ITelegramApi };

/** Where a send goes: a chat and, if any, one of its topics. */
export type TelegramTarget = { chatId: number; topicId?: number };

export type TelegramDownloadOptions = {
    maxBytes: number;
    clock: IClock;
    signal: AbortSignal
};
