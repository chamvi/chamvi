/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { inspect } from 'node:util';
import { ValidationError } from '@chamvi/errors';
import { defineModelAgent, defineTool } from '@chamvi/core';
import type { ChannelMessage, IEngine } from '@chamvi/core';
import { CHAT_TIMEOUT_MS, chatAddress } from '@chamvi/chat';
import { TELEGRAM_API_URL, TELEGRAM_TEXT_MAX_CHARS } from '@chamvi/chat-telegram';
import { approvalModel, mockModel } from '@chamvi/test-kit';
import { jsonSchema } from 'ai';
import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';
import { createTelegramApi } from '../../../src/telegram/api.ts';
import { createTelegramSender } from '../../../src/telegram/send.ts';
import {
    APPROVAL_URL,
    GROUP,
    SENTINEL_TOKEN,
    USER,
    createFakeBotApi,
    createTelegramFixture,
    settle,
    telegramMessage,
} from '../../utils/telegram.ts';
import type { FakeBotApi, TelegramFixture, TelegramFixtureInput } from '../../utils/telegram.ts';

const THREAD = `telegram:${USER}`;

const engines: IEngine[] = [];

afterEach(async () => {
    await Promise.all(engines.map((engine) => engine.stop()));
    engines.length = 0;
});

function createSender(fake: FakeBotApi = createFakeBotApi()) {
    const send = createTelegramSender({
        api: createTelegramApi({
            apiUrl: TELEGRAM_API_URL,
            token: async () => SENTINEL_TOKEN,
            fetch: fake.fetch,
        }),
    });

    return { fake, send };
}

async function started(input: TelegramFixtureInput = {}): Promise<TelegramFixture> {
    const value = createTelegramFixture(input);

    engines.push(value.engine);
    await value.start();

    return value;
}

function sendThrough(value: TelegramFixture, input: {
    body?: string;
    key?: string;
    threadId?: string;
    signal?: AbortSignal
} = {}): Promise<unknown> {
    const message: ChannelMessage = {
        kind: 'message',
        key: input.key ?? 'key-1',
        runId: 'run-1',
        agent: 'assistant',
        body: input.body ?? 'Hi',
    };

    return value.channel.out!(message, chatAddress({ adapter: 'telegram', threadId: input.threadId ?? THREAD }), {
        signal: input.signal ?? new AbortController().signal,
        trigger: {
            id: 'trigger',
            agent: 'assistant',
            trigger: 'test',
            channel: value.channel.name,
            payload: {},
            receivedAt: new Date(0),
        },
    });
}

/** An agent that emits `Hello *Ada*` once to the source chat, then ends. */
function replyAgents(): NonNullable<TelegramFixtureInput['agents']> {
    return (channel) => [defineModelAgent({
        name: 'assistant',
        instructions: 'Reply.',
        model: mockModel([
            {
                parts: [{
                    type: 'tool-call',
                    toolName: 'reply',
                    input: {},
                }],
            },
            { parts: [{ type: 'text', text: 'done' }] },
        ]),
        channels: [channel.on()],
        tools: {
            reply: defineTool({
                inputSchema: jsonSchema<Record<string, never>>({ type: 'object' }),
                execute: async (_input, { context }) => {
                    await context.channels.findOneOrFail(channel.name).emit({ body: 'Hello *Ada*' });

                    return 'sent';
                },
            }),
        },
    })];
}

describe('createTelegramSender', () => {
    it('posts sendMessage with the numeric chat id, the text and link previews off, and no parse_mode', async () => {
        const { fake, send } = createSender();
        const { signal } = new AbortController();

        await send({ threadId: `telegram:${GROUP}`, text: 'Hello *Ada*' })(signal);
        expect(fake.sent).toEqual([{
            chat_id: GROUP,
            text: 'Hello *Ada*',
            link_preview_options: { is_disabled: true },
        }]);
        expect(fake.calls[0]?.signal).toBe(signal);
    });

    it.each([`telegram:${GROUP}:7`, `telegram:${USER}:7`])('sends into the topic of %s', async (threadId) => {
        const { fake, send } = createSender();

        await send({ threadId, text: 'Hi' })(new AbortController().signal);
        expect(fake.sent[0]).toMatchObject({ chat_id: Number(threadId.split(':')[1]), message_thread_id: 7 });
    });

    it.each([
        'discord:1:2',
        'telegram:biz:abc:111',
        'telegram:@someone',
        'telegram:',
        'telegram:0',
        'telegram:1e3',
        'telegram:99999999999999999999',
        'telegram:111:0',
        'telegram:111:-7',
        'telegram:111:7x',
        'telegram:111:99999999999999999999',
        'telegram:111:7:8',
    ])('refuses the thread %s before any call', (threadId) => {
        const { fake, send } = createSender();

        expect(() => send({ threadId, text: 'Hi' })).toThrow(new ValidationError('The Telegram thread id names no chat to send to.'));
        expect(fake.calls).toEqual([]);
    });

    it('names what to do about a refusal, never the token', async () => {
        const { fake, send } = createSender();
        const refusalOf = async (): Promise<Error> => {
            const error = await send({ threadId: THREAD, text: 'Hi' })(new AbortController().signal).then(() => undefined, (reason: unknown) => reason);

            expect(error).toMatchObject({ code: 'chat_request' });
            expect(inspect(error, { depth: 8 })).not.toContain(SENTINEL_TOKEN);

            return error as Error;
        };

        fake.fail('sendMessage', 429, { description: `Too Many Requests ${SENTINEL_TOKEN}`, parameters: { retry_after: 12 } });
        expect((await refusalOf()).message).toBe('Telegram answered sendMessage with status 429 (code 429): Too Many Requests [redacted] (retry after 12 s)');
        fake.fail('sendMessage', 400, { description: 'Bad Request: group chat was upgraded to a supergroup chat', parameters: { migrate_to_chat_id: -100777 } });
        expect((await refusalOf()).message).toContain('upgraded to a supergroup chat (the chat id is now -100777)');
        fake.drop('sendMessage');
        expect((await refusalOf()).message).toBe('The Telegram request sendMessage failed before an answer; the message may still be delivered.');
    });

    it('an answer that is no refusal of Telegram says that the message may still be delivered', async () => {
        const failureOf = (fake: FakeBotApi) => createSender(fake).send({ threadId: THREAD, text: 'Hi' })(new AbortController().signal);
        const unreadable = { ...createFakeBotApi(), fetch: async () => new Response('<html>') };
        const gateway = createFakeBotApi();

        gateway.fail('sendMessage', 502, { description: 'Bad Gateway' });
        await expect(failureOf(unreadable)).rejects.toThrow(/^Telegram answered sendMessage with status 200; the message may still be delivered\.$/);
        await expect(failureOf(gateway)).rejects.toThrow(/: Bad Gateway; the message may still be delivered\.$/);
    });
});

describe('Telegram outbound', () => {
    it('an emit answers in the chat and in the topic the message came from, as written', async () => {
        const value = await started({ agents: replyAgents() });

        await value.deliver(telegramMessage({ is_topic_message: true, message_thread_id: 7 }));
        expect(value.errors).toEqual([]);
        expect(value.fake.sent).toMatchObject([{
            chat_id: USER,
            message_thread_id: 7,
            text: 'Hello *Ada*',
        }]);
    });

    it('an emit replayed by a resumed run is not sent again', async () => {
        // the run emits, then suspends in an approval of the same call: on resume its code runs again from the top
        const value = await started({
            agents: (channel) => [defineModelAgent({
                name: 'assistant',
                instructions: 'Ask.',
                model: approvalModel('ask', {}),
                channels: [channel.on()],
                tools: {
                    ask: defineTool({
                        inputSchema: jsonSchema<Record<string, never>>({ type: 'object' }),
                        execute: async (_input, { context }) => {
                            const out = context.channels.findOneOrFail(channel.name);

                            await out.emit({ body: 'I will ask' });

                            return String((await out.approve({ title: 'Deploy?' })).approved);
                        },
                    }),
                },
            })],
        });

        await value.deliver(telegramMessage());

        const [run] = await value.runs();

        expect(run?.waiting?.kind).toBe('approval');
        await value.engine.approve(run!.id, {
            approvalId: (run!.waiting as { approvalId: string }).approvalId,
            approved: true,
        });
        await value.flush();
        expect((await value.runs())[0]?.status).toBe('completed');
        expect(value.fake.sent.filter(({ text }) => text === 'I will ask')).toHaveLength(1);
        expect(value.fake.sent).toHaveLength(2);
    });

    it('the same key sent twice posts twice: the Bot API takes no key', async () => {
        const value = await started();

        await sendThrough(value, { key: 'same' });
        await sendThrough(value, { key: 'same' });
        expect(value.fake.sent).toHaveLength(2);
        expect(JSON.stringify(value.fake.sent)).not.toContain('same');
    });

    it.each<[string, (fake: FakeBotApi) => void]>([
        ['a 429', (fake) => fake.fail('sendMessage', 429, { parameters: { retry_after: 1 } })],
        ['a 500', (fake) => fake.fail('sendMessage', 500)],
        ['a network failure', (fake) => fake.drop('sendMessage')],
    ])('makes exactly one request and none again after %s', async (_name, fail) => {
        const value = await started();

        fail(value.fake);
        await expect(sendThrough(value)).rejects.toMatchObject({ code: 'chat_request' });
        await value.advance(300_000, 10_000);
        expect(value.fake.callsOf('sendMessage')).toHaveLength(1);
    });

    it('the deadline aborts the one request', async () => {
        const value = await started();

        value.fake.hang('sendMessage');

        const sending = sendThrough(value).catch((error: unknown) => error);

        await settle();
        await value.advance(CHAT_TIMEOUT_MS);
        expect(await sending).toMatchObject({ code: 'chat_request', message: expect.stringContaining('may still be delivered') });
        expect(value.fake.callsOf('sendMessage')[0]?.signal?.aborted).toBe(true);
        await value.advance(300_000, 10_000);
        expect(value.fake.callsOf('sendMessage')).toHaveLength(1);
    });

    it('fits() refuses a bad target and sends nothing', async () => {
        const value = await started();
        const message: ChannelMessage = {
            kind: 'message',
            key: 'k',
            runId: 'r',
            agent: 'a',
            body: 'Hi',
        };

        value.channel.fits!(message, chatAddress({ adapter: 'telegram', threadId: THREAD }));
        expect(() => value.channel.fits!(message, chatAddress({ adapter: 'telegram', threadId: 'telegram:biz:x:1' }))).toThrow(ValidationError);
        expect(value.fake.callsOf('sendMessage')).toEqual([]);
    });

    it('refuses a text above 4096 UTF-16 units, never cut, and sends one of exactly 4096', async () => {
        const value = await started();

        expect(TELEGRAM_TEXT_MAX_CHARS).toBe(4096);
        await expect(sendThrough(value, { body: 'x'.repeat(4097) })).rejects.toThrow(ValidationError);
        // two units each
        await expect(sendThrough(value, { body: '😀'.repeat(2049) })).rejects.toThrow(ValidationError);
        expect(value.fake.sent).toEqual([]);
        await sendThrough(value, { body: 'x'.repeat(4096) });
        expect(value.fake.sent).toHaveLength(1);
    });

    it('sends while the poll is held elsewhere, and refuses after the stop', async () => {
        const holder = await started();
        const value = await started({ fake: holder.fake, replicaOf: holder.engine });

        expect(value.setup.status()).toBe('held-elsewhere');
        await sendThrough(value);
        expect(value.fake.sent).toHaveLength(1);
        await value.engine.stop();
        await expect(sendThrough(value)).rejects.toMatchObject({ code: 'chat_request' });
        expect(value.fake.sent).toHaveLength(1);
    });

    it('an approval is the prose, the expiry and the whole link, also when the prose is cut', async () => {
        const value = await started();
        const ref = {
            runId: 'run-1',
            approvalId: '0:call:0',
            agent: 'assistant',
        };

        await value.channel.out!({
            kind: 'approval',
            key: 'run-1:0:call:0',
            title: 'Deploy?',
            body: 'x'.repeat(5000),
            expiresAt: new Date('2026-12-25T00:00:00Z'),
            ...ref,
        }, chatAddress({ adapter: 'telegram', threadId: THREAD }), {
            signal: new AbortController().signal,
            trigger: {
                id: 't',
                agent: 'assistant',
                trigger: 'test',
                channel: value.channel.name,
                payload: {},
                receivedAt: new Date(0),
            },
        });

        const text = String(value.fake.sent[0]?.text);

        expect(text.startsWith('Deploy?\n\nxxx')).toBe(true);
        expect(text).toContain('Expires');
        expect(text.endsWith(`Approve or deny: ${APPROVAL_URL(ref)}`)).toBe(true);
        expect(text.length).toBeLessThanOrEqual(TELEGRAM_TEXT_MAX_CHARS);
    });
});
