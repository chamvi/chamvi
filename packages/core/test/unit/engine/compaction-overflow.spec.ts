/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { LanguageModelV4StreamPart } from '@ai-sdk/provider';
import { APICallError, Output, simulateReadableStream } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { z } from 'zod';
import { approve, defineTool } from '@chamvi/core';
import type { IEngine, ModelAgentDefinition } from '@chamvi/core';
import { CheckpointService } from '../../../src/checkpoint/index.ts';
import { COMPACTION_SUMMARY_PREFIX } from '../../../src/engine/execute/compaction/index.ts';
import { approvalWait } from '../../utils/approvals.ts';
import {
    LONG,
    SUMMARY_CONTEXT,
    UNTRIMMED,
    callTurn,
    compactionEngine,
    compactionEnvelope,
    compactionSteps,
    compactionTools,
    hangingSummaryModel,
    longCallTurn,
    textTurn,
} from '../../utils/compaction.ts';
import { ControllableClock } from '../../utils/clock.ts';
import { createTestServices } from '../../utils/engine.ts';
import { mockModel } from '../../utils/mock-model.ts';
import type { MockResponse } from '../../utils/mock-model.ts';

const OVERFLOW = 'prompt is too long: 213462 tokens > 200000 maximum';

/** How the provider reports it: the call is refused, or its stream opens and fails. */
type Refusal = {
    refuse: 'call' | 'stream';
    message: string;
    /** Sent before the error part. */
    parts?: LanguageModelV4StreamPart[];
};

const overflow: Refusal = { refuse: 'call', message: OVERFLOW };

function refusedModel(script: (MockResponse | Refusal | 'hang')[], settings: { provider?: string; modelId?: string } = {}) {
    const answers = mockModel(script.filter((entry): entry is MockResponse => entry !== 'hang' && !('refuse' in entry)));
    let turn = 0;

    return new MockLanguageModelV4({
        ...settings,
        doStream: async (options) => {
            const entry = script[turn++];

            if (entry === 'hang') {
                return new Promise(() => {});
            }

            if (!entry || !('refuse' in entry)) {
                return answers.doStream(options);
            }

            const error = new APICallError({
                message: entry.message,
                statusCode: 400,
                url: 'https://provider.test/v1',
                requestBodyValues: {},
            });

            if (entry.refuse === 'call') {
                throw error;
            }

            return { stream: simulateReadableStream<LanguageModelV4StreamPart>({ chunks: [{ type: 'stream-start', warnings: [] }, ...entry.parts ?? [], { type: 'error', error }] }) };
        },
    });
}

const engines: IEngine[] = [];

afterEach(async () => {
    await Promise.all(engines.splice(0).map((engine) => engine.stop()));
});

async function start(
    model: MockLanguageModelV4,
    definition: Partial<ModelAgentDefinition> = {},
    options: Parameters<typeof compactionEngine>[1] = {},
) {
    const { engine, services } = compactionEngine({ model, ...definition }, { onError: () => {}, ...options });

    engines.push(engine);
    await engine.start();

    const { runId } = await engine.dispatch(compactionEnvelope);

    return {
        engine,
        services,
        runId,
        state: async () => ({
            run: await services.runService.findOneOrFail(runId),
            steps: await services.stepService.find(runId),
            checkpoint: await services.checkpointService.findOne(runId),
        }),
    };
}

async function runOnce(script: (MockResponse | Refusal)[], definition: Partial<ModelAgentDefinition> = {}) {
    const model = refusedModel(script);
    const { engine, state } = await start(model, definition);

    await engine.idle();

    return { calls: model.doStreamCalls, ...await state() };
}

const summarized = () => mockModel([textTurn('S', 50, 5), textTurn('S2', 50, 5)]);

/** Enough for both stages: 10000 tokens of text, a result to trim, and the kept tail. */
const HISTORY = [longCallTurn('big', 100), callTurn('small', 100)];

describe('context overflow', () => {
    it.each(['call', 'stream'] as const)('compacts without a known window and repeats the call (refused %s)', async (refuse) => {
        const {
            calls,
            run,
            steps,
            checkpoint,
        } = await runOnce(
            [...HISTORY, { refuse, message: OVERFLOW }, textTurn('done')],
            { context: { keepRecent: 2, summaryModel: summarized() } },
        );

        expect(run).toMatchObject({
            status: 'completed',
            output: 'done',
            // the three answered calls and the summary
            usage: { inputTokens: 350, outputTokens: 35 },
        });
        expect(calls).toHaveLength(4);

        const [compaction, ...others] = compactionSteps(steps);

        expect(others).toEqual([]);
        expect(compaction).toMatchObject({ name: 'summary', output: { usage: { inputTokens: 50, outputTokens: 5 } } });
        expect(compaction!.output).not.toHaveProperty('contextWindow');

        expect(calls[3]!.prompt.map((message) => message.role)).toEqual(['system', 'user', 'user', 'assistant', 'tool']);
        expect(JSON.stringify(calls[3]!.prompt)).toContain(COMPACTION_SUMMARY_PREFIX.trim());

        // nothing of the refused call: no message, no step index, and no llm step (a dashboard counts them to place the deltas)
        expect(steps.filter((step) => step.kind === 'llm')).toHaveLength(3);
        expect(checkpoint).toMatchObject({ stepIndex: 2, finishReason: 'stop' });
        expect(checkpoint?.messages.map((message) => message.role)).toEqual(['user', 'user', 'assistant', 'tool', 'assistant']);
        expect(steps.map((step) => step.index)).toEqual(steps.map((_step, index) => index));
    });

    it('rescues a run whose whole history is within keepRecent', async () => {
        const summaryModel = summarized();
        const turns = Array.from({ length: 4 }, () => longCallTurn('big', 100));
        // trigger, then 4 calls with their results: 9 messages, below the default of 10
        const {
            calls,
            run,
            steps,
        } = await runOnce([...turns, overflow, textTurn('done')], { context: { summaryModel } });

        expect(run).toMatchObject({ status: 'completed', output: 'done' });
        expect(compactionSteps(steps)).toMatchObject([{ name: 'summary', output: { messages: { before: 9, after: 6 } } }]);
        expect(calls[5]!.prompt.map((message) => message.role)).toEqual([
            'system',
            'user',
            'user',
            'assistant',
            'tool',
            'assistant',
            'tool',
        ]);
    });

    it('keeps a smaller keepRecent of the agent', async () => {
        const turns = Array.from({ length: 4 }, () => longCallTurn('big', 100));
        const { steps } = await runOnce([...turns, overflow, textTurn('done')], { context: { keepRecent: 2, summaryModel: summarized() } });

        expect(compactionSteps(steps)).toMatchObject([{ output: { messages: { before: 9, after: 4 } } }]);
    });

    it('protects retained results, the trigger and asks in the shorter tail', async () => {
        const keep = defineTool({
            inputSchema: z.object({}),
            retain: true,
            execute: async () => UNTRIMMED,
        });
        const { calls, run } = await runOnce([
            textTurn('{}'),
            callTurn('keep', 100),
            longCallTurn('big', 100),
            callTurn('small', 100),
            callTurn('small', 100),
            overflow,
            textTurn('{"ok":true}'),
        ], {
            tools: { ...compactionTools, keep },
            output: Output.object({ schema: z.object({ ok: z.boolean() }) }),
            context: { summaryModel: summarized() },
        } as Partial<ModelAgentDefinition>);
        const prompt = JSON.stringify(calls[6]!.prompt);

        expect(run.status).toBe('completed');
        expect(prompt).toContain(UNTRIMMED);
        expect(prompt).toContain('\\"task\\": \\"go\\"');
        expect(prompt).toContain('Your last answer was refused');
        expect(prompt).not.toContain(LONG);
    });

    it('compacts below the threshold of a known window', async () => {
        const { run, steps } = await runOnce([...HISTORY, overflow, textTurn('done')], { context: { ...SUMMARY_CONTEXT, summaryModel: summarized() } });

        expect(run.status).toBe('completed');
        expect(compactionSteps(steps)).toMatchObject([{ name: 'summary', output: { contextWindow: SUMMARY_CONTEXT.contextWindow } }]);
    });

    it('fails with the provider\'s error on a second overflow in a row', async () => {
        const {
            calls,
            run,
            steps,
        } = await runOnce(
            [...HISTORY, overflow, { refuse: 'stream', message: `${OVERFLOW}!` }, textTurn('never')],
            { context: { keepRecent: 2, summaryModel: summarized() } },
        );

        expect(run).toMatchObject({ status: 'failed', error: { message: `${OVERFLOW}!` } });
        expect(calls).toHaveLength(4);
        expect(compactionSteps(steps)).toHaveLength(1);
    });

    it('compacts again once a call succeeded', async () => {
        const { run, steps } = await runOnce(
            [...HISTORY, overflow, longCallTurn('big', 100), callTurn('small', 100), overflow, textTurn('done')],
            { context: { keepRecent: 2, summaryModel: summarized() } },
        );

        expect(run).toMatchObject({ status: 'completed', output: 'done' });
        expect(compactionSteps(steps)).toHaveLength(2);
    });

    it('fails with the provider\'s error when the compaction shortened nothing', async () => {
        const {
            calls,
            run,
            steps,
        } = await runOnce([...HISTORY, overflow, textTurn('never')], { context: { summaryModel: summarized() } });

        expect(run).toMatchObject({
            status: 'failed',
            error: { message: OVERFLOW },
            usage: { inputTokens: 200, outputTokens: 20 },
        });
        expect(calls).toHaveLength(3);
        expect(compactionSteps(steps)).toEqual([]);
    });

    it('goes on with the trimmed history when the summary fails', async () => {
        const {
            calls,
            run,
            steps,
        } = await runOnce(
            [...HISTORY, overflow, textTurn('done')],
            { context: { keepRecent: 2, summaryModel: mockModel([]) } },
        );

        expect(run.status).toBe('completed');
        expect(compactionSteps(steps)).toMatchObject([{ name: 'trim', error: { message: 'mock script exhausted' } }]);
        expect(JSON.stringify(calls[3]!.prompt)).not.toContain(UNTRIMMED);
    });

    it('records a failed summary that had nothing to trim, then fails with the provider\'s error', async () => {
        const {
            calls,
            run,
            steps,
        } = await runOnce(
            [longCallTurn('small', 100), callTurn('small', 100), overflow, textTurn('never')],
            { context: { keepRecent: 2, summaryModel: mockModel([textTurn('', 50, 5)]) } },
        );

        expect(run).toMatchObject({
            status: 'failed',
            error: { message: OVERFLOW },
            usage: { inputTokens: 250, outputTokens: 25 },
        });
        expect(calls).toHaveLength(3);
        expect(compactionSteps(steps)).toMatchObject([{ name: 'trim', error: { code: 'incomplete_response' } }]);
    });

    it('gives the summary at most half of what overflowed', async () => {
        const summaryModel = summarized();
        const { run, steps } = await runOnce([...HISTORY, overflow, textTurn('done')], { context: { keepRecent: 2, summaryModel } });
        const [message] = summaryModel.doGenerateCalls[0]!.prompt.filter(({ role }) => role === 'user');
        const [part] = message!.content as { text: string }[];
        const { before } = compactionSteps(steps)[0]!.output.tokens;

        expect(run.status).toBe('completed');
        // 4 characters a token, and the marker of the cut
        expect(part!.text.length).toBeLessThanOrEqual(before * 2 + 100);
        expect(part!.text.length).toBeGreaterThan(before);
        expect(part!.text).toContain('characters removed by compaction');
        expect(part!.text).toContain('"task": "go"');
        expect(part!.text).not.toContain(LONG);
    });
});

describe('no compaction of an overflow', () => {
    it('leaves another refused request alone', async () => {
        const {
            calls,
            run,
            steps,
        } = await runOnce(
            [...HISTORY, { refuse: 'call', message: 'messages: text content blocks must be non-empty' }, textTurn('never')],
            { context: { keepRecent: 2, summaryModel: summarized() } },
        );

        expect(run).toMatchObject({ status: 'failed', error: { message: 'messages: text content blocks must be non-empty' } });
        expect(calls).toHaveLength(3);
        expect(compactionSteps(steps)).toEqual([]);
    });

    it.each(['call', 'stream'] as const)('stays off with context: false (refused %s)', async (refuse) => {
        const {
            calls,
            run,
            steps,
        } = await runOnce([...HISTORY, { refuse, message: OVERFLOW }, textTurn('never')], { context: false });

        expect(run).toMatchObject({ status: 'failed', error: { message: OVERFLOW } });
        expect(calls).toHaveLength(3);
        expect(compactionSteps(steps)).toEqual([]);
    });

    it('keeps the failed step with context: false, like any other stream error', async () => {
        const parts: LanguageModelV4StreamPart[] = [
            { type: 'text-start', id: 't' },
            {
                type: 'text-delta',
                id: 't',
                delta: 'partial',
            },
        ];
        const { steps, checkpoint } = await runOnce([...HISTORY, {
            refuse: 'stream',
            message: OVERFLOW,
            parts,
        }], { context: false });

        expect(steps.at(-1)).toMatchObject({ kind: 'llm', output: { text: 'partial', finishReason: 'error' } });
        expect(checkpoint).toMatchObject({ stepIndex: 2, finishReason: 'error' });
    });

    it.each(['call', 'stream'] as const)('fails before the first step (refused %s)', async (refuse) => {
        const { calls, run } = await runOnce([{ refuse, message: OVERFLOW }, textTurn('never')], { context: { summaryModel: summarized() } });

        expect(run).toMatchObject({ status: 'failed', error: { message: OVERFLOW } });
        expect(calls).toHaveLength(1);
    });

    it('never repeats a call whose tools ran before the error', async () => {
        let ran = 0;
        const count = defineTool({
            inputSchema: z.object({}),
            execute: async () => {
                ran++;

                return 'ok';
            },
        });
        const { run, steps } = await runOnce([
            longCallTurn('count', 100),
            callTurn('count', 100),
            {
                refuse: 'stream',
                message: OVERFLOW,
                parts: [{
                    type: 'tool-call',
                    toolCallId: 'late',
                    toolName: 'count',
                    input: '{}',
                }, {
                    type: 'finish',
                    finishReason: { unified: 'tool-calls', raw: undefined },
                    usage: {
                        inputTokens: {
                            total: 1,
                            noCache: 1,
                            cacheRead: undefined,
                            cacheWrite: undefined,
                        },
                        outputTokens: {
                            total: 1,
                            text: 1,
                            reasoning: undefined,
                        },
                    },
                }],
            },
            textTurn('never'),
        ], { tools: { count }, context: { keepRecent: 2, summaryModel: summarized() } });

        expect(run).toMatchObject({ status: 'failed', error: { message: OVERFLOW } });
        expect(compactionSteps(steps)).toEqual([]);
        expect(ran).toBe(3);
    });
});

describe('an overflow and the run lifecycle', () => {
    it('counts neither the refused call nor the compaction for maxSteps', async () => {
        const { run } = await runOnce(
            [...HISTORY, overflow, textTurn('done')],
            { budget: { maxSteps: 3 }, context: { keepRecent: 2, summaryModel: summarized() } },
        );

        expect(run.status).toBe('completed');
    });

    it('counts the summary for maxTokens once', async () => {
        const script = [...HISTORY, overflow, callTurn('small', 25), textTurn('done', 5, 5)];
        const context = () => ({ keepRecent: 2, summaryModel: summarized() });

        // 110 + 110 + 55 + 35 = 310
        expect((await runOnce(script, { budget: { maxTokens: 311 }, context: context() })).run.status).toBe('completed');
        expect((await runOnce(script, { budget: { maxTokens: 310 }, context: context() })).run).toMatchObject({
            status: 'failed',
            error: { code: 'BudgetExceeded' },
            usage: { inputTokens: 275, outputTokens: 35 },
        });
    });

    it.each(['cancelled', 'interrupted', 'failed'] as const)('ends as %s during the summary, with the checkpoint as it was', async (status) => {
        const clock = new ControllableClock(Date.UTC(2026, 0, 1));
        const summaryModel = hangingSummaryModel();
        const model = refusedModel([...HISTORY, overflow, textTurn('never')]);
        const {
            engine,
            runId,
            state,
        } = await start(
            model,
            { budget: { timeoutMs: 60_000 }, context: { keepRecent: 2, summaryModel } },
            // a drain waits on the clock
            status === 'interrupted' ? {} : { clock, claimTtlMs: 60 * 60_000 },
        );

        await vi.waitFor(() => expect(summaryModel.doGenerateCalls).toHaveLength(1));

        if (status === 'cancelled') {
            await engine.cancel(runId);
        } else if (status === 'interrupted') {
            await engine.drain({ timeoutMs: 20 });
        } else {
            clock.advance(60_000);
        }

        await engine.idle();

        const {
            run,
            checkpoint,
            steps,
        } = await state();

        expect(run.status).toBe(status);
        expect(run.error?.code).toBe(status === 'failed' ? 'Timeout' : undefined);
        expect(checkpoint?.stepIndex).toBe(1);
        expect(compactionSteps(steps)).toEqual([]);
        expect(model.doStreamCalls).toHaveLength(3);
    });

    it('goes on from the compacted checkpoint after a crash before the repeated call answered', async () => {
        // the crashed engine keeps a clock of its own: it renews no claim
        const clock = new ControllableClock(Date.UTC(2026, 0, 1));
        const services = createTestServices({ clock });
        const summaryModel = summarized();
        const context = { keepRecent: 2, summaryModel };
        const model = refusedModel([...HISTORY, overflow, 'hang']);
        const { state } = await start(model, { context }, {
            services,
            clock: new ControllableClock(clock.now()),
            owner: 'A',
        });

        await vi.waitFor(() => expect(model.doStreamCalls).toHaveLength(4));

        const crashed = await state();

        expect(crashed.run).toMatchObject({ status: 'running', claim: { owner: 'A' } });
        expect(crashed.checkpoint).toMatchObject({ stepIndex: 1, finishReason: 'tool-calls' });
        expect(JSON.stringify(crashed.checkpoint?.messages)).toContain(COMPACTION_SUMMARY_PREFIX.trim());

        clock.advance(60 * 60_000);

        const second = refusedModel([textTurn('done')]);
        const { engine } = compactionEngine({ model: second, context }, {
            services,
            clock,
            owner: 'B',
        });

        engines.push(engine);
        await engine.start();
        await engine.idle();

        const {
            run,
            steps,
            checkpoint,
        } = await state();

        expect(run).toMatchObject({
            status: 'completed',
            output: 'done',
            usage: { inputTokens: 350, outputTokens: 35 },
        });
        expect(second.doStreamCalls).toHaveLength(1);
        expect(second.doStreamCalls[0]!.prompt).toEqual(model.doStreamCalls[3]!.prompt);
        expect(compactionSteps(steps)).toHaveLength(1);
        expect(summaryModel.doGenerateCalls).toHaveLength(1);
        expect(checkpoint?.stepIndex).toBe(2);
    });

    it('settles a cancel that lands while the compaction is stored, before the call is repeated', async () => {
        const saved: { cancel?: () => Promise<unknown> } = {};

        class CancellingCheckpointService extends CheckpointService {
            override async save(...args: Parameters<CheckpointService['save']>) {
                const checkpoint = await super.save(...args);

                if (JSON.stringify(checkpoint.messages).includes(COMPACTION_SUMMARY_PREFIX.trim())) {
                    // it waits for the execution, so only its abort is awaited here
                    saved.cancel?.();
                    await new Promise<void>((resolve) => {
                        setImmediate(resolve);
                    });
                }

                return checkpoint;
            }
        }

        const services = createTestServices({ checkpointService: (ctx) => new CancellingCheckpointService(ctx) });
        const model = refusedModel([...HISTORY, overflow, textTurn('never')]);
        const {
            engine,
            runId,
            state,
        } = await start(model, { context: { keepRecent: 2, summaryModel: summarized() } }, { services });

        saved.cancel = () => engine.cancel(runId);
        await engine.idle();

        const {
            run,
            checkpoint,
            steps,
        } = await state();

        expect(run).toMatchObject({ status: 'cancelled', usage: { inputTokens: 250, outputTokens: 25 } });
        expect(compactionSteps(steps)).toHaveLength(1);
        expect(checkpoint?.stepIndex).toBe(1);
    });

    it('compacts in the execution that resumed an approval', async () => {
        const gated = defineTool({
            inputSchema: z.object({}),
            execute: async (_input, { context }) => ((await approve(context, { title: 'Go on?' })).approved ? 'approved' : 'denied'),
        });
        const model = refusedModel([longCallTurn('small', 100), callTurn('gated', 100), overflow, textTurn('done')]);
        const {
            engine,
            runId,
            state,
        } = await start(model, { tools: { ...compactionTools, gated }, context: { keepRecent: 2, summaryModel: summarized() } });

        await engine.idle();
        await engine.approve(runId, { approvalId: approvalWait((await state()).run)!.approvalId, approved: true });
        await engine.idle();

        expect((await state()).run).toMatchObject({ status: 'completed', output: 'done' });
        expect(model.doStreamCalls).toHaveLength(4);
    });

    it('keeps an ask over the compaction, and asks after one', async () => {
        const output = Output.object({ schema: z.object({ ok: z.boolean() }) });
        const {
            calls,
            run,
            checkpoint,
        } = await runOnce([
            textTurn('{}'),
            longCallTurn('small', 100),
            callTurn('small', 100),
            overflow,
            textTurn('{}'),
            textTurn('{}'),
            textTurn('{"ok":true}'),
        ], { output, context: { keepRecent: 2, summaryModel: summarized() } } as Partial<ModelAgentDefinition>);

        // two asks in all, the first one kept by the compaction
        expect(run).toMatchObject({ status: 'failed', error: { code: 'validation_error' } });
        expect(calls).toHaveLength(6);
        expect(checkpoint?.messages.filter((message) => message.providerOptions?.chamvi?.outputAsk)).toHaveLength(2);
    });
});
