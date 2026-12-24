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
import { z } from 'zod';
import {
    answeredApproval,
    approve,
    defineModelAgent,
    defineTool,
} from '@chamvi/core';
import type { Engine, ToolContext, ToolLimit } from '@chamvi/core';
import type { ApprovalWaitPoint } from '@chamvi/core-kit';
import { approvalWait } from '../../utils/approvals.ts';
import { ControllableClock } from '../../utils/clock.ts';
import { createTestEngine } from '../../utils/engine.ts';
import {
    HOUR,
    LIMIT_START,
    call,
    chatChannel,
    stopEngines,
    text,
    turn,
} from '../../utils/limits.ts';
import { mockModel } from '../../utils/mock-model.ts';
import type { MockResponse } from '../../utils/mock-model.ts';

const engines: Engine[] = [];

afterEach(() => {
    stopEngines(engines);
});

type Answered = Awaited<ReturnType<typeof answeredApproval>>;

const SEND = turn(call('send', { to: 'alice' }, 'c1'));
const DONE = text('done');

type ReplicaOptions = {
    /** The model's turns; default one call of `send`, then the answer. */
    responses?: MockResponse[];
    /** Runs inside the tool call `send`. */
    execute: (ctx: ToolContext) => Promise<unknown>;
    /** The engine this one is a replica of. */
    of?: Engine;
    guardWhenTainted?: boolean;
    limit?: ToolLimit;
};

/** An engine with one agent that has the tool `send`. */
function replica(options: ReplicaOptions): Engine {
    const engine = createTestEngine({
        ...(options.of && { replicaOf: options.of }),
        clock: options.of?.clock ?? new ControllableClock(new Date(LIMIT_START)),
        channels: [chatChannel('chat', { untrusted: true }).channel, chatChannel('trusted').channel],
        agents: [defineModelAgent({
            name: 'sender',
            instructions: 'You send.',
            model: mockModel(options.responses ?? [SEND, DONE]),
            tools: {
                send: defineTool({
                    inputSchema: z.object({ to: z.string() }),
                    trust: { guardWhenTainted: options.guardWhenTainted ?? false },
                    ...(options.limit && { limit: options.limit }),
                    execute: async (_input, { context }) => options.execute(context),
                }),
            },
        })],
    });

    engines.push(engine);

    return engine;
}

/** Dispatches a run from `channel` and waits until it settled or paused. */
async function dispatch(engine: Engine, channel = 'trusted'): Promise<string> {
    await engine.start();

    const { runId } = await engine.dispatch({
        agent: 'sender',
        trigger: channel,
        channel,
        address: 'room',
        payload: {},
    });

    await engine.idle();

    return runId;
}

async function waitingOf(engine: Engine, runId: string): Promise<ApprovalWaitPoint> {
    return approvalWait(await engine.runService.findOneOrFail(runId))!;
}

async function answer(engine: Engine, runId: string): Promise<void> {
    const { approvalId } = await waitingOf(engine, runId);

    await engine.approve(runId, { approvalId, approved: true });
    await engine.idle();
    expect(await engine.runService.findOneOrFail(runId)).toMatchObject({ status: 'completed' });
}

describe('answeredApproval()', () => {
    it('answers undefined outside a tool call and before an answer, then the request that was answered', async () => {
        const before: Answered[] = [];
        const after: Answered[] = [];
        let context: ToolContext | undefined;
        const engine = replica({
            execute: async (ctx) => {
                context = ctx;
                before.push(await answeredApproval(ctx));
                await approve(ctx, { title: 'Send?', body: 'From: bob' });
                after.push(await answeredApproval(ctx));

                return 'sent';
            },
        });
        const runId = await dispatch(engine);

        expect(before).toEqual([undefined]);
        await answer(engine, runId);

        // the replay has not reached its approve() yet either
        expect(before).toEqual([undefined, undefined]);
        expect(after).toEqual([{ title: 'Send?', body: 'From: bob' }]);
        expect(await answeredApproval(context!)).toBeUndefined();
    });

    it('answers with the last of two approvals, and without a body when none was shown', async () => {
        const seen: Answered[] = [];
        const engine = replica({
            execute: async (ctx) => {
                await approve(ctx, { title: 'First?', body: 'one' });
                seen.push(await answeredApproval(ctx));
                await approve(ctx, { title: 'Second?' });
                seen.push(await answeredApproval(ctx));

                return 'sent';
            },
        });
        const runId = await dispatch(engine);

        await engine.approve(runId, { approvalId: (await waitingOf(engine, runId)).approvalId, approved: true });
        await engine.idle();
        await answer(engine, runId);

        expect(seen).toEqual([
            { title: 'First?', body: 'one' },
            { title: 'First?', body: 'one' },
            { title: 'Second?' },
        ]);
    });

    it('never answers with another run\'s approval', async () => {
        const seen = new Map<string, Answered>();
        const foreign: Answered[] = [];
        const engine = replica({
            // each run asks, then each is answered
            responses: [SEND, SEND, DONE, DONE],
            execute: async (ctx) => {
                const { runId } = ctx.run;

                await approve(ctx, { title: `Send for ${runId}?` });
                seen.set(runId, await answeredApproval(ctx));

                for (const other of runs.filter((id) => id !== runId)) {
                    foreign.push(await answeredApproval({ run: { ...ctx.run, runId: other } }));
                }

                return 'sent';
            },
        });
        const runs: string[] = [];

        // both runs hold the same approval id
        runs.push(await dispatch(engine), await dispatch(engine));
        expect((await waitingOf(engine, runs[0]!)).approvalId).toBe((await waitingOf(engine, runs[1]!)).approvalId);

        for (const runId of runs) {
            await answer(engine, runId);
        }

        expect([...seen]).toEqual(runs.map((runId) => [runId, { title: `Send for ${runId}?` }]));
        expect(foreign).toEqual([undefined, undefined]);
    });

    it('keeps the private request of an approved trust gate from the tool, though the run holds it', async () => {
        const seen: Answered[] = [];
        const engine = replica({
            guardWhenTainted: true,
            execute: async (ctx) => {
                seen.push(await answeredApproval(ctx));

                return 'sent';
            },
        });
        // `chat` is untrusted: the run is tainted from its start
        const runId = await dispatch(engine, 'chat');
        const { approvalId, body } = await waitingOf(engine, runId);

        expect((await engine.runService.findOneOrFail(runId)).taint).toBeDefined();
        expect(body).toContain('alice');
        await answer(engine, runId);

        // the step answeredApproval() reads is there and readable: only the guard on bound approvals withholds it
        const step = (await engine.stepService.find(runId)).find((entry) => entry.kind === 'wait');

        expect(step).toMatchObject({ input: { title: expect.any(String), body }, output: { approvalId, approved: true } });
        expect(seen).toEqual([undefined]);
    });

    it('never hands a limit approval to the tool', async () => {
        const seen: Answered[] = [];
        const engine = replica({
            limit: {
                max: 1,
                windowMs: HOUR,
                onExceed: 'approve',
                weight: () => 2,
                detail: async () => 'private detail',
            },
            execute: async (ctx) => {
                seen.push(await answeredApproval(ctx));

                return 'sent';
            },
        });
        const runId = await dispatch(engine);

        // the limit asked, not the tool
        expect(seen).toEqual([]);
        expect((await waitingOf(engine, runId)).approvalId).toMatch(/^bound:/);
        await answer(engine, runId);

        expect(seen).toEqual([undefined]);
    });

    it('answers undefined when the decision was recorded without its wait step', async () => {
        const seen: Answered[] = [];
        const execute = async (ctx: ToolContext) => {
            const { approved } = await approve(ctx, { title: 'Send?' });

            seen.push(await answeredApproval(ctx));

            return approved ? 'sent' : 'denied';
        };
        const first = replica({ execute });
        const runId = await dispatch(first);
        const { approvalId } = await waitingOf(first, runId);

        // what a crash between the two writes of an answer leaves
        await first.stop();
        await first.effectService.save(`approval:${runId}:${approvalId}`, { approved: true });
        await first.runService.update(runId, { status: 'queued' });

        const second = replica({
            execute,
            of: first,
            responses: [DONE],
        });

        await second.start();
        await second.idle();

        expect(await second.runService.findOneOrFail(runId)).toMatchObject({ status: 'completed' });
        expect(seen).toEqual([undefined]);
    });

    it('a replay on another replica answers what the first one showed, not what it would ask now', async () => {
        const seen: Answered[] = [];
        const sendAs = (sender: string) => async (ctx: ToolContext) => {
            await approve(ctx, { title: `Send as ${sender}?`, body: `From: ${sender}` });
            seen.push(await answeredApproval(ctx));

            return 'sent';
        };
        const first = replica({ execute: sendAs('bob') });
        const runId = await dispatch(first);

        await first.stop();

        const second = replica({
            execute: sendAs('mallory'),
            of: first,
            responses: [DONE],
        });

        await second.start();
        await answer(second, runId);

        expect(seen).toEqual([{ title: 'Send as bob?', body: 'From: bob' }]);
    });
});
