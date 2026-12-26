/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { randomUUID } from 'node:crypto';
import { createTelegramAdapter } from '@chat-adapter/telegram';
import type { TelegramAdapter } from '@chat-adapter/telegram';
import {
    CHAT_REQUEST_ERROR_CODE,
    CHAT_VOICE_MAX_BYTES,
    chatChannel,
    createChatIngressAdapter,
} from '@chamvi/chat';
import type { ChatIncoming } from '@chamvi/chat';
import { InvalidAgentDefinitionError, InvalidRunStateError } from '@chamvi/core';
import type { IClock } from '@chamvi/core';
import type { Invoker } from '@chamvi/core-kit';
import { ChamviError } from '@chamvi/errors';
import { Chat, ConsoleLogger } from 'chat';
import type { ChatInstance, Message } from 'chat';
import { isObject } from 'smob';
import { createTelegramApi } from './api.ts';
import { createTelegramConnection } from './connection.ts';
import {
    TELEGRAM_ADAPTER_NAME,
    TELEGRAM_API_URL,
    TELEGRAM_FILE_MAX_BYTES,
    TELEGRAM_TEXT_MAX_CHARS,
    TELEGRAM_VOICE_TIMEOUT_MAX_MS,
} from './constants.ts';
import { untilTelegramAborted } from './helpers.ts';
import { TelegramIntake } from './intake.ts';
import { downloadTelegramFile } from './media.ts';
import { toChatMessage } from './message.ts';
import { isAllowed, resolvePolicy } from './policy.ts';
import { createTelegramSender, telegramSenderIdOf } from './send.ts';
import type { TelegramChatOptions, TelegramChatSetup, TelegramIdentity } from './types.ts';

function invalid(message: string): InvalidAgentDefinitionError {
    return new InvalidAgentDefinitionError(`createTelegramChat: ${message}`);
}

function isText(value: unknown): value is string {
    return typeof value === 'string' && value.length > 0 && !value.includes('\0');
}

/** Whether `value` is an absolute http(s) URL without credentials, query or fragment. */
function isApiUrl(value: unknown): boolean {
    const url = typeof value === 'string' ? URL.parse(value) : null;

    return url !== null && (url.protocol === 'https:' || url.protocol === 'http:') &&
        !url.username && !url.password && !url.search && !url.hash;
}

function isPollLock(value: unknown): boolean {
    if (!isObject(value) || (value.owner !== undefined && !isText(value.owner))) {
        return false;
    }

    // a service is a class instance: only its methods count
    const service = value.service as Record<string, unknown> | null | undefined;

    return (['acquire', 'renew', 'release'] as const).every((key) => typeof service?.[key] === 'function');
}

/** The checks of the options besides the policy; no message echoes a value. */
function assertTelegramOptions(options: TelegramChatOptions): void {
    if (!isObject(options)) {
        throw invalid('options must be an object.');
    }

    if (!isText(options.account)) {
        throw invalid('account must be a non-empty string without NUL (an alias, not a token or an id).');
    }

    if (typeof options.token !== 'function' && !isText(options.token)) {
        throw invalid('token must be the non-empty bot token or a function that returns it.');
    }

    if (!isObject(options.state)) {
        throw invalid('state must be a Chat SDK StateAdapter.');
    }

    for (const key of ['resolveInvoker', 'approvalUrl'] as const) {
        if (typeof options[key] !== 'function') {
            throw invalid(`${key} must be a function.`);
        }
    }

    for (const key of ['onError', 'onStatusChange', 'fetch'] as const) {
        if (options[key] !== undefined && typeof options[key] !== 'function') {
            throw invalid(`${key} must be a function.`);
        }
    }

    for (const key of ['clock', 'logger'] as const) {
        if (options[key] !== undefined && !isObject(options[key])) {
            throw invalid(`${key} must be an object.`);
        }
    }

    if (options.lock !== undefined && !isPollLock(options.lock)) {
        throw invalid('lock must have a lock service (acquire, renew, release) and, if given, a non-empty owner.');
    }

    if (options.apiUrl !== undefined && !isApiUrl(options.apiUrl)) {
        throw invalid('apiUrl must be an absolute http(s) URL without credentials, query or fragment.');
    }

    if (options.userName !== undefined && !isText(options.userName)) {
        throw invalid('userName must be a non-empty string.');
    }

    // chatChannel() checks the rest of it
    if (isObject(options.voice) && typeof options.voice.timeoutMs === 'number' && options.voice.timeoutMs > TELEGRAM_VOICE_TIMEOUT_MAX_MS) {
        throw invalid(`voice.timeoutMs must be at most ${TELEGRAM_VOICE_TIMEOUT_MAX_MS}: a message is given up when it takes much longer.`);
    }
}

/** The adapter never gets the token: an SDK path that reached Telegram through it fails instead. */
function refusedToken(): Promise<string> {
    return Promise.reject(new ChamviError({
        code: CHAT_REQUEST_ERROR_CODE,
        message: 'The Telegram adapter does not call Telegram itself; chamvi does.',
    }));
}

/**
 * A forwarding view of the adapter (no subclass, no protected member): every
 * member is the adapter's, bound to it, except `initialize`, which only keeps
 * the ChatInstance it is handed. The adapter's own would call getMe, and poll.
 * Wrapped by createChatIngressAdapter(), that instance is chamvi's facade,
 * whose processMessage reaches the channel.
 */
function captureInitialize(adapter: TelegramAdapter, onInitialize: (chat: ChatInstance) => void): TelegramAdapter {
    const initialize = async (chat: ChatInstance) => {
        onInitialize(chat);
    };

    return new Proxy(adapter, {
        get(target, key) {
            if (key === 'initialize') {
                return initialize;
            }

            const value: unknown = Reflect.get(target, key, target);

            return typeof value === 'function' ? value.bind(target) : value;
        },
    });
}

/**
 * A Telegram bot as a chat channel: a Chat SDK Chat whose
 * `@chat-adapter/telegram` only parses messages, and its chatChannel(). chamvi
 * owns the getUpdates poll (createTelegramConnection()) and every call.
 * Nothing is read or connected here: the channel's start begins the poll and
 * does not wait for Telegram, its stop ends it. `status()` follows the poll.
 *
 * Inbound (TelegramIntake): the policy decides on the raw message before
 * anything is parsed or called, so a refused message leaves no trace.
 * `resolveInvoker` names the invoker (undefined denies). An agent with
 * `conversation` gets `{ account, thread id, direct:<user> | group:<chat> }`,
 * one per topic.
 *
 * Outbound (createTelegramSender()): one sendMessage per message, independent
 * of the poll. Delivery is at least once.
 */
export function createTelegramChat(options: TelegramChatOptions): TelegramChatSetup {
    assertTelegramOptions(options);

    const policy = resolvePolicy(options.policy);
    // eslint-disable-next-line no-console
    const onError = options.onError ?? ((error: unknown) => console.error('[chamvi]', error));
    const logger = options.logger ?? new ConsoleLogger('warn');
    const userName = options.userName ?? 'chamvi';
    const apiUrl = options.apiUrl ?? TELEGRAM_API_URL;
    const { token } = options;
    const api = createTelegramApi({
        apiUrl,
        token: async () => (typeof token === 'function' ? token() : token),
        fetch: options.fetch ?? ((input, init) => fetch(input, init)),
    });

    // every option it would else read from the environment
    const adapter = createTelegramAdapter({
        botToken: refusedToken,
        apiUrl,
        mode: 'webhook',
        // there is no webhook endpoint: nothing knows this secret
        secretToken: randomUUID(),
        allowUnverifiedWebhooks: false,
        mentionOnReply: false,
        allowedUserIds: [],
        persistThreadHistory: false,
        userName,
        logger: logger.child(TELEGRAM_ADAPTER_NAME),
    });

    let facade: ChatInstance | undefined;
    const ingress = createChatIngressAdapter(captureInitialize(adapter, (instance) => {
        facade = instance;
    }));
    const chat = new Chat({
        userName,
        adapters: { [TELEGRAM_ADAPTER_NAME]: ingress },
        state: options.state,
        logger,
        concurrency: 'concurrent',
    });

    // the identity the policy allowed and the invoker resolveInvoker named, per handed-over message
    const identities = new WeakMap<Message, TelegramIdentity>();
    const invokers = new WeakMap<Message, Invoker>();
    // the bot each message was polled by
    const bots = new WeakMap<Message, string>();
    // the bound of the intake on each accept, and what it aborted with: the intake reports that itself
    const bounds = new WeakMap<Message, AbortSignal>();
    const givenUp = new WeakSet<object>();
    const boundOf = (message: Message) => bounds.get(message) ?? new AbortController().signal;
    // the clock and the stop signal of the channel's current start
    let running: { clock: IClock; stopped: AbortSignal } | undefined;

    const { voice } = options;
    const maxBytes = Math.min(voice?.maxBytes ?? CHAT_VOICE_MAX_BYTES, TELEGRAM_FILE_MAX_BYTES);

    const intake = new TelegramIntake({
        account: options.account,
        policy,
        hasVoice: voice !== undefined,
        state: options.state,
        report: onError,
        parse: ({ message, identity }, {
            bot,
            clock,
            stopped,
        }) => {
            const parsed = toChatMessage(adapter, message, identity, bot.id, voice && ((fileId) => downloadTelegramFile(api, fileId, {
                maxBytes,
                clock,
                signal: AbortSignal.any([stopped, boundOf(parsed)]),
            })));

            identities.set(parsed, identity);
            bots.set(parsed, bot.id);

            return parsed;
        },
        process: async (message, identity, signal) => {
            if (!facade) {
                throw new InvalidRunStateError('The Telegram chat is not initialized.');
            }

            bounds.set(message, signal);
            signal.addEventListener('abort', () => givenUp.add(signal.reason), { once: true });
            await facade.processMessage(ingress, identity.chat, message);
        },
    });
    const connection = createTelegramConnection({
        api,
        state: options.state,
        onUpdates: async (updates, bot, signal) => {
            if (!running) {
                // reported by the poll: a silent return would confirm the batch
                throw new InvalidRunStateError('The Telegram channel is not started.');
            }

            await intake.accept(updates, {
                ...running,
                bot,
                signal,
            });
        },
        onError,
        ...(options.onStatusChange ? { onStatusChange: options.onStatusChange } : {}),
        ...(options.lock ? { lock: options.lock } : {}),
    });

    const sender = createTelegramSender({ api });

    const allowMessage = async (incoming: ChatIncoming): Promise<boolean> => {
        const identity = identities.get(incoming.message);

        if (!identity || !isAllowed(policy, identity)) {
            return false;
        }

        // it takes no signal: a stop does not wait for it, as the message comes again (the intake keeps the accept's bound)
        const invoker = await untilTelegramAborted((async () => options.resolveInvoker(identity))(), running!.stopped);

        if (!invoker) {
            return false;
        }

        invokers.set(incoming.message, invoker);

        return true;
    };

    const channel = chatChannel({
        chat,
        adapters: [ingress],
        ...(options.name !== undefined ? { name: options.name } : {}),
        ...(options.untrusted !== undefined ? { untrusted: options.untrusted } : {}),
        ...(options.timeoutMs !== undefined ? { timeoutMs: options.timeoutMs } : {}),
        // no sentMessageId: Telegram assigns the ids, so a reply never answers, a plain message only the single open approval
        ...(options.answers !== undefined ? { answers: options.answers } : {}),
        ...(voice !== undefined ? { voice } : {}),
        account: options.account,
        maxTextChars: TELEGRAM_TEXT_MAX_CHARS,
        connect: async (ctx) => {
            const clock = options.clock ?? ctx.clock;

            running = { clock, stopped: ctx.signal };
            await connection.connect({ signal: ctx.signal, clock });
        },
        disconnect: () => connection.close(),
        allowMessage,
        resolveInvoker: (incoming) => invokers.get(incoming.message),
        approvalUrl: options.approvalUrl,
        onError: (error) => {
            if (!(isObject(error) && givenUp.has(error))) {
                onError(error);
            }
        },
        platform: {
            acceptSignal: (incoming) => bounds.get(incoming.message),
            // sending does not depend on the poll, which another replica may hold
            online: () => true,
            prepare: ({ threadId, text }) => sender({ threadId, text }),
            sentAccount: telegramSenderIdOf,
            receivedAccount: (incoming) => bots.get(incoming.message),
            // from the raw message's ids, never from the thread id
            conversationTarget: (incoming, payload) => {
                const identity = identities.get(incoming.message);

                return identity && {
                    account: identity.account,
                    chat: identity.chat,
                    audience: identity.direct ? `direct:${identity.author}` : `group:${identity.chatId}`,
                    text: payload.message.text,
                };
            },
        },
    });

    return {
        chat,
        ingress,
        channel,
        status: () => connection.status(),
    };
}
