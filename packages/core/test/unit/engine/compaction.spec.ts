/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { LanguageModel } from 'ai';
import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { z } from 'zod';
import { defineTool } from '@chamvi/core';
import type { EngineEvent, IEngine, ModelAgentDefinition } from '@chamvi/core';
import { COMPACTION_SUMMARY_PREFIX, COMPACTION_SUMMARY_TASK_LABEL, toSummaryMessage } from '../../../src/engine/execute/compaction/index.ts';
import { 
    LIMITS, 
    makeRun, 
    makeSet, 
    uuidOf, 
} from '../../fixtures/conversation-service.ts';
import {
    SUMMARY_CONTEXT,
    TRIM_CONTEXT,
    UNTRIMMED,
    callTurn,
    compactionEngine,
    compactionEnvelope,
    compactionSteps,
    compactionTools,
    hangingSummaryModel,
    longCallTurn,
    textTurn,
    transcriptText,
} from '../../utils/compaction.ts';
import type { TestEngineOptions } from '../../utils/engine.ts';
import { mockModel } from '../../utils/mock-model.ts';

const engines: IEngine[] = [];

afterEach(async () => {
    await Promise.all(engines.splice(0).map((engine) => engine.stop()));
});

/** Runs one agent to its settled state. */
async function runWorker(
    definition: Partial<ModelAgentDefinition> & { model: LanguageModel | string },
    options: Pick<TestEngineOptions, 'models'> = {},
    payload: unknown = compactionEnvelope.payload,
) {
    const { engine, services } = compactionEngine(definition, options);
    const events: EngineEvent[] = [];

    engines.push(engine);
    engine.on('run.compacted', (event) => {
        events.push(event);
    });
    await engine.start();

    const { runId } = await engine.dispatch({ ...compactionEnvelope, payload });

    await engine.idle();

    return {
        run: await services.runService.findOneOrFail(runId),
        steps: await services.stepService.find(runId),
        checkpoint: await services.checkpointService.findOneOrFail(runId),
        events,
    };
}

describe('compaction, stage 1', () => {
    it('trims when the estimate crosses the threshold, records it and completes', async () => {
        const model = mockModel([callTurn('big', 100), callTurn('small', 9000), textTurn('done')]);
        const {
            run,
            steps,
            checkpoint,
            events,
        } = await runWorker({ model, context: TRIM_CONTEXT });

        expect(run).toMatchObject({ status: 'completed', output: 'done' });
        expect(steps.map((step) => step.kind)).toEqual(['llm', 'tool', 'llm', 'tool', 'compaction', 'llm']);
        expect(steps.map((step) => step.index)).toEqual([0, 1, 2, 3, 4, 5]);

        const [step] = compactionSteps(steps);

        expect(step).toMatchObject({ name: 'trim', output: { stage: 'trim', messages: { before: 5, after: 5 } } });
        expect(step?.output.tokens.before).toBeGreaterThanOrEqual(9000);
        expect(step?.output.tokens.after).toBeLessThan(9000);
        expect(step?.output).not.toHaveProperty('usage');
        expect(step).not.toHaveProperty('error');
        expect(transcriptText(model.doStreamCalls[1]?.prompt as never)).toContain(UNTRIMMED);
        expect(JSON.stringify(model.doStreamCalls[2]?.prompt)).toContain('characters removed by compaction');
        expect(JSON.stringify(model.doStreamCalls[2]?.prompt)).not.toContain(UNTRIMMED);
        expect(transcriptText(checkpoint.messages)).not.toContain(UNTRIMMED);
        expect(checkpoint.messages).toHaveLength(6);
        expect(model.doGenerateCalls).toHaveLength(0);
        expect(events).toEqual([{
            type: 'run.compacted',
            runId: run.id,
            step,
        }]);
    });

    it('does not count a compaction step for maxSteps', async () => {
        const { run, steps } = await runWorker({
            model: mockModel([callTurn('big', 100), callTurn('small', 9000), textTurn('done')]),
            context: TRIM_CONTEXT,
            budget: { maxSteps: 3 },
        });

        expect(run.status).toBe('completed');
        expect(steps.filter((step) => step.kind === 'llm')).toHaveLength(3);
        expect(compactionSteps(steps)).toHaveLength(1);
    });

    it('leaves the trigger message in place, however large', async () => {
        const text = 'p'.repeat(40_000);
        const model = mockModel([callTurn('big', 100), callTurn('small', 9500), textTurn('done')]);
        const { steps, checkpoint } = await runWorker({ model, context: { contextWindow: 10_000, keepRecent: 2 } }, {}, { text });

        expect(compactionSteps(steps).map((step) => step.name)).toEqual(['trim']);
        expect(transcriptText(checkpoint.messages.slice(0, 1))).toContain(text);
        expect(model.doGenerateCalls).toHaveLength(0);
    });

    it('a pass that changes nothing writes nothing', async () => {
        const model = mockModel([callTurn('big', 9500), callTurn('small', 9500), textTurn('done', 9500)]);
        const {
            run,
            steps,
            events,
        } = await runWorker({ model, context: { ...TRIM_CONTEXT, keepRecent: 50 } });

        expect(run.status).toBe('completed');
        expect(compactionSteps(steps)).toEqual([]);
        expect(events).toEqual([]);
        expect(model.doGenerateCalls).toHaveLength(0);
    });

    it('estimates the whole history when the provider reports no usage', async () => {
        const model = mockModel([callTurn('big', 100), callTurn('small', 100), textTurn('done')]);
        const scripted = model.doStream;

        model.doStream = async (options) => {
            const { stream } = await scripted(options);

            return {
                stream: stream.pipeThrough(new TransformStream({
                    transform(chunk, controller) {
                        controller.enqueue(chunk.type === 'finish' ?
                            { ...chunk, usage: { ...chunk.usage, inputTokens: { ...chunk.usage.inputTokens, total: undefined } } } :
                            chunk);
                    },
                })),
            };
        };

        const { steps } = await runWorker({ model, context: { contextWindow: 2300, keepRecent: 2 } });

        expect(compactionSteps(steps)).toMatchObject([{ name: 'trim' }]);
    });
});

describe('compaction, stage 2', () => {
    const work = [longCallTurn('big', 100), callTurn('small', 95_000)];
    const summaryScript = [...work, textTurn('S', 700, 20)];

    it('summarizes when the trim is not enough and stores the summary as the checkpoint', async () => {
        const model = mockModel([...summaryScript, textTurn('done')]);
        const {
            run,
            steps,
            checkpoint,
        } = await runWorker({ model, context: SUMMARY_CONTEXT });

        expect(run.status).toBe('completed');
        expect(compactionSteps(steps)).toMatchObject([{
            name: 'summary',
            output: {
                stage: 'summary',
                messages: { before: 5, after: 4 },
                usage: { inputTokens: 700, outputTokens: 20 },
            },
        }]);
        expect(transcriptText(checkpoint.messages.slice(0, 1))).toContain('go');
        expect(checkpoint.messages[1]).toEqual(toSummaryMessage('S'));
        expect(checkpoint.messages).toHaveLength(5);
        expect(run.usage).toEqual({ inputTokens: 100 + 95_000 + 700 + 100, outputTokens: 10 + 10 + 20 + 10 });
        expect(model.doGenerateCalls).toHaveLength(1);

        const [system, trigger, summary] = model.doStreamCalls[2]!.prompt;

        expect(system).toMatchObject({ role: 'system', content: 'Work.' });
        expect(JSON.stringify(trigger)).toContain('go');
        // the summarizer reads the task as context
        expect(JSON.stringify(model.doGenerateCalls[0]?.prompt)).toContain(COMPACTION_SUMMARY_TASK_LABEL);
        expect(JSON.stringify(model.doGenerateCalls[0]?.prompt)).toMatch(/task\W+go/);
        expect(JSON.stringify(summary)).toContain('[chamvi: summary of the earlier part of this run]');
        // the marker is the engine's: no provider gets it
        expect(JSON.stringify(model.doStreamCalls)).not.toContain('compactionSummary');
    });

    it.each<[string, number, number, string[]]>([
        ['below 25 % of a small window', 10_000, 9000, []],
        ['above 25 % of a small window', 10_000, 10_000, ['summary']],
        ['below twice the output cap in a large window', 100_000, 31_000, []],
        ['above twice the output cap in a large window', 100_000, 32_000, ['summary']],
    ])('needs enough to replace: %s', async (_name, contextWindow, chars, names) => {
        const summaryModel = mockModel([textTurn('S')]);
        const response = callTurn('small', 100);
        const { run, steps } = await runWorker({
            model: mockModel([
                { ...response, parts: [{ type: 'text', text: 'n'.repeat(chars) }, ...response.parts] },
                callTurn('small', contextWindow * 0.95),
                textTurn('done'),
            ]),
            context: {
                contextWindow,
                keepRecent: 2,
                summaryModel,
            },
        });

        expect(run.status).toBe('completed');
        expect(compactionSteps(steps).map((step) => step.name)).toEqual(names);
        expect(summaryModel.doGenerateCalls).toHaveLength(names.length);
    });

    it('counts the summary tokens for maxTokens', async () => {
        // 95120 before the summary, 95840 with it
        const { run } = await runWorker({
            model: mockModel([...summaryScript, callTurn('small', 1), textTurn('never')]),
            context: SUMMARY_CONTEXT,
            budget: { maxTokens: 95_200 },
        });

        expect(run).toMatchObject({ status: 'failed', error: { code: 'BudgetExceeded' } });
    });

    it('falls back to the trim when the summary fails', async () => {
        const {
            run,
            steps,
            checkpoint,
        } = await runWorker({
            model: mockModel([...work, textTurn('done')]),
            context: { ...SUMMARY_CONTEXT, summaryModel: mockModel([]) },
        });
        const [step] = compactionSteps(steps);

        expect(run.status).toBe('completed');
        expect(step).toMatchObject({
            name: 'trim',
            output: { stage: 'trim' },
            error: { message: 'mock script exhausted' },
        });
        expect(transcriptText(checkpoint.messages)).toContain('characters removed by compaction');
    });

    it('documents a failed summary the trim had nothing for, and counts what it spent', async () => {
        const model = mockModel([longCallTurn('small', 100), callTurn('small', 95_000), textTurn('done')]);
        const {
            run,
            steps,
            events,
        } = await runWorker({
            model,
            context: { ...SUMMARY_CONTEXT, summaryModel: mockModel([textTurn('', 300, 5)]) },
        });
        const [step] = compactionSteps(steps);

        expect(run).toMatchObject({ status: 'completed', usage: { inputTokens: 100 + 95_000 + 300 + 100, outputTokens: 35 } });
        expect(step).toMatchObject({
            name: 'trim',
            output: { messages: { before: 5, after: 5 }, usage: { inputTokens: 300, outputTokens: 5 } },
            error: { code: 'incomplete_response' },
        });
        expect(step?.output.tokens.after).toBe(step?.output.tokens.before);
        expect(events).toEqual([]);
    });

    it.each<[string, string, string]>([
        // both replace about 2600 estimated tokens, above the minimum of this window
        ['keeps the history', 'small', 'n'.repeat(10_000)],
        ['keeps the trimmed history', 'big', 'n'.repeat(8000)],
    ])('refuses a summary larger than what it replaces: %s', async (_name, toolName, text) => {
        const summary = 'S'.repeat(16_000);
        const response = callTurn(toolName, 100);
        const {
            run,
            steps,
            checkpoint,
            events,
        } = await runWorker({
            model: mockModel([
                { ...response, parts: [{ type: 'text', text }, ...response.parts] },
                callTurn('small', 12_000),
                textTurn('done'),
            ]),
            context: {
                contextWindow: 10_000,
                keepRecent: 2,
                summaryModel: mockModel([textTurn(summary, 300, 3900)]),
            },
        });
        const [step] = compactionSteps(steps);
        const history = transcriptText(checkpoint.messages);

        expect(run).toMatchObject({ status: 'completed', usage: { inputTokens: 100 + 12_000 + 300 + 100, outputTokens: 3930 } });
        expect(step).toMatchObject({
            name: 'trim',
            output: { messages: { before: 5, after: 5 }, usage: { inputTokens: 300, outputTokens: 3900 } },
            error: { code: 'incomplete_response', message: 'The summary is not smaller than the history it replaces.' },
        });
        expect(history).toContain(text);
        expect(history).not.toContain(summary);
        expect(history.includes('removed by compaction')).toBe(toolName === 'big');
        expect(events).toHaveLength(toolName === 'big' ? 1 : 0);
    });

    it('settles cancelled when a cancel arrives during the summary', async () => {
        const summaryModel = hangingSummaryModel();
        const { engine, services } = compactionEngine({
            model: mockModel(work),
            context: { ...SUMMARY_CONTEXT, summaryModel },
        });

        engines.push(engine);
        await engine.start();

        const { runId } = await engine.dispatch(compactionEnvelope);

        await vi.waitFor(() => expect(summaryModel.doGenerateCalls).toHaveLength(1));
        await engine.cancel(runId);
        await engine.idle();

        expect((await services.runService.findOne(runId))?.status).toBe('cancelled');
        expect(compactionSteps(await services.stepService.find(runId))).toEqual([]);
        expect(transcriptText((await services.checkpointService.findOne(runId))?.messages)).toContain(UNTRIMMED);
    });

    it('keeps a retained tool result through both stages', async () => {
        const kept = 'k'.repeat(8000);
        const {
            run,
            steps,
            checkpoint,
        } = await runWorker({
            model: mockModel([callTurn('keep', 100), longCallTurn('big', 200), callTurn('small', 95_000), textTurn('S'), textTurn('done')]),
            tools: {
                ...compactionTools,
                keep: defineTool({
                    inputSchema: z.object({}),
                    retain: true,
                    execute: async () => kept,
                }),
            },
            context: SUMMARY_CONTEXT,
        });

        expect(run.status).toBe('completed');
        expect(compactionSteps(steps)).toMatchObject([{ name: 'summary' }]);
        expect(transcriptText(checkpoint.messages)).toContain(kept);
        expect(transcriptText(checkpoint.messages)).not.toContain('xxx');
        expect(checkpoint.messages.map((message) => message.role)).toEqual(['user', 'user', 'assistant', 'tool', 'assistant', 'tool', 'assistant']);
    });

    it('leaves the run taint as it was', async () => {
        const { engine, services } = compactionEngine({
            model: mockModel([...summaryScript, textTurn('done')]),
            tools: {
                ...compactionTools,
                big: defineTool({
                    inputSchema: z.object({}),
                    trust: { taint: true },
                    execute: async () => 'x'.repeat(8000),
                }),
            },
            context: SUMMARY_CONTEXT,
        });
        const taints: unknown[] = [];

        engines.push(engine);
        engine.on('run.updated', ({ run }) => {
            if (run.taint) {
                taints.push(run.taint);
            }
        });
        await engine.start();

        const { runId } = await engine.dispatch(compactionEnvelope);

        await engine.idle();
        expect(compactionSteps(await services.stepService.find(runId))).toHaveLength(1);
        expect(taints[0]).toMatchObject({ source: expect.any(String) });
        expect((await services.runService.findOne(runId))?.taint).toEqual(taints[0]);
    });

    it('waits for 10 % of the window before compacting again, then feeds the summary into the next one', async () => {
        const model = mockModel([
            ...work,
            callTurn('small', 84_000),
            // grown by 10 %, but the summary and two small steps are too little to summarize
            longCallTurn('small', 85_000),
            callTurn('small', 96_000),
            textTurn('done'),
        ]);
        const summaryModel = mockModel([textTurn('first facts'), textTurn('second facts')]);
        const { steps } = await runWorker({ model, context: { ...SUMMARY_CONTEXT, summaryModel } });

        expect(steps.map((step) => step.kind).join(' ')).toBe(
            'llm tool llm tool compaction llm tool llm tool llm tool compaction llm',
        );
        expect(JSON.stringify(summaryModel.doGenerateCalls[1]?.prompt)).toContain('first facts');
    });
});

describe('compaction with a recalled conversation', () => {
    it('keeps a trigger that starts with the summary prefix after a recall of notes only', async () => {
        const text = `${COMPACTION_SUMMARY_PREFIX}the real request`;
        const channel = { name: 'chat' };
        const model = mockModel([longCallTurn('small', 100), callTurn('small', 95_000), textTurn('done')]);
        const { engine, services } = compactionEngine({
            model,
            conversation: true,
            context: { ...SUMMARY_CONTEXT, summaryModel: mockModel([textTurn('S')]) },
        }, {
            channels: [channel],
            conversations: { authorize: () => true },
        });

        engines.push(engine);

        // an earlier run left a note, and nothing else to recall
        const identity = {
            agent: 'worker',
            channel: 'chat',
            account: 'main',
            chat: 'private',
            audience: 'direct',
        };
        const { conversationService } = services;
        const scope = await conversationService.resolve(identity);

        await services.runService.create(makeRun(uuidOf('previous'), { status: 'completed' }));
        await conversationService.beginTurn(scope, uuidOf('previous'), 'earlier', LIMITS);
        await conversationService.applyNote(scope, makeSet(uuidOf('previous'), 'name', 'Ada'));
        await conversationService.endTurn(scope, uuidOf('previous'), []);
        await conversationService.reset(identity, { keepNotes: true });

        const { runId } = await engine.channelContext(channel).dispatchConversation(
            {
                agent: 'worker',
                trigger: 'message',
                payload: text,
            },
            {
                account: 'main',
                chat: 'private',
                audience: 'direct',
                text,
            },
        );

        await engine.start();
        await engine.idle();

        const checkpoint = await services.checkpointService.findOneOrFail(runId);
        const [notes, trigger] = model.doStreamCalls[0]!.prompt.filter(({ role }) => role !== 'system');

        expect(JSON.stringify(notes)).toContain('Ada');
        expect(trigger).toMatchObject({ content: [{ text }] });
        expect(compactionSteps(await services.stepService.find(runId))).toMatchObject([{ name: 'summary' }]);
        expect(checkpoint.messages.slice(0, 2)).toEqual([{ role: 'user', content: text }, toSummaryMessage('S')]);
    });

    it('does nothing before the first step, then summarizes the recall and keeps the trigger', async () => {
        const recalled = 'r'.repeat(40_000);
        const summaryModel = mockModel([textTurn('S')]);
        const model = mockModel([textTurn('answer'), callTurn('small', 9000), textTurn('done')]);
        const channel = { name: 'chat' };
        const { engine, services } = compactionEngine({
            model,
            conversation: true,
            context: {
                contextWindow: 1000,
                keepRecent: 1,
                summaryModel,
            },
        }, {
            channels: [channel],
            conversations: { authorize: () => true, limits: { maxItemBytes: 60_000, maxHistoryBytes: 60_000 } },
        });
        const ctx = engine.channelContext(channel);
        const runTurn = async (text: string) => {
            const { runId } = await ctx.dispatchConversation(
                {
                    agent: 'worker',
                    trigger: 'message',
                    payload: text,
                },
                {
                    account: 'main',
                    chat: 'private',
                    audience: 'direct',
                    text,
                },
            );

            await engine.idle();

            return runId;
        };

        engines.push(engine);
        await engine.start();
        await runTurn(recalled);

        const runId = await runTurn('current request');
        const steps = await services.stepService.find(runId);
        const checkpoint = await services.checkpointService.findOneOrFail(runId);

        expect(JSON.stringify(model.doStreamCalls[1]?.prompt)).toContain(recalled);
        expect(steps.map((step) => step.kind)).toEqual(['llm', 'tool', 'compaction', 'llm']);
        expect(JSON.stringify(summaryModel.doGenerateCalls[0]?.prompt)).toContain(recalled);
        expect(checkpoint.messages.slice(0, 2)).toEqual([
            { role: 'user', content: 'current request' },
            toSummaryMessage('S'),
        ]);
    });
});

describe('compaction, the window', () => {
    it.each<[string, Partial<ModelAgentDefinition>]>([
        ['context false', { context: false }],
        ['no known window', {}],
    ])('never compacts with %s', async (_name, definition) => {
        const model = mockModel([callTurn('big', 100), callTurn('small', 1_000_000), textTurn('done')]);
        const { run, steps } = await runWorker({ model, ...definition });

        expect(run.status).toBe('completed');
        expect(compactionSteps(steps)).toEqual([]);
        expect(JSON.stringify(model.doStreamCalls[2]?.prompt)).toContain(UNTRIMMED);
    });

    it('reads the window from the resolver for a string model', async () => {
        const model = mockModel([callTurn('big', 100), callTurn('small', 9000), textTurn('done')]);
        const { steps } = await runWorker({ model: 'p/m', context: { keepRecent: 2 } }, {
            models: {
                check() {},
                resolve: () => model,
                contextWindow: () => 10_000,
            },
        });

        expect(compactionSteps(steps)).toHaveLength(1);
    });

    it('fails the run when the summary model cannot be resolved', async () => {
        const model = mockModel([textTurn('done')]);
        const { engine, services } = compactionEngine({ model, context: { ...SUMMARY_CONTEXT, summaryModel: 'p/gone' } }, {
            models: {
                check() {},
                resolve: () => {
                    throw new Error('gone');
                },
            },
        });

        engines.push(engine);
        await engine.start();

        const { runId } = await engine.dispatch(compactionEnvelope);

        await engine.idle();
        expect(await services.runService.findOne(runId)).toMatchObject({ status: 'failed', error: { message: 'Model "p/gone" could not be resolved: gone' } });
        expect(model.doStreamCalls).toHaveLength(0);
    });
});
