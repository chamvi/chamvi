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
import { approve, defineTool } from '@chamvi/core';
import type { AgentContextOptions, IEngine } from '@chamvi/core';
import { COMPACTION_SUMMARY_PREFIX } from '../../../src/engine/execute/compaction/index.ts';
import { approvalWait } from '../../utils/approvals.ts';
import {
    SUMMARY_CONTEXT,
    TRIM_CONTEXT,
    UNTRIMMED,
    callTurn,
    compactionEngine,
    compactionEnvelope,
    compactionSteps,
    compactionTools,
    hangingAfter,
    longCallTurn,
    textTurn,
    transcriptText,
} from '../../utils/compaction.ts';
import { ControllableClock } from '../../utils/clock.ts';
import { createTestServices } from '../../utils/engine.ts';
import { mockModel } from '../../utils/mock-model.ts';
import type { MockResponse } from '../../utils/mock-model.ts';

const engines: IEngine[] = [];

afterEach(async () => {
    await Promise.all(engines.splice(0).map((engine) => engine.stop()));
});

const gated = defineTool({
    inputSchema: z.object({}),
    execute: async (_input, { context }) => ((await approve(context, { title: 'Go on?' })).approved ? 'approved' : 'denied'),
});

const script = [callTurn('big', 100), callTurn('small', 9000)];

describe('compaction and resume', () => {
    it('a recovery after a compaction resumes from the small checkpoint', async () => {
        const model = hangingAfter(script);
        const first = compactionEngine({ model, context: TRIM_CONTEXT }, { owner: 'A' });
        const { services } = first;

        engines.push(first.engine);
        await first.engine.start();

        const { runId } = await first.engine.dispatch(compactionEnvelope);

        await vi.waitFor(() => expect(model.doStreamCalls).toHaveLength(3));

        // replaced under the index and finish reason of the last completed step
        expect(await services.checkpointService.findOne(runId)).toMatchObject({ stepIndex: 1, finishReason: 'tool-calls' });

        await first.engine.drain({ timeoutMs: 20 });
        expect((await services.runService.findOne(runId))?.status).toBe('interrupted');

        const secondModel = mockModel([textTurn('done')]);
        const second = compactionEngine({ model: secondModel, context: TRIM_CONTEXT }, { services, owner: 'B' });

        engines.push(second.engine);
        await second.engine.start();
        await second.engine.idle();

        const steps = await services.stepService.find(runId);

        expect(await services.runService.findOne(runId)).toMatchObject({ status: 'completed', output: 'done' });
        expect(JSON.stringify(secondModel.doStreamCalls[0]?.prompt)).toContain('characters removed by compaction');
        expect(JSON.stringify(secondModel.doStreamCalls[0]?.prompt)).not.toContain(UNTRIMMED);
        expect(compactionSteps(steps)).toHaveLength(1);
        expect(steps.map((step) => step.index)).toEqual(steps.map((_step, index) => index));
    });

    it('a recovery after a summary resumes from the summary checkpoint and pays no second one', async () => {
        const summaryModel = mockModel([textTurn('S'), textTurn('never')]);
        const context = { ...SUMMARY_CONTEXT, summaryModel };
        const model = hangingAfter([longCallTurn('big', 100), callTurn('small', 95_000)]);
        const first = compactionEngine({ model, context }, { owner: 'A' });
        const { services } = first;

        engines.push(first.engine);
        await first.engine.start();

        const { runId } = await first.engine.dispatch(compactionEnvelope);

        await vi.waitFor(() => expect(model.doStreamCalls).toHaveLength(3));
        await first.engine.drain({ timeoutMs: 20 });
        expect((await services.runService.findOne(runId))?.status).toBe('interrupted');

        const checkpoint = await services.checkpointService.findOne(runId);

        expect(checkpoint).toMatchObject({ stepIndex: 1, finishReason: 'tool-calls' });

        const secondModel = mockModel([textTurn('done')]);
        const second = compactionEngine({ model: secondModel, context }, { services, owner: 'B' });

        engines.push(second.engine);
        await second.engine.start();
        await second.engine.idle();

        expect(await services.runService.findOne(runId)).toMatchObject({ status: 'completed', output: 'done' });
        expect(secondModel.doStreamCalls).toHaveLength(1);

        const [trigger, summary, call, result, ...rest] = secondModel.doStreamCalls[0]!.prompt.filter(({ role }) => role !== 'system');

        expect(trigger).toMatchObject({ role: 'user', content: [{ type: 'text', text: expect.stringContaining('"go"') }] });
        expect(summary).toMatchObject({ role: 'user', content: [{ type: 'text', text: `${COMPACTION_SUMMARY_PREFIX}S` }] });
        expect(call).toMatchObject({ role: 'assistant', content: [{ type: 'tool-call', toolName: 'small' }] });
        expect(result).toMatchObject({ role: 'tool', content: [{ type: 'tool-result', toolName: 'small' }] });
        expect(rest).toEqual([]);

        const [toolCall] = call!.content as { toolCallId: string }[];

        expect(result!.content).toMatchObject([{ toolCallId: toolCall!.toolCallId }]);
        expect(checkpoint?.messages).toHaveLength(4);
        expect(summaryModel.doGenerateCalls).toHaveLength(1);
        expect(compactionSteps(await services.stepService.find(runId))).toMatchObject([{ name: 'summary' }]);
    });

    it.each<[string, AgentContextOptions, MockResponse]>([
        // only the estimate of the resumed execution's whole history has something to compact
        ['trim', { contextWindow: 2300 }, callTurn('big', 100)],
        ['summary', { contextWindow: 12_000 }, longCallTurn('big', 100)],
    ])('compacts (%s) before the first model call after an approval, with the answered call whole', async (stage, context, first) => {
        const summaryModel = mockModel([textTurn('S')]);
        const model = mockModel([
            first,
            {
                parts: ['small', 'gated'].map((toolName) => ({
                    type: 'tool-call',
                    toolName,
                    input: {},
                })),
                usage: { inputTokens: 100, outputTokens: 10 },
            },
            textTurn('done'),
        ]);
        const { engine, services } = compactionEngine({
            model,
            tools: { ...compactionTools, gated },
            context: {
                keepRecent: 1,
                summaryModel,
                ...context,
            },
        });
        const save = vi.spyOn(services.checkpointService, 'save');

        engines.push(engine);
        await engine.start();

        const { runId } = await engine.dispatch(compactionEnvelope);

        await engine.idle();

        const waiting = approvalWait(await services.runService.findOne(runId));

        expect(waiting?.approvalId).toMatch(/^1:/);
        expect(compactionSteps(await services.stepService.find(runId))).toEqual([]);
        await engine.approve(runId, { approvalId: waiting!.approvalId, approved: true });
        await engine.idle();

        const steps = await services.stepService.find(runId);

        expect(await services.runService.findOne(runId)).toMatchObject({ status: 'completed', output: 'done' });
        expect(steps.map((step) => step.kind)).toEqual(['llm', 'tool', 'llm', 'tool', 'wait', 'tool', 'compaction', 'llm']);
        expect(compactionSteps(steps)).toMatchObject([{ name: stage }]);

        const compacted = save.mock.calls.map(([checkpoint]) => checkpoint).findLast((checkpoint) => checkpoint.stepIndex === 1);
        const [calls, results] = compacted!.messages.slice(-2);

        expect(compacted?.finishReason).toBe('tool-calls');
        expect(transcriptText(compacted?.messages)).not.toContain(UNTRIMMED);
        expect(calls).toMatchObject({ role: 'assistant', content: [{ toolName: 'small' }, { toolName: 'gated' }] });
        expect(results).toMatchObject({
            role: 'tool',
            content: [{ toolName: 'small' }, { toolName: 'gated', output: { type: 'text', value: 'approved' } }],
        });
        expect(JSON.stringify(model.doStreamCalls[2]?.prompt)).toContain('approved');
    });

    it.each([
        ['short', 'S'],
        // alone above the minimum of this window (2500 tokens)
        ['long', 'S'.repeat(12_000)],
    ])('a resume whose kept part alone is over the threshold pays no second summary (a %s first one)', async (_name, summary) => {
        const summaryModel = mockModel([textTurn(summary)]);
        const { engine, services } = compactionEngine({
            model: mockModel([
                callTurn('keep', 100),
                longCallTurn('small', 100),
                callTurn('small', 21_000),
                callTurn('gated', 100),
                textTurn('done'),
            ]),
            tools: {
                ...compactionTools,
                gated,
                keep: defineTool({
                    inputSchema: z.object({}),
                    retain: true,
                    execute: async () => 'k'.repeat(40_000),
                }),
            },
            context: {
                contextWindow: 10_000,
                keepRecent: 2,
                summaryModel,
            },
        });

        engines.push(engine);
        await engine.start();

        const { runId } = await engine.dispatch(compactionEnvelope);

        await engine.idle();

        const waiting = approvalWait(await services.runService.findOne(runId));

        expect(summaryModel.doGenerateCalls).toHaveLength(1);
        await engine.approve(runId, { approvalId: waiting!.approvalId, approved: true });
        await engine.idle();
        expect((await services.runService.findOne(runId))?.status).toBe('completed');
        expect(summaryModel.doGenerateCalls).toHaveLength(1);
        expect(compactionSteps(await services.stepService.find(runId))).toMatchObject([{ name: 'summary' }]);
    });

    it('a failed summary is not attempted again after an approval resume without 10 % growth', async () => {
        const summaryModel = mockModel([]);
        const { engine, services } = compactionEngine({
            model: mockModel([
                longCallTurn('small', 100),
                callTurn('small', 10_200),
                callTurn('gated', 10_200),
                textTurn('done'),
            ]),
            tools: { ...compactionTools, gated },
            context: {
                contextWindow: 12_000, 
                keepRecent: 1,
                thresholdPercent: 0.75,
                summaryModel, 
            },
        });

        engines.push(engine);
        await engine.start();

        const { runId } = await engine.dispatch(compactionEnvelope);

        await engine.idle();

        const waiting = approvalWait(await services.runService.findOne(runId));

        expect(compactionSteps(await services.stepService.find(runId))).toMatchObject([{ name: 'trim', error: { message: 'mock script exhausted' } }]);
        await engine.approve(runId, { approvalId: waiting!.approvalId, approved: true });
        await engine.idle();

        expect(await services.runService.findOne(runId)).toMatchObject({ status: 'completed', output: 'done' });
        expect(summaryModel.doGenerateCalls).toHaveLength(1);
        expect(compactionSteps(await services.stepService.find(runId))).toHaveLength(1);
    });

    it.each([
        ['far below what the last compaction left', 2500],
        // the baseline alone would fit, the growth it asks for would not
        ['a little smaller', 95_000],
    ])('a resume with a smaller window compacts again (%s)', async (_name, contextWindow) => {
        const tools = { ...compactionTools, gated };
        const context = { keepRecent: 2, summaryModel: mockModel([]) };
        const first = compactionEngine({
            model: mockModel([
                callTurn('big', 100),
                callTurn('small', 100),
                callTurn('small', 95_000),
                callTurn('big', 100),
                // about 90000 estimated tokens the resume has in its history
                {
                    parts: [
                        { type: 'text', text: 'n'.repeat(360_000) },
                        {
                            type: 'tool-call',
                            toolName: 'gated',
                            input: {},
                        },
                    ],
                    usage: { inputTokens: 100, outputTokens: 10 },
                },
            ]),
            tools,
            context: { ...context, contextWindow: 100_000 },
        }, { owner: 'A' });
        const { services } = first;

        engines.push(first.engine);
        await first.engine.start();

        const { runId } = await first.engine.dispatch(compactionEnvelope);

        await first.engine.idle();

        const waiting = approvalWait(await services.runService.findOne(runId));

        expect(compactionSteps(await services.stepService.find(runId))).toMatchObject([{ output: { contextWindow: 100_000 } }]);
        await first.engine.stop();

        const model = mockModel([textTurn('done')]);
        const second = compactionEngine({
            model, 
            tools, 
            context: { ...context, contextWindow }, 
        }, { services, owner: 'B' });

        engines.push(second.engine);
        await second.engine.start();
        await second.engine.approve(runId, { approvalId: waiting!.approvalId, approved: true });
        await second.engine.idle();

        expect(await services.runService.findOne(runId)).toMatchObject({ status: 'completed', output: 'done' });
        expect(compactionSteps(await services.stepService.find(runId))).toMatchObject([
            { output: { contextWindow: 100_000 } },
            { output: { contextWindow } },
        ]);
        expect(JSON.stringify(model.doStreamCalls[0]?.prompt)).not.toContain(UNTRIMMED);
    });

    it('an approval requested after a compaction keeps its id and resumes', async () => {
        const { engine, services } = compactionEngine({
            model: mockModel([...script, callTurn('gated', 100), textTurn('done')]),
            tools: {
                ...compactionTools,
                gated,
            },
            context: TRIM_CONTEXT,
        });

        engines.push(engine);
        await engine.start();

        const { runId } = await engine.dispatch(compactionEnvelope);

        await engine.idle();

        const waiting = approvalWait(await services.runService.findOne(runId));

        expect(compactionSteps(await services.stepService.find(runId))).toHaveLength(1);
        expect(waiting?.approvalId).toMatch(/^2:/);
        await engine.approve(runId, { approvalId: waiting!.approvalId, approved: true });
        await engine.idle();
        expect(await services.runService.findOne(runId)).toMatchObject({ status: 'completed', output: 'done' });
        expect(transcriptText((await services.checkpointService.findOne(runId))?.messages)).toContain('"approved"');
    });

    it('a drain landing during the compaction writes lets them land before the run is interrupted', async () => {
        const clock = new ControllableClock();
        const services = createTestServices({ clock });
        const { promise: held, resolve: release } = Promise.withResolvers<void>();
        const create = services.stepService.create.bind(services.stepService);
        let holding = false;

        vi.spyOn(services.stepService, 'create').mockImplementation(async (step) => {
            if (step.kind === 'compaction') {
                holding = true;
                await held;
            }

            return create(step);
        });

        const { engine } = compactionEngine({ model: hangingAfter(script), context: TRIM_CONTEXT }, { services, clock });

        engines.push(engine);
        await engine.start();

        const { runId } = await engine.dispatch(compactionEnvelope);

        await vi.waitFor(() => expect(holding).toBe(true));

        const drained = engine.drain({ timeoutMs: 50 });

        await new Promise((resolve) => {
            setImmediate(resolve);
        });
        clock.advance(50);
        await new Promise((resolve) => {
            setImmediate(resolve);
        });
        expect((await services.runService.findOne(runId))?.status).toBe('running');
        release();
        await drained;

        expect((await services.runService.findOne(runId))?.status).toBe('interrupted');
        expect(compactionSteps(await services.stepService.find(runId))).toHaveLength(1);
        expect(transcriptText((await services.checkpointService.findOne(runId))?.messages)).not.toContain(UNTRIMMED);
    });

    it('a checkpoint write that fails after the step fails the run and keeps the full checkpoint', async () => {
        const services = createTestServices();
        const save = services.checkpointService.save.bind(services.checkpointService);

        vi.spyOn(services.checkpointService, 'save').mockImplementation(async (checkpoint) => {
            if (transcriptText(checkpoint.messages).includes('removed by compaction')) {
                throw new Error('store down');
            }

            return save(checkpoint);
        });

        const { engine } = compactionEngine({ model: mockModel([...script, textTurn('never')]), context: TRIM_CONTEXT }, { services });
        const events: unknown[] = [];

        engines.push(engine);
        engine.on('run.compacted', (event) => {
            events.push(event);
        });
        await engine.start();

        const { runId } = await engine.dispatch(compactionEnvelope);

        await engine.idle();
        expect(await services.runService.findOne(runId)).toMatchObject({ status: 'failed', error: { message: 'store down' } });
        expect(transcriptText((await services.checkpointService.findOne(runId))?.messages)).toContain(UNTRIMMED);
        expect(events).toEqual([]);
    });
});
