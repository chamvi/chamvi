/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { createTelegramAdapter } from '@chat-adapter/telegram';
import type { TelegramMessage } from '@chat-adapter/telegram';
import { describe, expect, it } from 'vitest';
import {
    identityOf,
    isAllowed,
    isTelegramChatId,
    isTelegramUserId,
    resolvePolicy,
} from '../../../src/telegram/policy.ts';
import type { TelegramIdentity } from '../../../src/telegram/types.ts';
import {
    BOT,
    GROUP,
    OTHER_USER,
    USER,
    telegramMessage,
} from '../../utils/telegram.ts';

const CTX = { account: 'support', bot: { id: String(BOT.id), username: BOT.username } };
const CHAT = {
    id: GROUP,
    type: 'supergroup' as const,
    title: 'team',
};

function identify(input: Partial<TelegramMessage> = {}): TelegramIdentity | undefined {
    return identityOf(telegramMessage(input), CTX);
}

/** A group message whose `part` is an entity of `type`. */
function withEntity(text: string, type: string, part: string = text, patch: Record<string, unknown> = {}): Partial<TelegramMessage> {
    return {
        chat: CHAT,
        text,
        entities: [{
            type,
            offset: text.indexOf(part),
            length: part.length,
            ...patch,
        }],
    };
}

describe('resolvePolicy', () => {
    it('resolvePolicy defaults chats to [] and requireMention to true and refuses a non-array, a number, a negative user id and a positive chat id, naming the option and never the value', () => {
        expect(resolvePolicy({ users: [String(USER)] })).toEqual({
            users: [String(USER)],
            chats: [],
            requireMention: true,
        });

        for (const [policy, message] of [
            [undefined, 'createTelegramChat: policy is required: list the allowed users.'],
            [{}, 'createTelegramChat: policy.users must be an array of Telegram user ids.'],
            [{ users: '98765' }, 'createTelegramChat: policy.users must be an array of Telegram user ids.'],
            [{ users: [98765] }, 'createTelegramChat: policy.users[0] must be a Telegram user id (digits).'],
            [{ users: ['1', '-98765'] }, 'createTelegramChat: policy.users[1] must be a Telegram user id (digits).'],
            [{ users: ['@ada'] }, 'createTelegramChat: policy.users[0] must be a Telegram user id (digits).'],
            [{ users: [], chats: '-98765' }, 'createTelegramChat: policy.chats must be an array of Telegram group ids.'],
            [{ users: [], chats: ['98765'] }, 'createTelegramChat: policy.chats[0] must be a Telegram group id (a minus sign and digits).'],
            [{ users: [], requireMention: 'false' }, 'createTelegramChat: policy.requireMention must be a boolean.'],
        ] as const) {
            expect(() => resolvePolicy(policy)).toThrow(expect.objectContaining({ message, code: 'invalid_agent_definition' }));
        }
    });

    it('checks the form of ids beyond 32 bits', () => {
        expect(isTelegramUserId('7123456789')).toBe(true);
        expect(isTelegramChatId('-1001234567890')).toBe(true);

        for (const value of ['', '0', '01', '1e3', ' 1', '1\n', 1]) {
            expect(isTelegramUserId(value)).toBe(false);
        }

        for (const value of ['', '-0', '-', '1', '@team', -1]) {
            expect(isTelegramChatId(value)).toBe(false);
        }
    });
});

describe('identityOf', () => {
    it('a private message is direct, with the thread telegram:<user id> and the sender as author', () => {
        expect(identify()).toEqual({
            account: 'support',
            chat: `telegram:${USER}`,
            chatId: String(USER),
            author: String(USER),
            direct: true,
            mentioned: false,
        });
    });

    it('a private topic is direct too, with its own thread', () => {
        expect(identify({ is_topic_message: true, message_thread_id: 7 })).toMatchObject({
            chat: `telegram:${USER}:7`,
            chatId: String(USER),
            topic: 7,
            author: String(USER),
            direct: true,
        });
    });

    it('a group message carries its chat id; a topic message its topic and the thread telegram:<chat>:<topic>', () => {
        expect(identify({ chat: CHAT })).toMatchObject({
            chat: `telegram:${GROUP}`,
            chatId: String(GROUP),
            author: String(USER),
            direct: false,
        });
        expect(identify({
            chat: CHAT,
            is_topic_message: true,
            message_thread_id: 7,
        })).toMatchObject({
            chat: `telegram:${GROUP}:7`,
            chatId: String(GROUP),
            topic: 7,
        });
        // a reply thread of a group without topics is no topic
        expect(identify({ chat: CHAT, message_thread_id: 7 })).not.toHaveProperty('topic');
    });

    it('the thread id equals the adapter\'s parseMessage().threadId for a private chat, a group and a topic', () => {
        const adapter = createTelegramAdapter({
            botToken: () => Promise.reject(new Error('no token')),
            mode: 'webhook',
            secretToken: 'secret',
            userName: 'chamvi',
        });

        for (const input of [
            {},
            { is_topic_message: true, message_thread_id: 7 },
            { chat: CHAT },
            { chat: CHAT, message_thread_id: 7 },
            {
                chat: CHAT,
                is_topic_message: true,
                message_thread_id: 7,
            },
        ] satisfies Partial<TelegramMessage>[]) {
            expect(identify(input)?.chat).toBe(adapter.parseMessage(telegramMessage(input)).threadId);
        }
    });

    it.each([undefined, null, '3', NaN, -1, 1.5, Infinity])('a voice note with the duration %s has no identity: its length cannot be checked', (duration) => {
        expect(identify({ text: undefined, voice: { file_id: 'voice-1', duration } as never })).toBeUndefined();
        expect(identify({ text: undefined, voice: { file_id: 'voice-1', duration: 0 } })).toBeDefined();
    });

    it('answers undefined for a bot sender, the bot itself, a sender_chat, a channel, a business message, a photo, a sticker, a voice with a caption, and a message without from', () => {
        const voice = { file_id: 'voice-1', duration: 3 };

        expect(identify({ text: undefined, voice })).toBeDefined();

        for (const input of [
            {
                from: {
                    id: OTHER_USER,
                    is_bot: true,
                    first_name: 'other',
                },
            },
            { from: BOT },
            { from: { ...BOT, is_bot: false } },
            { chat: CHAT, sender_chat: CHAT },
            { chat: { id: GROUP, type: 'channel' } },
            { business_connection_id: 'business' },
            {
                text: undefined,
                caption: 'look',
                photo: [{
                    file_id: 'p',
                    width: 1,
                    height: 1,
                }],
            },
            { text: undefined, sticker: { file_id: 's', emoji: '👍' } },
            {
                text: undefined,
                voice,
                caption: 'listen',
            },
            { from: undefined },
        ] as Partial<TelegramMessage>[]) {
            expect(identify(input), JSON.stringify(input)).toBeUndefined();
        }
    });

    it('answers undefined for ids it cannot compare exactly or that do not fit the chat type', () => {
        const from = telegramMessage().from!;

        for (const input of [
            { from: { ...from, id: 2 ** 53 } },
            { from: { ...from, id: String(USER) } },
            { chat: { id: -(2 ** 53), type: 'supergroup' } },
            { chat: { id: OTHER_USER, type: 'private' } },
            { chat: { id: USER, type: 'group' } },
            { is_topic_message: true },
            { is_topic_message: true, message_thread_id: 1.5 },
        ] as Partial<TelegramMessage>[]) {
            expect(identify(input), JSON.stringify(input)).toBeUndefined();
        }

        expect(identityOf(null as never, CTX)).toBeUndefined();
        expect(identify({ from: { ...from, id: 7_123_456_789 }, chat: { id: 7_123_456_789, type: 'private' } })?.author).toBe('7123456789');
    });
});

describe('the mention rule', () => {
    it.each(['@chamvi_bot hi', '@CHAMVI_BOT hi', '/start@chamvi_bot'])('is mentioned by %s (an entity)', (text) => {
        const [part = ''] = text.split(' ');

        expect(identify(withEntity(text, part.startsWith('/') ? 'bot_command' : 'mention', part))?.mentioned).toBe(true);
    });

    it('is mentioned by a text_mention of the bot id and by a reply to a message of the bot', () => {
        expect(identify(withEntity('chamvi hi', 'text_mention', 'chamvi', { user: BOT }))?.mentioned).toBe(true);
        expect(identify({ chat: CHAT, reply_to_message: telegramMessage({ from: BOT }) })?.mentioned).toBe(true);
        // a reply thread outside a topic: its root may be the bot's message itself
        expect(identify({
            chat: CHAT,
            message_thread_id: 7,
            reply_to_message: telegramMessage({ message_id: 7, from: BOT }),
        })?.mentioned).toBe(true);
        expect(identify({
            chat: CHAT,
            is_topic_message: true,
            message_thread_id: 7,
            reply_to_message: telegramMessage({ message_id: 8, from: BOT }),
        })?.mentioned).toBe(true);
    });

    it('is not mentioned by @chamvi_bot2, by the name without an entity, by a reply to another user, or by the implicit reply of a topic message to its topic root', () => {
        for (const input of [
            withEntity('@chamvi_bot2 hi', 'mention', '@chamvi_bot2'),
            withEntity('/start@chamvi_bot2', 'bot_command'),
            withEntity('/start', 'bot_command'),
            withEntity('ada hi', 'text_mention', 'ada', { user: telegramMessage().from }),
            withEntity('@chamvi_bot', 'code'),
            { chat: CHAT, text: '@chamvi_bot hi' },
            { chat: CHAT, reply_to_message: telegramMessage() },
            {
                chat: CHAT,
                is_topic_message: true,
                message_thread_id: 7,
                reply_to_message: telegramMessage({ message_id: 7, from: BOT }),
            },
            { chat: CHAT, entities: [null] as never },
        ] satisfies Partial<TelegramMessage>[]) {
            expect(identify(input)?.mentioned, JSON.stringify(input)).toBe(false);
        }
    });

    it('ignores an entity whose offset or length is no non-negative safe integer', () => {
        const text = 'hi @chamvi_bot';

        for (const patch of [
            // String.prototype.slice would count from the end, or read a missing one as 0
            { offset: -11 },
            { offset: '3' },
            { offset: 3.5 },
            { offset: 3, length: Infinity },
        ]) {
            expect(identify(withEntity(text, 'mention', '@chamvi_bot', patch))?.mentioned, JSON.stringify(patch)).toBe(false);
        }
    });

    it('reads the mention at its UTF-16 offset after an emoji', () => {
        const input = withEntity('👍👍 @chamvi_bot hi', 'mention', '@chamvi_bot');

        expect(input.entities?.[0]?.offset).toBe(5);
        expect(identify(input)?.mentioned).toBe(true);
    });
});

describe('isAllowed', () => {
    const policy = resolvePolicy({ users: [String(USER)], chats: [String(GROUP)] });
    const other = { ...telegramMessage().from!, id: OTHER_USER };

    it('allows a private message only from a listed user', () => {
        expect(isAllowed(policy, identify()!)).toBe(true);
        expect(isAllowed(policy, identify({ is_topic_message: true, message_thread_id: 7 })!)).toBe(true);
        expect(isAllowed(policy, identify({ from: other, chat: { id: OTHER_USER, type: 'private' } })!)).toBe(false);
        expect(isAllowed(resolvePolicy({ users: [] }), identify()!)).toBe(false);
    });

    it('allows a group message only in a listed chat, from a listed user, and with requireMention only when mentioned', () => {
        const mention = withEntity('@chamvi_bot hi', 'mention', '@chamvi_bot');

        expect(isAllowed(policy, identify(mention)!)).toBe(true);
        expect(isAllowed(policy, identify({
            ...mention,
            is_topic_message: true,
            message_thread_id: 7,
        })!)).toBe(true);
        expect(isAllowed(policy, identify({ chat: CHAT })!)).toBe(false);
        expect(isAllowed(policy, identify({ ...mention, from: other })!)).toBe(false);
        expect(isAllowed(policy, identify({ ...mention, chat: { id: -42, type: 'group' } })!)).toBe(false);
        expect(isAllowed(resolvePolicy({ users: [String(USER)] }), identify(mention)!)).toBe(false);
    });

    it('allows an unmentioned group message with requireMention false', () => {
        const open = resolvePolicy({
            users: [String(USER)],
            chats: [String(GROUP)],
            requireMention: false,
        });

        expect(isAllowed(open, identify({ chat: CHAT })!)).toBe(true);
        expect(isAllowed(open, identify({ chat: CHAT, from: other })!)).toBe(false);
    });
});
