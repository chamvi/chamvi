/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { TelegramMessage } from '@chat-adapter/telegram';
import { defineModelAgent, defineTool } from '@chamvi/core';
import type { IEngine } from '@chamvi/core';
import type { ApprovalWaitPoint, Invoker } from '@chamvi/core-kit';
import {
    CHAT_ANSWER_HINT,
    CHAT_ANSWER_HINT_PLAIN,
    CHAT_ANSWER_NOTICE_ELSEWHERE,
    CHAT_ANSWER_NOTICE_SEVERAL_PLAIN,
} from '@chamvi/chat';
import { approvalModel, mockModel, textModel } from '@chamvi/test-kit';
import { jsonSchema } from 'ai';
import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';
import {
    BOT,
    GROUP,
    OTHER_USER,
    USER,
    createFakeBotApi,
    createMemoryState,
    createTelegramFixture,
    groupMessage,
    telegramMessage,
} from '../../utils/telegram.ts';
import type { TelegramFixture, TelegramFixtureInput } from '../../utils/telegram.ts';

const approver = (id: string): Invoker => ({
    id,
    kind: 'telegram',
    bindings: [{ permission: { name: 'chamvi_agent_run' } }, { permission: { name: 'chamvi_agent_approve' } }],
});

const engines: IEngine[] = [];

afterEach(async () => {
    await Promise.all(engines.map((engine) => engine.stop()));
    engines.length = 0;
});

/** A started channel with `answers` on and `count` agents that ask for an approval in the thread. */
async function started(count = 1, threadId = `telegram:${USER}`, { patch, ...input }: TelegramFixtureInput = {}): Promise<TelegramFixture> {
    const value = createTelegramFixture({
        ...input,
        patch: {
            policy: {
                users: [String(USER), String(OTHER_USER)],
                chats: [String(GROUP)],
                requireMention: false,
            },
            answers: { model: mockModel([{ parts: [{ type: 'text', text: JSON.stringify({ decision: 'approve' }) }] }]) },
            resolveInvoker: (identity) => approver(identity.author),
            ...patch,
        },
        agents: (channel) => [
            ...Array.from({ length: count }, (_, index) => defineModelAgent({
                name: `asker-${index}`,
                instructions: 'Ask.',
                model: approvalModel('ask', {}),
                tools: {
                    ask: defineTool({
                        inputSchema: jsonSchema<Record<string, never>>({ type: 'object' }),
                        execute: async (_input, { context }) => {
                            const decision = await context.channels.findOneOrFail(channel.name).approve({
                                title: 'Deploy?',
                                address: channel.to({ adapter: 'telegram', threadId }),
                            });

                            return decision.approved ? 'approved' : 'denied';
                        },
                    }),
                },
            })),
            defineModelAgent({
                name: 'assistant',
                instructions: 'Answer.',
                model: textModel(),
                channels: [channel.on({ events: ['direct', 'mention', 'message'] })],
            }),
        ],
    });

    engines.push(value.engine);
    await value.start();

    return value;
}

/** A started channel and `count` approvals that reached the thread. */
async function asked(count = 1, threadId = `telegram:${USER}`): Promise<{ value: TelegramFixture; runIds: string[] }> {
    const value = await started(count, threadId);
    const runIds: string[] = [];

    for (let index = 0; index < count; index++) {
        const { runId } = await value.engine.dispatch({
            agent: `asker-${index}`,
            trigger: 'test',
            channel: value.channel.name,
            address: value.channel.to({ adapter: 'telegram', threadId }),
            payload: {},
        });

        runIds.push(runId);
    }

    await value.flush();

    for (const runId of runIds) {
        const run = await value.engine.runService.findOne(runId);

        expect((run?.waiting as ApprovalWaitPoint | undefined)?.notifiedAt).toBeDefined();
    }

    return { value, runIds };
}

/** A message sent a minute after the approval reached the chat. */
function answer(value: TelegramFixture, input: Partial<TelegramMessage> = {}): TelegramMessage {
    return telegramMessage({
        message_id: 50,
        date: Math.ceil(value.clock.now() / 1000) + 60,
        text: 'go ahead',
        ...input,
    });
}

const statusOf = async (value: TelegramFixture, runId: string) => (await value.engine.runService.findOne(runId))?.status;

const assistantRuns = async (value: TelegramFixture) => (await value.runs()).filter((run) => run.agent === 'assistant');

describe('Telegram approval answers', () => {
    it('a direct approval ends with CHAT_ANSWER_HINT_PLAIN and the link', async () => {
        const { value } = await asked();
        const text = String(value.fake.sent[0]?.text);

        expect(value.fake.sent).toHaveLength(1);
        expect(text.startsWith('Deploy?')).toBe(true);
        expect(text.split('\n').slice(-2)).toEqual([
            CHAT_ANSWER_HINT_PLAIN,
            expect.stringContaining('Approve or deny: https://chamvi.example/ui/approvals?run='),
        ]);
    });

    it('a plain private message answers the single open approval', async () => {
        const { value, runIds } = await asked();

        await value.deliver(answer(value));
        expect(await statusOf(value, runIds[0]!)).toBe('completed');
        expect(await assistantRuns(value)).toEqual([]);
        expect(value.errors).toEqual([]);
    });

    it('another bot in the same private chat does not answer what this one asked (#412)', async () => {
        const { value, runIds } = await asked();
        const waiting = async () => (await value.engine.runService.findOne(runIds[0]!))?.waiting as ApprovalWaitPoint;

        // a private chat has the user's id with every bot, so the address stays the same
        expect((await waiting()).account).toBe(String(BOT.id));
        await value.engine.stop();

        const id = 654321;
        const token = `${id}:SENTINEL-of-another-bot`;
        const fake = createFakeBotApi({
            token,
            me: {
                ...BOT, 
                id, 
                username: 'other_bot', 
            }, 
        });
        const state = createMemoryState();

        await state.set(`chamvi:telegram:offset:${id}`, 0);

        const other = await started(1, undefined, {
            replicaOf: value.engine,
            fake,
            state,
            patch: { token },
        });

        await other.deliver(answer(other));
        expect(await statusOf(other, runIds[0]!)).toBe('waiting');
        expect(fake.sent.map((sent) => sent.text)).toEqual([CHAT_ANSWER_NOTICE_ELSEWHERE]);
        expect(await assistantRuns(other)).toEqual([]);

        await other.engine.approve(runIds[0]!, { approvalId: (await waiting()).approvalId, approved: true });
        expect(await statusOf(other, runIds[0]!)).not.toBe('waiting');
    });

    it.each<[string, object]>([
        ['the approval message', { reply_to_message: telegramMessage({ message_id: 1001, from: BOT }) }],
        ['a message of another chat', { external_reply: {} }],
    ])('a native reply to %s never answers and starts a run as usual', async (_name, reply) => {
        const { value, runIds } = await asked();

        await value.deliver(answer(value, reply));
        expect(await statusOf(value, runIds[0]!)).toBe('waiting');
        expect(await assistantRuns(value)).toHaveLength(1);
    });

    it('the platform names no sent message: a reply quoting what Telegram answered is none either', async () => {
        const { value, runIds } = await asked();
        // the message id the fake gave the approval
        const sentId = 1001;

        await value.deliver(answer(value, {
            text: 'yes',
            reply_to_message: telegramMessage({
                message_id: sentId,
                from: BOT,
                text: 'Deploy?',
            }),
        }));
        expect(await statusOf(value, runIds[0]!)).toBe('waiting');
        // with sentMessageId the hint would ask for a reply
        expect(value.fake.sent[0]?.text).toContain(CHAT_ANSWER_HINT_PLAIN);
        expect(value.fake.sent[0]?.text).not.toContain(CHAT_ANSWER_HINT);
    });

    it('a group message answers no approval, not even one sent to that group', async () => {
        for (const threadId of [`telegram:${USER}`, `telegram:${GROUP}`]) {
            const { value, runIds } = await asked(1, threadId);
            const { chat } = groupMessage();

            await value.deliver(answer(value, { chat }));
            expect(await statusOf(value, runIds[0]!)).toBe('waiting');
            expect(await assistantRuns(value)).toHaveLength(1);
        }
    });

    it('another listed user cannot answer from their own private chat', async () => {
        const { value, runIds } = await asked();

        await value.deliver(answer(value, {
            chat: { id: OTHER_USER, type: 'private' },
            from: {
                id: OTHER_USER,
                is_bot: false,
                first_name: 'Eve',
            },
        }));
        expect(await statusOf(value, runIds[0]!)).toBe('waiting');
        expect(await assistantRuns(value)).toHaveLength(1);
    });

    it('with two approvals open a plain message gets CHAT_ANSWER_NOTICE_SEVERAL_PLAIN', async () => {
        const { value, runIds } = await asked(2);

        await value.deliver(answer(value));
        expect(value.fake.sent.at(-1)?.text).toBe(CHAT_ANSWER_NOTICE_SEVERAL_PLAIN);
        expect(await Promise.all(runIds.map((runId) => statusOf(value, runId)))).toEqual(['waiting', 'waiting']);
        expect(await assistantRuns(value)).toEqual([]);
    });

    it('a topic of the private chat is a plain private chat of its own: only a message in it answers', async () => {
        const { value, runIds } = await asked(1, `telegram:${USER}:7`);

        expect(value.fake.sent[0]).toMatchObject({ chat_id: USER, message_thread_id: 7 });
        expect(value.fake.sent[0]?.text).toContain(CHAT_ANSWER_HINT_PLAIN);

        await value.deliver(answer(value));
        expect(await statusOf(value, runIds[0]!)).toBe('waiting');

        // as Telegram sends a plain message there: with the topic's first message as its reply
        await value.deliver(answer(value, {
            message_id: 51,
            is_topic_message: true,
            message_thread_id: 7,
            reply_to_message: telegramMessage({ message_id: 7 }),
        }));
        expect(await statusOf(value, runIds[0]!)).toBe('completed');
        expect(await assistantRuns(value)).toHaveLength(1);
    });
});
