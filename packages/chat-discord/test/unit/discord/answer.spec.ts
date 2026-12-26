/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';
import { defineModelAgent, defineTool } from '@chamvi/core';
import type { IEngine } from '@chamvi/core';
import type { ApprovalWaitPoint } from '@chamvi/core-kit';
import { CHAT_ANSWER_NOTICE_ELSEWHERE } from '@chamvi/chat';
import { approvalModel, mockModel, textModel } from '@chamvi/test-kit';
import { jsonSchema } from 'ai';
import {
    BOT,
    DM_CHANNEL,
    bodyOf,
    createDiscordFixture,
    discordMessage,
    settle,
} from '../../utils/discord.ts';

const engines: IEngine[] = [];

afterEach(async () => {
    await Promise.all(engines.map((engine) => engine.stop()));
    engines.length = 0;
});

/** A connected bot with `answers` on whose approval reached the DM. */
async function asked() {
    const value = createDiscordFixture({
        patch: {
            answers: { model: mockModel([{ parts: [{ type: 'text', text: JSON.stringify({ decision: 'approve' }) }] }]) },
            resolveInvoker: ({ author }) => ({
                id: author,
                kind: 'discord',
                bindings: [{ permission: { name: 'chamvi_agent_run' } }, { permission: { name: 'chamvi_agent_approve' } }],
            }),
        },
        agents: (channel) => [
            defineModelAgent({
                name: 'asker',
                instructions: 'Ask.',
                model: approvalModel('ask', {}),
                tools: {
                    ask: defineTool({
                        inputSchema: jsonSchema<Record<string, never>>({ type: 'object' }),
                        execute: async (_input, { context }) => (await context.channels.findOneOrFail(channel.name).approve({ title: 'Deploy?' })).approved,
                    }),
                },
            }),
            defineModelAgent({
                name: 'assistant',
                instructions: 'Answer.',
                model: textModel(),
                channels: [channel.on()],
            }),
        ],
    });

    engines.push(value.engine);
    await value.engine.start();
    value.ready();

    const { runId } = await value.engine.dispatch({
        agent: 'asker',
        trigger: 'test',
        channel: value.channel.name,
        address: value.channel.to({ adapter: 'discord', threadId: `discord:@me:${DM_CHANNEL}` }),
        payload: {},
    });

    await value.engine.idle();

    const waiting = (await value.engine.runService.findOne(runId))?.waiting as ApprovalWaitPoint;

    expect(waiting.notifiedAt).toBeDefined();

    return {
        value,
        runId,
        waiting,
        reply: async () => {
            value.deliver(discordMessage({
                guildId: null,
                content: 'go ahead',
                createdAt: new Date(value.clock.now() + 60_000),
            }));
            await settle();
            await value.engine.idle();
        },
        status: async () => (await value.engine.runService.findOne(runId))?.status,
    };
}

describe('Discord approval answers', () => {
    it('records the bot user as the delivering account, which answers in the DM', async () => {
        const {
            waiting, 
            reply, 
            status, 
        } = await asked();

        expect(waiting.account).toBe(BOT);
        await reply();
        expect(await status()).toBe('completed');
    });

    it('another bot user answers nothing; the API still does (#412)', async () => {
        const {
            value,
            runId,
            waiting,
            reply,
            status,
        } = await asked();

        value.clients.last().user = { id: '100000000000000099' };
        await reply();

        expect(await status()).toBe('waiting');
        expect(bodyOf(value.fetch.calls.at(-1)).content).toBe(CHAT_ANSWER_NOTICE_ELSEWHERE);
        expect((await value.runs()).filter((run) => run.agent === 'assistant')).toEqual([]);

        await value.engine.approve(runId, { approvalId: waiting.approvalId, approved: true });
        await value.engine.idle();
        expect(await status()).toBe('completed');
    });
});
