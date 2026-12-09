/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type {
    Lock,
    QueueEntry,
    StateAdapter,
} from 'chat';
import type {
    BaileysEventMap,
    Contact,
    UserFacingSocketConfig,
    WAMessage,
    WAVersion,
} from 'baileys';
import { defineModelAgent } from '@chamvi/core';
import type {
    Agent,
    ConversationAccess,
    Engine,
} from '@chamvi/core';
import type { Run } from '@chamvi/core-kit';
import { createWhatsAppChat } from '@chamvi/chat-whatsapp';
import type {
    WhatsAppChatOptions,
    WhatsAppChatSetup,
    WhatsAppPairing,
    WhatsAppSocket,
    WhatsAppSocketFactory,
} from '@chamvi/chat-whatsapp';
import type { ChatChannel } from '@chamvi/chat';
import { ControllableClock, createTestEngine, textModel } from '@chamvi/test-kit';
import { createRecordingAuth } from './auth.ts';
import type { RecordingAuth } from './auth.ts';

/** The bot's own account. */
export const BOT_JID = '4900000000000@s.whatsapp.net';
export const BOT_LID = '900000000000@lid';
/** An allowed sender and a stranger. */
export const ALICE = '491701111111@s.whatsapp.net';
export const MALLORY = '491702222222@s.whatsapp.net';
export const GROUP = '120363000000000001@g.us';
/** The WhatsApp Web version the fixture's fake lookup names (no request goes out). */
export const WA_VERSION: WAVersion = [2, 3000, 1000000001];

type Listener = (arg: never) => void;

export type FakeSocket = Omit<WhatsAppSocket, 'user'> & {
    user: Contact | undefined;
    readonly config: UserFacingSocketConfig;
    readonly sent: Array<{
        jid: string;
        text: string;
        messageId?: string
    }>;
    readonly ended: number;
    /** LID -> phone number jid, what the socket's LID mapping store answers */
    readonly lids: Map<string, string>;
    /** answers sendMessage; default resolves with a message of the given (or a fresh) id */
    onSend?: (jid: string, text: string, messageId?: string) => Promise<WAMessage | undefined>;
    /** answers end(); default resolves at once */
    onEnd?: () => Promise<void>;
    emit<T extends keyof BaileysEventMap>(event: T, arg: BaileysEventMap[T]): void;
    listenerCount(): number;
    open(): void;
    close(statusCode: number): void;
    deliver(...messages: WAMessage[]): void;
};

export type FakeSockets = {
    factory: WhatsAppSocketFactory;
    readonly sockets: FakeSocket[];
    /** the last socket made */
    last(): FakeSocket;
    /** the next factory call throws `error` */
    failNext(error: unknown): void;
};

/** A socket factory of fake Baileys sockets: events are emitted by the test, nothing reaches a network. */
export function createFakeSockets(trace: string[] = []): FakeSockets {
    const sockets: FakeSocket[] = [];
    let failure: { error: unknown } | undefined;

    const factory: WhatsAppSocketFactory = (config) => {
        trace.push('connect');

        if (failure) {
            const { error } = failure;

            failure = undefined;

            throw error;
        }

        const listeners = new Map<string, Set<Listener>>();
        const sent: FakeSocket['sent'] = [];
        const lids = new Map<string, string>();
        let ended = 0;
        let count = 0;

        const socket: FakeSocket = {
            config,
            sent,
            lids,
            user: undefined as Contact | undefined,
            get ended() {
                return ended;
            },
            ev: {
                on(event, listener) {
                    const set = listeners.get(event) ?? new Set();

                    set.add(listener as Listener);
                    listeners.set(event, set);
                },
                off(event, listener) {
                    listeners.get(event)?.delete(listener as Listener);
                },
            },
            signalRepository: { lidMapping: { getPNForLID: async (lid: string) => lids.get(lid) ?? null } },
            async end() {
                trace.push('disconnect');
                ended += 1;
                await socket.onEnd?.();
            },
            async sendMessage(jid, content, options) {
                const text = 'text' in content && typeof content.text === 'string' ? content.text : '';
                const messageId = options?.messageId;

                sent.push({
                    jid,
                    text,
                    ...(messageId ? { messageId } : {}),
                });

                if (socket.onSend) {
                    return socket.onSend(jid, text, messageId);
                }

                count += 1;

                return {
                    key: {
                        remoteJid: jid,
                        fromMe: true,
                        id: messageId ?? `sent-${count}`,
                    },
                };
            },
            emit(event, arg) {
                for (const listener of listeners.get(event) ?? []) {
                    (listener as (value: typeof arg) => void)(arg);
                }
            },
            listenerCount() {
                return listeners.values().toArray().reduce((sum, set) => sum + set.size, 0);
            },
            open() {
                socket.user = {
                    id: '4900000000000:3@s.whatsapp.net',
                    lid: '900000000000:3@lid',
                };
                socket.emit('connection.update', { connection: 'open' });
            },
            close(statusCode) {
                socket.emit('connection.update', {
                    connection: 'close',
                    lastDisconnect: {
                        error: Object.assign(new Error('Connection Closed'), { output: { statusCode } }),
                        date: new Date(0),
                    },
                });
            },
            deliver(...messages) {
                socket.emit('messages.upsert', { messages, type: 'notify' });
            },
        };

        sockets.push(socket);

        return socket;
    };

    return {
        factory,
        sockets,
        last() {
            const socket = sockets.at(-1);

            if (!socket) {
                throw new Error('no socket was made');
            }

            return socket;
        },
        failNext(error) {
            failure = { error };
        },
    };
}

let sequence = 0;

/** An incoming WhatsApp text message (a group message when `chat` is a group jid). */
export function waMessage(input: {
    chat: string;
    text?: string;
    id?: string;
    participant?: string;
    participantAlt?: string;
    remoteJidAlt?: string;
    fromMe?: boolean;
    mentions?: string[];
    pushName?: string;
    image?: boolean;
    /** the message this one quotes (a swipe reply): its id, in a group its sender, and whether the quoted content comes along (default true) */
    quoted?: {
        id?: string | null;
        participant?: string;
        content?: boolean
    };
    /** seconds since the epoch; default a fixed time before the fixture clock */
    timestamp?: number;
}): WAMessage {
    sequence += 1;

    const text = input.text ?? 'hello';
    const contextInfo = input.mentions || input.quoted ?
        {
            ...(input.mentions ? { mentionedJid: input.mentions } : {}),
            ...(input.quoted ? {
                stanzaId: input.quoted.id,
                ...(input.quoted.participant ? { participant: input.quoted.participant } : {}),
                ...(input.quoted.content !== false ? { quotedMessage: { conversation: 'quoted' } } : {}),
            } : {}),
        } :
        undefined;
    let message: WAMessage['message'];

    if (input.image) {
        message = { imageMessage: { caption: text, mimetype: 'image/jpeg' } };
    } else if (contextInfo) {
        message = { extendedTextMessage: { text, contextInfo } };
    } else {
        message = { conversation: text };
    }

    return {
        key: {
            remoteJid: input.chat,
            fromMe: input.fromMe === true,
            id: input.id ?? `MSG${sequence}`,
            ...(input.participant ? { participant: input.participant } : {}),
            ...(input.participantAlt ? { participantAlt: input.participantAlt } : {}),
            ...(input.remoteJidAlt ? { remoteJidAlt: input.remoteJidAlt } : {}),
        },
        message,
        messageTimestamp: input.timestamp ?? 1_793_000_000,
        ...(input.pushName ? { pushName: input.pushName } : {}),
    };
}

export type WhatsAppFixture = {
    setup: WhatsAppChatSetup;
    channel: ChatChannel;
    auth: RecordingAuth;
    sockets: FakeSockets;
    trace: string[];
    clock: ControllableClock;
    engine: Engine;
    errors: unknown[];
    pairings: WhatsAppPairing[];
    access: ConversationAccess[];
    runs(): Promise<Run[]>;
};

export type WhatsAppFixtureInput = {
    patch?: Partial<WhatsAppChatOptions>;
    agents?: (channel: ChatChannel) => Agent[];
};

/** createWhatsAppChat() over the fake sockets and the recording auth, on an Engine with a memory store. */
export function createWhatsAppFixture(input: WhatsAppFixtureInput = {}): WhatsAppFixture {
    const trace: string[] = [];
    const clock = new ControllableClock(new Date('2026-11-01T09:00:00Z'));
    const auth = createRecordingAuth(trace);
    const sockets = createFakeSockets(trace);
    const errors: unknown[] = [];
    const pairings: WhatsAppPairing[] = [];
    const access: ConversationAccess[] = [];
    const setup = createWhatsAppChat({
        account: 'support',
        auth: auth.provider,
        policy: { senders: [ALICE], groups: [GROUP] },
        resolveInvoker: (identity) => ({
            id: identity.sender,
            kind: 'whatsapp',
            bindings: [],
        }),
        state: createMemoryState(),
        approvalUrl: (ref) => `https://chamvi.example/ui/approvals?run=${ref.runId}&approval=${ref.approvalId}`,
        onPairing: (pairing) => {
            pairings.push(pairing);
        },
        onError: (error) => {
            errors.push(error);
        },
        socketFactory: sockets.factory,
        lookupVersion: async () => WA_VERSION,
        ...input.patch,
    });
    const { channel } = setup;
    const engine = createTestEngine({
        agents: input.agents ? input.agents(channel) : [defineModelAgent({
            name: 'assistant',
            model: textModel(),
            instructions: 'Answer.',
            channels: [channel.on()],
        })],
        channels: [channel],
        clock,
        conversations: {
            authorize: (item) => {
                access.push(item);

                return true;
            },
        },
        onError: (error) => {
            errors.push(error);
        },
    });

    return {
        setup,
        channel,
        auth,
        sockets,
        trace,
        clock,
        engine,
        errors,
        pairings,
        access,
        runs: async () => (await engine.runService.find({})).data,
    };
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
 * Moves the clock forward in steps of `step` ms, letting queued promise work
 * run after each: a timer one fired callback sets (a version lookup's
 * deadline) fires only once the work before it had its turn.
 */
export async function elapse(clock: ControllableClock, ms: number, step = 1000): Promise<void> {
    for (let left = ms; left > 0; left -= step) {
        clock.advance(Math.min(step, left));
        await settle();
    }
}

export type RecordingState = StateAdapter & {
    /** every key setIfNotExists was asked for, in call order */
    readonly claimed: string[];
};

/**
 * An in-memory Chat SDK StateAdapter (the SDK ships none in its main package),
 * recording the keys of setIfNotExists, the SDK's pre-handler dedupe.
 */
export function createMemoryState(): RecordingState {
    const values = new Map<string, unknown>();
    const lists = new Map<string, unknown[]>();
    const queues = new Map<string, QueueEntry[]>();
    const subscriptions = new Set<string>();
    const locks = new Map<string, Lock>();
    const claimed: string[] = [];

    return {
        claimed,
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
            claimed.push(key);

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
}
