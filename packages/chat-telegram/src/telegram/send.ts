/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { CHAT_REQUEST_ERROR_CODE } from '@chamvi/chat';
import type { ChatPlatformPost } from '@chamvi/chat';
import { ChamviError, ValidationError } from '@chamvi/errors';
import { isObject } from 'smob';
import { TelegramRequestError } from '../errors/index.ts';
import type { TelegramSend, TelegramSenderOptions, TelegramTarget } from './types.ts';

const SEND_METHOD = 'sendMessage';

/**
 * A thread id as identityOf() builds it: a chat id and an optional topic. The
 * adapter's decodeThreadId() is not used: it takes any chat id, a Business
 * thread (`telegram:biz:...`), and `7x` as topic 7.
 */
const THREAD_ID = /^telegram:(-?[1-9]\d*)(?::([1-9]\d*))?$/;

/** The chat and topic of a thread id; ValidationError for anything else. */
function readTelegramTarget(threadId: string): TelegramTarget {
    const [, chat, topic] = THREAD_ID.exec(threadId) ?? [];
    const chatId = Number(chat);
    const topicId = topic === undefined ? undefined : Number(topic);

    if (!Number.isSafeInteger(chatId) || (topicId !== undefined && !Number.isSafeInteger(topicId))) {
        throw new ValidationError('The Telegram thread id names no chat to send to.');
    }

    return { chatId, ...(topicId === undefined ? {} : { topicId }) };
}

/** The client's failure plus what its message leaves out: the channel passes on the text only. */
function describeTelegramSendFailure(error: TelegramRequestError): string {
    if (error.code !== CHAT_REQUEST_ERROR_CODE) {
        // the token: nothing was sent
        return error.message;
    }

    // only a 3xx or 4xx tells that Telegram did not take it: a 2xx here is an unreadable answer, a 5xx may be a proxy's
    if (error.status === undefined || error.status < 300 || error.status > 499) {
        return `${error.message.replace(/\.$/, '')}; the message may still be delivered.`;
    }

    const wait = error.retryAfterSeconds === undefined ? '' : ` (retry after ${error.retryAfterSeconds} s)`;
    const moved = error.migratedTo === undefined ? '' : ` (the chat id is now ${error.migratedTo})`;

    return `${error.message}${wait}${moved}`;
}

/** The id of the bot that sent `posted`, the Message sendMessage answers: the id getMe names it by. */
export function telegramSenderIdOf(posted: unknown): string | undefined {
    const from = isObject(posted) ? posted.from : undefined;

    return isObject(from) && Number.isSafeInteger(from.id) ? String(from.id) : undefined;
}

/**
 * The channel's `prepare`: refuses a target when the post is built, then the
 * post is one abortable `sendMessage` with the text as written (no
 * `parse_mode`), into the topic if the thread names one, also in a private chat.
 *
 * Delivery is at least once. The Bot API takes no nonce or idempotency
 * parameter and chamvi keeps no record of what it sent under a key, so this
 * transport drops no duplicate. What keeps a message from going out twice is
 * core's effect record (by run, channel and message key; an approval: its
 * `notifiedAt`), which a replayed call finds instead of sending, and that a
 * post is one request, never retried here, whatever Telegram answers. What
 * nothing covers is an answer that is lost after Telegram took the message (a
 * timeout, a network failure, a crash before the record): a caller that tries
 * again then posts a second message.
 */
export function createTelegramSender(options: TelegramSenderOptions): (send: TelegramSend) => ChatPlatformPost {
    return ({ threadId, text }) => {
        const { chatId, topicId } = readTelegramTarget(threadId);
        const payload = {
            chat_id: chatId,
            ...(topicId === undefined ? {} : { message_thread_id: topicId }),
            text,
            link_preview_options: { is_disabled: true },
        };

        return async (signal) => {
            try {
                return await options.api.call<unknown>(SEND_METHOD, payload, signal);
            } catch (error) {
                if (error instanceof TelegramRequestError) {
                    throw new ChamviError({ message: describeTelegramSendFailure(error), code: CHAT_REQUEST_ERROR_CODE });
                }

                throw error;
            }
        };
    };
}
