/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { createTelegramAdapter } from '@chat-adapter/telegram';
import type { TelegramMessage } from '@chat-adapter/telegram';
import { ConsoleLogger } from 'chat';
import { describe, expect, it } from 'vitest';
import { toChatMessage } from '../../../src/telegram/message.ts';
import { identityOf } from '../../../src/telegram/policy.ts';
import {
    ACCOUNT,
    BOT,
    USER,
    groupMessage,
    mediaMessage,
    mentionEntity,
    telegramMessage,
} from '../../utils/telegram.ts';

const adapter = createTelegramAdapter({
    botToken: () => Promise.reject(new Error('refused')),
    apiUrl: 'https://telegram.invalid',
    mode: 'webhook',
    secretToken: 'secret',
    allowUnverifiedWebhooks: false,
    mentionOnReply: false,
    allowedUserIds: [],
    userName: 'chamvi',
    logger: new ConsoleLogger('error'),
});

function parse(message: TelegramMessage) {
    const identity = identityOf(message, { account: ACCOUNT, bot: { id: String(BOT.id), username: BOT.username } })!;

    return toChatMessage(adapter, message, identity, String(BOT.id));
}

/** What the bot wrote first in topic 7. */
const topicRoot = telegramMessage({
    message_id: 7,
    from: BOT,
    text: 'private topic text',
});

describe('toChatMessage', () => {
    it('keeps the adapter\'s text, author and sent date and takes the thread id and the mention verdict from the identity', () => {
        const message = parse(groupMessage({
            message_id: 42,
            text: `@${BOT.username} hello world`,
            entities: [...mentionEntity(), {
                type: 'bold',
                offset: 18,
                length: 5,
            }],
            is_topic_message: true,
            message_thread_id: 7,
        }));

        expect(message.id).toBe('-1001234567890:42');
        expect(message.threadId).toBe('telegram:-1001234567890:7');
        expect(message.text).toBe('@chamvi_bot hello **world**');
        expect(message.author).toMatchObject({ userId: String(USER), isMe: false });
        expect(message.metadata.dateSent).toEqual(new Date(1_798_106_400_000));
        expect(message.isMention).toBe(true);
        // the adapter would take its userName in plain text for a mention
        expect(parse(groupMessage({ text: '@chamvi hello' })).isMention).toBe(false);
    });

    it('carries the bot in the id, except in a supergroup, whose message ids every bot shares', () => {
        expect(parse(telegramMessage({ message_id: 42 })).id).toBe(`${BOT.id}:${USER}:42`);
        expect(parse(groupMessage({
            message_id: 42,
            chat: {
                id: -77,
                type: 'group',
                title: 'Team',
            },
        })).id).toBe(`${BOT.id}:-77:42`);
        expect(parse(groupMessage({ message_id: 42 })).id).toBe('-1001234567890:42');
    });

    it('drops fetchData from every attachment', () => {
        const message = parse(mediaMessage({
            voice: {
                file_id: 'v1',
                file_unique_id: 'u1',
                duration: 4,
            },
        }));

        expect(message.attachments).toHaveLength(1);
        expect(message.attachments[0]).not.toHaveProperty('fetchData');
    });

    it('reduces a quoted message to its id', () => {
        const { replyTo } = parse(telegramMessage({
            reply_to_message: telegramMessage({
                message_id: 9,
                text: 'the quoted text',
                photo: [{
                    file_id: 'p',
                    file_unique_id: 'p',
                    width: 1,
                    height: 1,
                }],
            }),
        }));

        expect(replyTo).toMatchObject({
            id: `${USER}:9`,
            text: '',
            attachments: [],
            raw: undefined,
        });
        expect(JSON.stringify(replyTo)).not.toContain('the quoted text');
    });

    it('a reply to a message of another chat or to a story is a quote without an id', () => {
        expect(parse({ ...telegramMessage(), external_reply: {} } as TelegramMessage).replyTo?.id).toBe('');
        expect(parse({ ...telegramMessage(), reply_to_story: {} } as TelegramMessage).replyTo?.id).toBe('');
        expect(parse(telegramMessage()).replyTo).toBeUndefined();
    });

    it('a topic message that carries the topic\'s first message quotes nothing; a reply to another message there does', () => {
        const topic = { is_topic_message: true, message_thread_id: 7 };

        expect(parse(telegramMessage({ ...topic, reply_to_message: topicRoot })).replyTo).toBeUndefined();
        expect(parse(telegramMessage({
            ...topic,
            reply_to_message: { ...topicRoot, message_id: 8 },
        })).replyTo?.id).toBe(`${USER}:8`);
        // outside a topic the same ids are a real reply
        expect(parse(telegramMessage({ message_thread_id: 7, reply_to_message: topicRoot })).replyTo?.id).toBe(`${USER}:7`);
    });
});
