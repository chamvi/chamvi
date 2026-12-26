/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    isGroupStatusMessage,
    isJidGroup,
    isLidUser,
    isPnUser,
    jidNormalizedUser,
    normalizeMessageContent,
    toNumber,
} from 'baileys';
import type { BaileysEventMap, WAMessage, WAMessageContent } from 'baileys';
import { Message, parseMarkdown, toPlainText } from 'chat';
import type {
    AdapterPostableMessage,
    Attachment,
    ChatInstance,
    RawMessage,
} from 'chat';
import { ChamviError, ValidationError } from '@chamvi/errors';
import { isObject } from 'smob';
import { CHAT_REQUEST_ERROR_CODE } from '@chamvi/chat';
import type { ChatAudioAttachment } from '@chamvi/chat';
import { WHATSAPP_ADAPTER_NAME } from './constants.ts';
import { createWhatsAppConnection } from './connection.ts';
import { contextInfoOf, downloadWhatsAppMedia } from './helpers/index.ts';
import { resolveIdentity } from './policy.ts';
import type {
    WhatsAppAdapter,
    WhatsAppAdapterOptions,
    WhatsAppIdentity,
    WhatsAppSocket,
} from './types.ts';

const THREAD_PREFIX = `${WHATSAPP_ADAPTER_NAME}:`;

/**
 * The media kinds a message may carry: refused by the intake and never
 * downloaded, except audio (a voice note), which the channel may download on
 * demand (`fetchData`) once the policy allowed it.
 */
const MEDIA = [
    ['imageMessage', 'image'],
    ['videoMessage', 'video'],
    ['ptvMessage', 'video'],
    ['audioMessage', 'audio'],
    ['documentMessage', 'file'],
    ['stickerMessage', 'image'],
] as const;

/** What the adapter reads of a media message: its type and caption, and of audio its size and duration; never its bytes. */
type MediaFields = {
    mimetype?: string | null;
    caption?: string | null;
    /** a number or a protobuf Long */
    fileLength?: Parameters<typeof toNumber>[0];
    seconds?: number | null;
};

function unsupported(method: string): ChamviError {
    return new ChamviError({
        code: CHAT_REQUEST_ERROR_CODE,
        message: `The WhatsApp adapter does not support ${method}.`,
    });
}

function isChatJid(jid: string): boolean {
    return isJidGroup(jid) === true || isPnUser(jid) === true || isLidUser(jid) === true;
}

/** The thread id of a chat jid. */
export function encodeWhatsAppThread(jid: string): string {
    return THREAD_PREFIX + jid;
}

/** The chat jid of a thread id; ValidationError for anything that is no WhatsApp chat. */
export function decodeWhatsAppThread(threadId: string): string {
    const jid = typeof threadId === 'string' && threadId.startsWith(THREAD_PREFIX) ? threadId.slice(THREAD_PREFIX.length) : '';

    if (!isChatJid(jid) || jidNormalizedUser(jid) !== jid) {
        throw new ValidationError('The thread is no WhatsApp chat (a user or group jid).');
    }

    return jid;
}

/** What a voice note adds to its audio attachment: the reported size and duration, and the lazy download. */
function audioFieldsOf(media: MediaFields, fetchData: () => Promise<Buffer>): Partial<ChatAudioAttachment> {
    const size = media.fileLength === null || media.fileLength === undefined ? 0 : toNumber(media.fileLength);

    return {
        ...(Number.isFinite(size) && size > 0 ? { size } : {}),
        ...(typeof media.seconds === 'number' && media.seconds > 0 ? { durationSeconds: media.seconds } : {}),
        fetchData,
    };
}

/**
 * The text and the media of a message's content; undefined for content that
 * is neither (reactions, protocol messages). `fetchAudio` downloads the
 * message's audio when called: never here.
 */
function readContent(
    content: WAMessageContent | undefined,
    fetchAudio: () => Promise<Buffer>,
): { text: string; attachments: Attachment[] } | undefined {
    if (!content) {
        return undefined;
    }

    const attachments: Attachment[] = [];
    let caption: string | undefined;

    for (const [field, type] of MEDIA) {
        const media: MediaFields | null | undefined = content[field];

        if (isObject(media)) {
            attachments.push({
                type,
                ...(typeof media.mimetype === 'string' ? { mimeType: media.mimetype } : {}),
                ...(field === 'audioMessage' ? audioFieldsOf(media, fetchAudio) : {}),
            });
            caption ??= typeof media.caption === 'string' ? media.caption : undefined;
        }
    }

    const text = content.conversation ?? content.extendedTextMessage?.text ?? caption;

    if (typeof text !== 'string' && attachments.length === 0) {
        return undefined;
    }

    return { text: text ?? '', attachments };
}

/**
 * The message a swipe reply quotes, as far as WhatsApp names it: only its
 * id (and its sender, when given) is known, so text, time and raw stay empty.
 * A quote is the quoted content (`quotedMessage`) or a quoted id; one without
 * a usable id gets the id `''`, which never names an approval (it must not
 * fall back to the one open). Undefined without a quote (a mention only).
 */
function quotedOf(content: WAMessageContent | undefined, threadId: string): Message<unknown> | undefined {
    const info = contextInfoOf(content);
    const stanzaId = info?.stanzaId;
    const id = typeof stanzaId === 'string' ? stanzaId : '';

    if (id.length === 0 && (info?.quotedMessage === undefined || info.quotedMessage === null)) {
        return undefined;
    }

    return new Message<unknown>({
        id,
        threadId,
        text: '',
        formatted: parseMarkdown(''),
        raw: undefined,
        author: {
            // a display value the sender's client fills in: never use it for a trust decision
            userId: typeof info?.participant === 'string' ? info.participant : '',
            userName: '',
            fullName: '',
            isBot: false,
            isMe: false,
        },
        metadata: { dateSent: new Date(0), edited: false },
        attachments: [],
    });
}

/** The phone number jid the socket is logged in as, without the device. */
function ownJidOf(socket: WhatsAppSocket | undefined): string | undefined {
    const id = socket?.user?.id;

    return id ? jidNormalizedUser(id) : undefined;
}

function textOf(message: AdapterPostableMessage): string {
    if (typeof message === 'string') {
        return message;
    }

    if (isObject(message) && 'raw' in message && typeof message.raw === 'string') {
        return message.raw;
    }

    if (isObject(message) && 'markdown' in message && typeof message.markdown === 'string') {
        return message.markdown;
    }

    throw new ValidationError('The WhatsApp adapter sends text only (a string, raw or markdown).');
}

/**
 * The Chat SDK adapter of WhatsApp Web, on Baileys' public socket API.
 * `initialize` only takes the ChatInstance: no auth, no socket. The socket
 * comes from `connection.connect()` (the channel's `connect`), and every
 * text or media message of a direct chat or a group goes to
 * `chat.processMessage` with its resolved identity kept beside it
 * (`identityOf`). Sends go to the jid of the thread id `whatsapp:<jid>` and
 * only while the connection is open.
 */
export function createWhatsAppAdapter(options: WhatsAppAdapterOptions): WhatsAppAdapter {
    let chat: ChatInstance | undefined;
    const download = options.downloadMedia ?? downloadWhatsAppMedia;
    const identities = new WeakMap<Message, WhatsAppIdentity | undefined>();
    const accounts = new WeakMap<Message, string>();

    const report = (error: unknown) => {
        try {
            options.onError(error);
        } catch {
            // contained
        }
    };

    // the adapter is referenced by the message handler before it exists
    let adapter!: WhatsAppAdapter;

    const handle = async (socket: WhatsAppSocket, raw: WAMessage): Promise<void> => {
        // a status post carries the group's jid and its author's, but nobody wrote it to the group chat
        if (isGroupStatusMessage(raw)) {
            return;
        }

        const content = normalizeMessageContent(raw.message);
        const read = readContent(content, async () => {
            const bytes = await download(raw, socket, { maxBytes: options.mediaMaxBytes });

            return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        });
        const remote = raw.key.remoteJid;
        const { id } = raw.key;

        if (!read || typeof remote !== 'string' || !isChatJid(remote) || typeof id !== 'string' || id.length === 0) {
            return;
        }

        const identity = await resolveIdentity(raw, content, socket, options.account);
        const group = isJidGroup(remote) === true;
        const from = (group ? raw.key.participant : remote) ?? '';
        // the Chat SDK needs an author id. Without an identity it is the raw sender id (a LID), or, for a
        // group message without participant, the group jid: a display value only, since allowMessage
        // denies every message without an identity before the policy or resolveInvoker sees an author
        const author = identity?.sender ?? (from ? jidNormalizedUser(from) : remote);
        const threadId = encodeWhatsAppThread(identity?.chat ?? jidNormalizedUser(remote));
        const seconds = toNumber(raw.messageTimestamp);
        const replyTo = quotedOf(content, threadId);
        const message = new Message<unknown>({
            id,
            threadId,
            text: read.text,
            formatted: parseMarkdown(read.text),
            raw,
            author: {
                userId: author,
                // WhatsApp has no verified display name: the payload names the sender by id only
                userName: '',
                fullName: '',
                isBot: false,
                isMe: raw.key.fromMe === true,
            },
            metadata: { dateSent: new Date(seconds > 0 ? seconds * 1000 : 0), edited: false },
            attachments: read.attachments,
            isMention: identity?.mentioned === true,
            ...(replyTo ? { replyTo } : {}),
        });

        const account = ownJidOf(socket);

        identities.set(message, identity);

        if (account !== undefined) {
            accounts.set(message, account);
        }

        if (!chat) {
            return;
        }

        // a refused or failed message is the channel's to report
        await chat.processMessage(adapter, threadId, message).catch(() => undefined);
    };

    const connection = createWhatsAppConnection({
        ...options,
        onMessages: (socket, upsert: BaileysEventMap['messages.upsert']) => {
            // only live messages: history and appends start nothing
            if (upsert.type !== 'notify') {
                return;
            }

            // one after another: the runs of a batch are created in its message order
            void (async () => {
                for (const raw of upsert.messages) {
                    await handle(socket, raw).catch(report);
                }
            })();
        },
    });

    const send = async (threadId: string, text: string, messageId?: string): Promise<RawMessage<unknown>> => {
        const jid = decodeWhatsAppThread(threadId);
        const socket = connection.socket();

        if (!socket) {
            throw new ChamviError({
                code: CHAT_REQUEST_ERROR_CODE,
                message: 'The WhatsApp connection is not open; nothing was sent.',
            });
        }

        const sent = await socket.sendMessage(jid, { text }, messageId ? { messageId } : undefined);

        return {
            id: sent?.key.id ?? messageId ?? '',
            threadId,
            raw: sent,
        };
    };

    adapter = {
        name: WHATSAPP_ADAPTER_NAME,
        userName: options.userName,
        connection,
        get botUserId() {
            return ownJidOf(connection.socket());
        },
        identityOf: (message) => identities.get(message),
        accountOf: (message) => accounts.get(message),
        send,
        async initialize(instance) {
            chat = instance;
        },
        disconnect: () => connection.close(),
        encodeThreadId: encodeWhatsAppThread,
        decodeThreadId: decodeWhatsAppThread,
        channelIdFromThreadId: (threadId) => threadId,
        isDM: (threadId) => !threadId.startsWith(THREAD_PREFIX) || isJidGroup(threadId.slice(THREAD_PREFIX.length)) !== true,
        parseMessage() {
            // messages reach the Chat through processMessage only
            throw unsupported('parseMessage');
        },
        async handleWebhook() {
            return new Response(null, { status: 404 });
        },
        postMessage: (threadId, message) => send(threadId, textOf(message)),
        editMessage: () => Promise.reject(unsupported('editMessage')),
        deleteMessage: () => Promise.reject(unsupported('deleteMessage')),
        addReaction: () => Promise.reject(unsupported('addReaction')),
        removeReaction: () => Promise.reject(unsupported('removeReaction')),
        startTyping: () => Promise.resolve(),
        // history is 0: nothing is fetched from the platform
        fetchMessages: () => Promise.resolve({ messages: [] }),
        async fetchThread(threadId) {
            return {
                id: threadId,
                channelId: threadId,
                isDM: adapter.isDM!(threadId),
                metadata: {},
            };
        },
        renderFormatted: (content) => toPlainText(content),
    };

    return adapter;
}
