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
    vi,
} from 'vitest';
import { z } from 'zod';
import { defineModelAgent, defineTool } from '@chamvi/core';
import type { Agent, Engine } from '@chamvi/core';
import type { ApprovalWaitPoint, Invoker } from '@chamvi/core-kit';
import {
    CHAT_ANSWER_NOTICE_ELSEWHERE,
    chatAddress,
} from '@chamvi/chat';
import type { ChatChannel, IChatPlatform } from '@chamvi/chat';
import { approvalModel, mockModel, textModel } from '@chamvi/test-kit';
import { createTextMessage } from '../../utils/adapter.ts';
import { createIntakeFixture } from '../../utils/intake.ts';
import type { IntakeFixture } from '../../utils/intake.ts';

const ADDRESS = chatAddress({ adapter: 'fake', threadId: 'fake:chat-1' });

const approver: Invoker = {
    id: 'owner',
    kind: 'chat',
    bindings: [{ permission: { name: 'chamvi_agent_run' } }, { permission: { name: 'chamvi_agent_approve' } }],
};

const runner: Invoker = { ...approver, bindings: [{ permission: { name: 'chamvi_agent_run' } }] };

const engines: Engine[] = [];

afterEach(async () => {
    await Promise.all(engines.map((engine) => engine.stop()));
    engines.length = 0;
});

function asker(name: string): Agent {
    return defineModelAgent({
        name,
        instructions: 'Ask.',
        model: approvalModel('ask', {}),
        tools: {
            ask: defineTool({
                inputSchema: z.object({}),
                execute: async (_input, { context }) => {
                    const decision = await context.channels.findOneOrFail('chat').approve({ title: `secret ${name}`, address: ADDRESS });

                    return decision.approved ? 'approved' : 'denied';
                },
            }),
        },
    });
}

const agents = (channel: ChatChannel): Agent[] => [
    asker('asker-a'),
    asker('asker-b'),
    defineModelAgent({
        name: 'assistant',
        instructions: 'Answer.',
        model: textModel(),
        channels: [channel.on()],
    }),
];

/** The channel connected as `account` (undefined: a platform that names none); a second one on the store of `replicaOf` is the replaced bot. */
async function connect(account: string | undefined, input: {
    replicaOf?: Engine;
    decision?: string;
    invoker?: Invoker;
    quotes?: boolean;
    platform?: IChatPlatform;
} = {}) {
    const model = mockModel([{ parts: [{ type: 'text', text: JSON.stringify({ decision: input.decision ?? 'approve' }) }] }]);
    const fixture = createIntakeFixture({
        agents,
        ...(input.replicaOf ? { replicaOf: input.replicaOf } : {}),
        patch: {
            answers: { model },
            resolveInvoker: () => input.invoker ?? approver,
            platform: {
                sentAccount: () => account,
                receivedAccount: () => account,
                ...(input.quotes ? { sentMessageId: ({ key }: { key: string }) => `m:${key}` } : {}),
                ...input.platform,
            },
        },
    });

    engines.push(fixture.engine);
    await fixture.engine.start();

    return { ...fixture, model };
}

async function ask(fixture: IntakeFixture, agent = 'asker-a'): Promise<string> {
    const { runId } = await fixture.engine.dispatch({
        agent,
        trigger: 'test',
        channel: 'chat',
        address: ADDRESS,
        payload: {},
    });

    await fixture.engine.idle();
    await vi.waitFor(async () => {
        expect((await waitOf(fixture, runId))?.notifiedAt).toBeDefined();
    });
    fixture.clock.advance(1);

    return runId;
}

const waitOf = async (fixture: IntakeFixture, id: string) => (await fixture.engine.runService.findOne(id))?.waiting as ApprovalWaitPoint | undefined;
const statusOf = async (fixture: IntakeFixture, id: string) => (await fixture.engine.runService.findOne(id))?.status;
/** Read from the wait step: a restarted asker's scripted model asks again once it goes on. */
const isApproved = async (fixture: IntakeFixture, id: string) => (await fixture.engine.stepService.find(id))
    .some((step) => step.kind === 'wait' && (step.output as { approved?: boolean }).approved === true);
const assistantRuns = async (fixture: IntakeFixture) => (await fixture.runs()).filter((run) => run.agent === 'assistant');
const textsOf = (fixture: IntakeFixture) => fixture.adapter.posts.map((post) => (post.message as { raw: string }).raw);

async function reply(fixture: IntakeFixture, input: {
    id?: string; 
    text?: string; 
    replyTo?: string 
} = {}) {
    await fixture.adapter.deliver(createTextMessage({
        id: 'r-1',
        text: 'yes',
        sentAt: new Date(fixture.clock.now()),
        ...input,
    }));
    await fixture.engine.idle();
}

describe('in-chat answers are bound to the delivering account (#412)', () => {
    it('refuses an answer through a replaced account, and the API still answers', async () => {
        const a = await connect('bot-a');
        const runId = await ask(a);

        expect((await waitOf(a, runId))?.account).toBe('bot-a');
        await a.engine.stop();

        const b = await connect('bot-b', { replicaOf: a.engine });

        await reply(b);
        expect(await statusOf(b, runId)).toBe('waiting');
        expect(await assistantRuns(b)).toEqual([]);
        // generic: nothing of the request
        expect(textsOf(b)).toEqual([CHAT_ANSWER_NOTICE_ELSEWHERE]);
        expect(b.errors).toEqual([]);

        await b.engine.approve(runId, { approvalId: (await waitOf(b, runId))!.approvalId, approved: true });
        await b.engine.idle();
        expect(await isApproved(b, runId)).toBe(true);
    });

    it('the same account answers after a restart', async () => {
        const a = await connect('bot-a');
        const runId = await ask(a);

        await a.engine.stop();

        const again = await connect('bot-a', { replicaOf: a.engine });

        await reply(again);
        expect(await isApproved(again, runId)).toBe(true);
        expect(textsOf(again)).not.toContain(CHAT_ANSWER_NOTICE_ELSEWHERE);
    });

    it('an approval delivered without a recorded account is answered as before', async () => {
        const legacy = await connect(undefined);
        const runId = await ask(legacy);

        expect(await waitOf(legacy, runId)).not.toHaveProperty('account');
        await legacy.engine.stop();

        const now = await connect('bot-a', { replicaOf: legacy.engine });

        await reply(now);
        expect(await isApproved(now, runId)).toBe(true);
    });

    it('refuses an answer whose account the platform cannot name', async () => {
        const a = await connect('bot-a');
        const runId = await ask(a);

        await a.engine.stop();

        const b = await connect(undefined, { replicaOf: a.engine });

        await reply(b);
        expect(await statusOf(b, runId)).toBe('waiting');
        expect(textsOf(b)).toEqual([CHAT_ANSWER_NOTICE_ELSEWHERE]);
    });

    it('refuses a quoting answer through a replaced account', async () => {
        const a = await connect('bot-a', { quotes: true });
        const runId = await ask(a);
        const { approvalId } = (await waitOf(a, runId))!;

        await a.engine.stop();

        const b = await connect('bot-b', { replicaOf: a.engine, quotes: true });

        await reply(b, { replyTo: `m:${runId}:${approvalId}` });
        expect(await statusOf(b, runId)).toBe('waiting');
        expect(textsOf(b)).toEqual([CHAT_ANSWER_NOTICE_ELSEWHERE]);
    });

    it('a message that is no answer starts its run through the new account, without a notice', async () => {
        const a = await connect('bot-a');
        const runId = await ask(a);

        await a.engine.stop();

        const b = await connect('bot-b', { replicaOf: a.engine, decision: 'unclear' });

        await reply(b, { text: 'what is the weather' });
        expect(await statusOf(b, runId)).toBe('waiting');
        expect(await assistantRuns(b)).toHaveLength(1);
        expect(textsOf(b)).not.toContain(CHAT_ANSWER_NOTICE_ELSEWHERE);
    });

    it('a sender who may not approve learns nothing of the approval', async () => {
        const a = await connect('bot-a');

        await ask(a);
        await a.engine.stop();

        const b = await connect('bot-b', { replicaOf: a.engine, invoker: runner });

        await reply(b);
        expect(textsOf(b)).not.toContain(CHAT_ANSWER_NOTICE_ELSEWHERE);
        expect(b.model.doGenerateCalls).toHaveLength(0);
        expect(await assistantRuns(b)).toHaveLength(1);
    });

    it('answers the one approval the new account delivered, next to one of the replaced account', async () => {
        const a = await connect('bot-a');
        const old = await ask(a);

        await a.engine.stop();

        const b = await connect('bot-b', { replicaOf: a.engine });
        const own = await ask(b, 'asker-b');

        await reply(b);
        expect(await isApproved(b, own)).toBe(true);
        expect(await statusOf(b, old)).toBe('waiting');
    });

    it('a throwing sentAccount is reported and never sends twice', async () => {
        const failure = new Error('no account');
        const a = await connect('bot-a', {
            platform: {
                sentAccount: () => {
                    throw failure;
                },
            },
        });
        const runId = await ask(a);

        await a.engine.tick();
        expect(textsOf(a)).toHaveLength(1);
        expect(a.errors).toEqual([failure]);
        expect(await waitOf(a, runId)).not.toHaveProperty('account');
    });
});
