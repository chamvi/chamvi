/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { TelegramAdapter, TelegramMessage } from '@chat-adapter/telegram';
import type { ChatAudioAttachment } from '@chamvi/chat';
import { Message, parseMarkdown } from 'chat';
import type { Attachment } from 'chat';
import { TELEGRAM_VOICE_MEDIA_TYPE } from './constants.ts';
import type { TelegramIdentity } from './types.ts';

/**
 * The quote of a reply, reduced to the quoted message's id (`''` for one of
 * another chat or a story), else undefined. A topic message that replies to
 * nothing carries the topic's first message as `reply_to_message` (see
 * isReplyToBot()): no quote, or no message in a private topic could answer an
 * approval.
 */
function quotedTelegramMessageOf(parsed: Message<unknown>, message: TelegramMessage, threadId: string): Message<unknown> | undefined {
    const isForeign = ('external_reply' in message && message.external_reply !== undefined) ||
        ('reply_to_story' in message && message.reply_to_story !== undefined);
    const isTopicRoot = message.is_topic_message === true &&
        message.reply_to_message?.message_id === message.message_thread_id;
    const id = isTopicRoot ? undefined : parsed.replyTo?.id;

    if (id === undefined && !isForeign) {
        return undefined;
    }

    return new Message<unknown>({
        id: id ?? '',
        threadId,
        text: '',
        formatted: parseMarkdown(''),
        raw: undefined,
        author: {
            userId: '',
            userName: '',
            fullName: '',
            isBot: false,
            isMe: false,
        },
        metadata: { dateSent: new Date(0), edited: false },
        attachments: [],
    });
}

function withoutDownload(attachment: Attachment): Attachment {
    const copy = { ...attachment };

    delete copy.fetchData;

    return copy;
}

function voiceAttachmentOf(voice: NonNullable<TelegramMessage['voice']>, download: (fileId: string) => Promise<Buffer>): ChatAudioAttachment {
    const {
        duration,
        file_id: fileId,
        file_size: size,
        mime_type: mimeType,
    } = voice;

    return {
        type: 'audio',
        mimeType: mimeType ?? TELEGRAM_VOICE_MEDIA_TYPE,
        ...(size === undefined ? {} : { size }),
        ...(duration === undefined ? {} : { durationSeconds: duration }),
        fetchData: () => download(fileId),
    };
}

/**
 * The adapter's `<chat id>:<message id>`, with the bot in front unless the
 * chat is a supergroup. Telegram counts the messages of a private chat and a
 * basic group per bot, so after the connection got another bot a new message
 * would pass for an old one's redelivery. A supergroup has one count for all:
 * there two bots name the same message, which must start one run.
 */
function telegramMessageIdOf(id: string, message: TelegramMessage, bot: string): string {
    return message.chat.type === 'supergroup' ? id : `${bot}:${id}`;
}

/**
 * The Chat SDK message of an allowed raw message: the adapter's public
 * parseMessage() (its `text` is Markdown), rebuilt with an id of its own
 * (telegramMessageIdOf()), the identity's thread
 * id and mention verdict (the adapter takes its own userName in plain text
 * for a mention) and without the adapter's downloads, which take no signal
 * and go through the global fetch. With `download` a voice note gets that one,
 * its duration and size from the raw message.
 */
export function toChatMessage(
    adapter: Pick<TelegramAdapter, 'parseMessage'>,
    message: TelegramMessage,
    identity: TelegramIdentity,
    bot: string,
    download?: (fileId: string) => Promise<Buffer>,
): Message<unknown> {
    const parsed: Message<unknown> = adapter.parseMessage(message);
    const replyTo = quotedTelegramMessageOf(parsed, message, identity.chat);

    return new Message<unknown>({
        id: telegramMessageIdOf(parsed.id, message, bot),
        threadId: identity.chat,
        text: parsed.text,
        formatted: parsed.formatted,
        raw: parsed.raw,
        author: parsed.author,
        metadata: parsed.metadata,
        attachments: download && message.voice ?
            [voiceAttachmentOf(message.voice, download)] :
            parsed.attachments.map((attachment) => withoutDownload(attachment)),
        ...(replyTo ? { replyTo } : {}),
        isMention: identity.mentioned,
        links: parsed.links,
    });
}
