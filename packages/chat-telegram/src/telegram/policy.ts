/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { TelegramMessage } from '@chat-adapter/telegram';
import { InvalidAgentDefinitionError } from '@chamvi/core';
import { isObject } from 'smob';
import { TELEGRAM_ADAPTER_NAME } from './constants.ts';
import type { TelegramBot, TelegramIdentity, TelegramPolicy } from './types.ts';

const USER_ID = /^[1-9]\d{0,18}$/;

const CHAT_ID = /^-[1-9]\d{0,18}$/;

/** Whether `value` has the form of a Telegram user id. */
export function isTelegramUserId(value: unknown): boolean {
    return typeof value === 'string' && USER_ID.test(value);
}

/** Whether `value` has the form of a group or supergroup chat id (negative). */
export function isTelegramChatId(value: unknown): boolean {
    return typeof value === 'string' && CHAT_ID.test(value);
}

function invalid(message: string): InvalidAgentDefinitionError {
    return new InvalidAgentDefinitionError(`createTelegramChat: ${message}`);
}

/** A list of ids; the error names the option and the index, never the value. */
function readTelegramIds(
    value: unknown,
    option: string,
    rule: {
        list: string;
        entry: string;
        matches: (entry: unknown) => boolean
    },
): string[] {
    if (!Array.isArray(value)) {
        throw invalid(`${option} must be an array of ${rule.list}.`);
    }

    return value.map((entry: unknown, index) => {
        if (!rule.matches(entry)) {
            throw invalid(`${option}[${index}] must be ${rule.entry}.`);
        }

        return entry as string;
    });
}

/** Checks the policy (InvalidAgentDefinitionError naming the option): ids only, deny by default. */
export function resolvePolicy(policy: unknown): Required<TelegramPolicy> {
    if (!isObject(policy)) {
        throw invalid('policy is required: list the allowed users.');
    }

    const requireMention = policy.requireMention ?? true;

    if (typeof requireMention !== 'boolean') {
        throw invalid('policy.requireMention must be a boolean.');
    }

    return {
        users: readTelegramIds(policy.users, 'policy.users', {
            list: 'Telegram user ids',
            entry: 'a Telegram user id (digits)',
            matches: isTelegramUserId,
        }),
        chats: readTelegramIds(policy.chats ?? [], 'policy.chats', {
            list: 'Telegram group ids',
            entry: 'a Telegram group id (a minus sign and digits)',
            matches: isTelegramChatId,
        }),
        requireMention,
    };
}

/** Whether an entity Telegram marked names the bot; the text alone never does. */
function hasBotEntity(message: TelegramMessage, bot: TelegramBot): boolean {
    const { text, entities } = message;

    if (typeof text !== 'string' || !Array.isArray(entities)) {
        return false;
    }

    const name = `@${bot.username.toLowerCase()}`;

    return entities.some((entity: unknown) => {
        if (!isObject(entity)) {
            return false;
        }

        if (entity.type === 'text_mention') {
            return isObject(entity.user) && String(entity.user.id) === bot.id;
        }

        const { offset, length } = entity;

        if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(length) || offset < 0 || length < 0) {
            return false;
        }

        // offsets and lengths count UTF-16 code units, as JavaScript strings do
        const part = text.slice(offset, offset + length).toLowerCase();

        return entity.type === 'mention' ? part === name : entity.type === 'bot_command' && part.endsWith(name);
    });
}

/**
 * Whether the message replies to one of the bot's. A topic message that
 * replies to nothing carries the topic's first message as `reply_to_message`
 * ((verify): from the adapter, not in the Bot API documentation), which
 * addresses nobody. Outside a topic, `message_thread_id` is the root of a
 * reply thread, so an equal id there is a real reply.
 */
function isReplyToBot(message: TelegramMessage, bot: TelegramBot): boolean {
    const reply = message.reply_to_message;

    if (!isObject(reply) || !isObject(reply.from) || String(reply.from.id) !== bot.id) {
        return false;
    }

    return !(message.is_topic_message === true && reply.message_id === message.message_thread_id);
}

/** A voice note whose length is known: without it the bound on its seconds could not refuse it before the download. */
function isTelegramVoiceNote(voice: unknown): boolean {
    return isObject(voice) && Number.isSafeInteger(voice.duration) && voice.duration >= 0;
}

/** Only what a person wrote or said: a text, or a voice note without a caption. */
function isTelegramUserContent(message: TelegramMessage): boolean {
    return typeof message.text === 'string' || (isTelegramVoiceNote(message.voice) && message.caption === undefined);
}

/**
 * The identity of a raw message, or undefined for one that must start
 * nothing: another bot's or the bot's own, one sent on behalf of a chat (an
 * anonymous admin, a linked channel), a channel or business message, any
 * other kind than text and voice. It reads ids, flags and entities of the raw
 * message, before anything parses it. A topic has its own `chat`, also in a
 * private chat, where it stays `direct` with the same author.
 */
export function identityOf(message: TelegramMessage, ctx: { account: string; bot: TelegramBot }): TelegramIdentity | undefined {
    if (!isObject(message) || !isObject(message.chat) || !isObject(message.from)) {
        return undefined;
    }

    const { chat, from } = message as TelegramMessage & { from: NonNullable<TelegramMessage['from']> };

    if (
        from.is_bot !== false ||
        String(from.id) === ctx.bot.id ||
        ('sender_chat' in message && message.sender_chat !== undefined) ||
        message.business_connection_id !== undefined ||
        !isTelegramUserContent(message)
    ) {
        return undefined;
    }

    // an id beyond the safe integers was rounded by JSON.parse: it could equal another one's
    if (!Number.isSafeInteger(from.id) || !Number.isSafeInteger(chat.id)) {
        return undefined;
    }

    const direct = chat.type === 'private';

    if (direct ? chat.id !== from.id : !((chat.type === 'group' || chat.type === 'supergroup') && chat.id < 0)) {
        return undefined;
    }

    const topic = message.is_topic_message === true ? message.message_thread_id : undefined;

    if (message.is_topic_message === true && !(Number.isSafeInteger(topic) && topic! > 0)) {
        return undefined;
    }

    const chatId = String(chat.id);

    return {
        account: ctx.account,
        chat: `${TELEGRAM_ADAPTER_NAME}:${chatId}${topic === undefined ? '' : `:${topic}`}`,
        chatId,
        ...(topic === undefined ? {} : { topic }),
        author: String(from.id),
        direct,
        mentioned: hasBotEntity(message, ctx.bot) || isReplyToBot(message, ctx.bot),
    };
}

/** Whether the policy lets the identity start runs: its user always, in a group also the chat and the mention. */
export function isAllowed(policy: Required<TelegramPolicy>, identity: TelegramIdentity): boolean {
    if (!policy.users.includes(identity.author)) {
        return false;
    }

    return identity.direct ||
        (policy.chats.includes(identity.chatId) && (!policy.requireMention || identity.mentioned));
}
