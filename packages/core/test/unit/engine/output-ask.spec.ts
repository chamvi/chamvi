/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { Output } from 'ai';
import type { ModelMessage } from 'ai';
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
import type { IEngine, ModelAgentDefinition, RunDelta } from '@chamvi/core';
import type { Checkpoint } from '@chamvi/core-kit';
import { CheckpointService } from '../../../src/checkpoint/index.ts';
import type { CheckpointServiceContext } from '../../../src/checkpoint/index.ts';
import { COMPACTION_SUMMARY_PREFIX } from '../../../src/engine/execute/compaction/index.ts';
import { toOutputAsk } from '../../../src/engine/execute/output-ask/message.ts';
import { approvalWait } from '../../utils/approvals.ts';
import {
    SUMMARY_CONTEXT,
    callTurn,
    compactionEngine,
    compactionEnvelope,
    compactionSteps,
    compactionTools,
    hangingAfter,
    longCallTurn,
    textTurn,
} from '../../utils/compaction.ts';
import { ControllableClock } from '../../utils/clock.ts';
import { createTestServices } from '../../utils/engine.ts';
import type { TestServiceSet } from '../../utils/engine.ts';
import { mockModel } from '../../utils/mock-model.ts';
import type { MockResponse } from '../../utils/mock-model.ts';

const output = Output.object({
    schema: z.object({
        label: z.string(),
        count: z.number(),
    }),
});

const SECRET = 'rejected-value';
const VALID = '{"label":"bug","count":1}';
const INVALID = `{"label":"bug","count":"${SECRET}"}`;

const ASK = /^Your last answer was refused/;

const engines: IEngine[] = [];

afterEach(async () => {
    await Promise.all(engines.splice(0).map((engine) => engine.stop()));
});

function make(
    definition: Partial<ModelAgentDefinition>,
    options: Parameters<typeof compactionEngine>[1] = {},
) {
    const made = compactionEngine({ output, ...definition } as Partial<ModelAgentDefinition>, { onError: () => {}, ...options });

    engines.push(made.engine);

    return made;
}

async function runOnce(
    responses: MockResponse[],
    definition: Partial<ModelAgentDefinition> = {},
    settings: { provider?: string; modelId?: string } = {},
) {
    const model = mockModel(responses, settings);
    const { engine, services } = make({ model, ...definition });

    await engine.start();

    const { runId } = await engine.dispatch(compactionEnvelope);

    await engine.idle();

    return { calls: model.doStreamCalls, ...await stateOf(services, runId) };
}

async function stateOf(services: TestServiceSet, runId: string) {
    return {
        run: await services.runService.findOneOrFail(runId),
        steps: await services.stepService.find(runId),
        checkpoint: await services.checkpointService.findOne(runId),
    };
}

type Call = MockLanguageModelV4['doStreamCalls'][number];

/** The texts of the call's user messages. */
function userTexts({ prompt }: Call): string[] {
    return prompt.flatMap((message) => (message.role === 'user' ?
        message.content.map((part) => (part.type === 'text' ? part.text : part.type)) :
        []));
}

function asksOf(messages: ModelMessage[] | undefined): ModelMessage[] {
    return messages?.filter((message) => message.providerOptions?.chamvi?.outputAsk === true) ?? [];
}

/** Hands the save of a checkpoint that holds an ask to `onAsk`. */
class AskCheckpointService extends CheckpointService {
    protected readonly onAsk: (save: () => Promise<Checkpoint>) => Promise<Checkpoint>;

    constructor(ctx: CheckpointServiceContext, onAsk: (save: () => Promise<Checkpoint>) => Promise<Checkpoint>) {
        super(ctx);
        this.onAsk = onAsk;
    }

    override async save(...args: Parameters<CheckpointService['save']>): Promise<Checkpoint> {
        const save = () => super.save(...args);

        return asksOf(args[0].messages).length > 0 ? this.onAsk(save) : save();
    }
}

describe('asking again for a structured output', () => {
    it('completes with the corrected answer and the usage of both calls', async () => {
        const {
            calls,
            run,
            steps,
            checkpoint,
        } = await runOnce([textTurn(INVALID, 100, 10), textTurn(VALID, 200, 20)]);

        expect(run).toMatchObject({
            status: 'completed',
            output: { label: 'bug', count: 1 },
            usage: { inputTokens: 300, outputTokens: 30 },
        });
        expect(steps.map((step) => step.kind)).toEqual(['llm', 'llm']);
        expect(checkpoint).toMatchObject({ stepIndex: 1, finishReason: 'stop' });
        expect(checkpoint?.messages.map((message) => message.role)).toEqual(['user', 'assistant', 'user', 'assistant']);
        expect(calls[1]!.prompt.map((message) => message.role)).toEqual(['system', 'user', 'assistant', 'user']);
    });

    it('names the paths and what the schema expects, never the refused value', async () => {
        const { calls, checkpoint } = await runOnce([textTurn(INVALID), textTurn(VALID)]);
        const [ask] = asksOf(checkpoint?.messages);

        expect(ask?.content).toBe([
            'Your last answer was refused: it does not match the expected schema at:',
            '- count: expected number',
            'Answer again with the complete corrected output.',
        ].join('\n'));
        expect(JSON.stringify(ask)).not.toContain(SECRET);

        // the marker stays in the store
        const sent = calls[1]!.prompt.at(-1)!;

        expect(sent).toMatchObject({ role: 'user', content: [{ type: 'text', text: ask?.content }] });
        expect(sent.providerOptions).toBeUndefined();
    });

    it('says only that an unparsable answer is no JSON', async () => {
        const { run, checkpoint } = await runOnce([textTurn(`${SECRET} {`), textTurn(VALID)]);

        expect(run.status).toBe('completed');
        expect(asksOf(checkpoint?.messages)[0]?.content).toBe(
            'Your last answer was refused: it is not valid JSON.\nAnswer again with the complete corrected output.',
        );
    });

    it('names at most 20 issues, each path cut to 200 characters', async () => {
        const long = 'k'.repeat(500);
        const { checkpoint } = await runOnce([
            textTurn(JSON.stringify({ [long]: 'x', ...Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`k${i}`, 'x'])) })),
            textTurn('{}'),
        ], { output: Output.object({ schema: z.record(z.string(), z.number()) }) });
        const lines = String(asksOf(checkpoint?.messages)[0]?.content).split('\n').filter((line) => line.startsWith('- '));

        expect(lines).toHaveLength(20);
        expect(lines[0]).toBe(`- ${'k'.repeat(200)}: expected number`);
    });

    it('fails with a validation error after two asks', async () => {
        const {
            calls,
            run,
            checkpoint,
        } = await runOnce([
            textTurn(INVALID),
            textTurn('no json'),
            textTurn(INVALID),
            textTurn(VALID),
        ]);

        expect(run).toMatchObject({
            status: 'failed',
            error: { code: 'validation_error' },
            usage: { inputTokens: 300, outputTokens: 30 },
        });
        expect(calls).toHaveLength(3);
        expect(asksOf(checkpoint?.messages)).toHaveLength(2);
    });

    it('lets the model use tools for the corrected answer and numbers the steps on', async () => {
        const model = mockModel([callTurn('small', 10), textTurn(INVALID), callTurn('small', 10), textTurn(VALID)]);
        const { engine, services } = make({ model });
        const deltas: RunDelta[] = [];

        engine.on('run.delta', (event) => {
            deltas.push(event.delta);
        });
        await engine.start();

        const { runId } = await engine.dispatch(compactionEnvelope);

        await engine.idle();

        const {
            run,
            checkpoint,
            steps,
        } = await stateOf(services, runId);

        expect(run.status).toBe('completed');
        expect(checkpoint?.stepIndex).toBe(3);
        expect(deltas.map((delta) => delta.step)).toEqual([1, 3]);
        expect(steps.map((step) => step.index)).toEqual([0, 1, 2, 3, 4, 5]);
    });

    it('asks nothing for a cut answer', async () => {
        const scripted = mockModel([textTurn(INVALID), textTurn(VALID)]);
        const model = new MockLanguageModelV4({
            doStream: async (options) => {
                const { stream } = await scripted.doStream(options);

                return {
                    stream: stream.pipeThrough(new TransformStream({
                        transform(part, controller) {
                            controller.enqueue(part.type === 'finish' ?
                                { ...part, finishReason: { unified: 'length', raw: undefined } } :
                                part);
                        },
                    })),
                };
            },
        });
        const { engine, services } = make({ model });

        await engine.start();

        const { runId } = await engine.dispatch(compactionEnvelope);

        await engine.idle();

        expect((await stateOf(services, runId)).run.error?.code).toBe('incomplete_response');
        expect(model.doStreamCalls).toHaveLength(1);
    });
});

describe('budgets of an ask', () => {
    it('asks nothing without a step left', async () => {
        const {
            calls,
            run,
            checkpoint,
        } = await runOnce([callTurn('small', 10), textTurn(INVALID), textTurn(VALID)], { budget: { maxSteps: 2 } });

        expect(run).toMatchObject({ status: 'failed', error: { code: 'validation_error' } });
        expect(calls).toHaveLength(2);
        expect(asksOf(checkpoint?.messages)).toEqual([]);
    });

    it('counts maxSteps over the rounds', async () => {
        const { calls, run } = await runOnce([
            callTurn('small', 10),
            textTurn(INVALID),
            callTurn('small', 10),
            textTurn(VALID),
        ], { budget: { maxSteps: 3 } });

        expect(run).toMatchObject({ status: 'failed', error: { code: 'BudgetExceeded' } });
        expect(calls).toHaveLength(3);
    });

    it('asks nothing without a token left', async () => {
        const { calls, run } = await runOnce([textTurn(INVALID, 90, 10), textTurn(VALID)], { budget: { maxTokens: 100 } });

        expect(run).toMatchObject({ status: 'failed', error: { code: 'validation_error' } });
        expect(calls).toHaveLength(1);
    });

    it('counts the tokens of each round once', async () => {
        const responses = [textTurn(INVALID, 30, 10), callTurn('small', 30), textTurn(VALID, 5, 5)];
        const enough = await runOnce(responses, { budget: { maxTokens: 81 } });

        // 40 + 40 leaves one token: a round counted twice would stop here
        expect(enough.run).toMatchObject({ status: 'completed', usage: { inputTokens: 65, outputTokens: 25 } });

        const spent = await runOnce(responses, { budget: { maxTokens: 80 } });

        // and a round left out would go on
        expect(spent.run).toMatchObject({
            status: 'failed',
            error: { code: 'BudgetExceeded' },
            usage: { inputTokens: 60, outputTokens: 20 },
        });
        expect(spent.calls).toHaveLength(2);
    });

    it('covers every round with one timeout', async () => {
        const clock = new ControllableClock(Date.UTC(2026, 0, 1));
        const scripted = hangingAfter([textTurn(INVALID)]);
        const model = new MockLanguageModelV4({
            doStream: async (options) => {
                if (model.doStreamCalls.length === 1) {
                    clock.advance(600);
                }

                return scripted.doStream(options);
            },
        });
        const { engine, services } = make({ model, budget: { timeoutMs: 1000 } }, { clock, claimTtlMs: 60 * 60_000 });

        await engine.start();

        const { runId } = await engine.dispatch(compactionEnvelope);

        await vi.waitFor(() => expect(scripted.doStreamCalls).toHaveLength(2));
        clock.advance(400);
        await engine.idle();

        expect((await stateOf(services, runId)).run).toMatchObject({
            status: 'failed',
            error: { code: 'Timeout' },
            usage: { inputTokens: 100, outputTokens: 10 },
        });
    });

    it('ends a silent model call of a later round at the stall limit', async () => {
        const clock = new ControllableClock(Date.UTC(2026, 0, 1));
        const model = hangingAfter([textTurn(INVALID)]);
        const { engine, services } = make({ model, modelTimeout: { firstChunkMs: 1000 } }, { clock, claimTtlMs: 60 * 60_000 });

        await engine.start();

        const { runId } = await engine.dispatch(compactionEnvelope);

        await vi.waitFor(() => expect(model.doStreamCalls).toHaveLength(2));
        clock.advance(1000);
        await engine.idle();

        expect((await stateOf(services, runId)).run.error?.code).toBe('model_stalled');
    });
});

describe('an ask and the run lifecycle', () => {
    it('keeps the count over a drain', async () => {
        const model = hangingAfter([textTurn(INVALID)]);
        const first = make({ model }, { owner: 'A' });
        const { services } = first;

        await first.engine.start();

        const { runId } = await first.engine.dispatch(compactionEnvelope);

        await vi.waitFor(() => expect(model.doStreamCalls).toHaveLength(2));
        await first.engine.drain({ timeoutMs: 20 });

        const drained = await stateOf(services, runId);

        expect(drained.run.status).toBe('interrupted');
        expect(drained.checkpoint).toMatchObject({ stepIndex: 0, finishReason: 'stop' });
        expect(asksOf(drained.checkpoint?.messages)).toHaveLength(1);

        const secondModel = mockModel([textTurn(INVALID), textTurn(INVALID), textTurn(VALID)]);
        const second = make({ model: secondModel }, { services, owner: 'B' });

        await second.engine.start();
        await second.engine.idle();

        const { run, checkpoint } = await stateOf(services, runId);

        // the resumed call answers the first ask, then one more is left
        expect(userTexts(secondModel.doStreamCalls[0]!).at(-1)).toMatch(ASK);
        expect(secondModel.doStreamCalls).toHaveLength(2);
        expect(run).toMatchObject({
            status: 'failed',
            error: { code: 'validation_error' },
            usage: { inputTokens: 300 },
        });
        expect(asksOf(checkpoint?.messages)).toHaveLength(2);
    });

    it('keeps the ask and the count over a crash before the answer', async () => {
        // the crashed engine keeps a clock of its own: it renews no claim
        const clock = new ControllableClock(Date.UTC(2026, 0, 1));
        const services = createTestServices({ clock });
        const model = hangingAfter([textTurn(INVALID)]);
        const first = make({ model }, {
            services,
            clock: new ControllableClock(clock.now()),
            owner: 'A',
        });

        await first.engine.start();

        const { runId } = await first.engine.dispatch(compactionEnvelope);

        await vi.waitFor(() => expect(model.doStreamCalls).toHaveLength(2));

        const crashed = await stateOf(services, runId);

        expect(crashed.run).toMatchObject({ status: 'running', claim: { owner: 'A' } });
        expect(asksOf(crashed.checkpoint?.messages)).toHaveLength(1);

        clock.advance(60 * 60_000);

        const secondModel = mockModel([textTurn(INVALID), textTurn(INVALID), textTurn(VALID)]);
        const second = make({ model: secondModel }, {
            services,
            clock,
            owner: 'B',
        });

        await second.engine.start();
        await second.engine.idle();

        const { run, checkpoint } = await stateOf(services, runId);

        expect(secondModel.doStreamCalls[0]!.prompt).toEqual(model.doStreamCalls[1]!.prompt);
        expect(secondModel.doStreamCalls).toHaveLength(2);
        expect(run).toMatchObject({
            status: 'failed',
            error: { code: 'validation_error' },
            usage: { inputTokens: 300, outputTokens: 30 },
        });
        expect(asksOf(checkpoint?.messages)).toHaveLength(2);
    });

    it.each([
        ['settles a stored answer without a model call', VALID, 0, 0, 'completed'],
        ['asks for a stored answer the schema refuses', INVALID, 0, 1, 'completed'],
        ['fails a stored answer the schema refuses after the last ask', INVALID, 2, 0, 'failed'],
    ])('%s', async (_name, answer, asked, calls, status) => {
        const model = mockModel([textTurn(VALID)]);
        const { engine, services } = make({ model });
        const { runId } = await engine.dispatch(compactionEnvelope);
        const refused: ModelMessage[] = [{ role: 'assistant', content: INVALID }, toOutputAsk(undefined)];

        // what a process leaves that ends between the checkpoint of its last step and the settle
        await services.checkpointService.save({
            runId,
            stepIndex: asked,
            messages: [
                { role: 'user', content: 'go' },
                ...Array.from({ length: asked }, () => refused).flat(),
                { role: 'assistant', content: [{ type: 'text', text: answer }] },
            ],
            finishReason: 'stop',
            createdAt: new Date(),
        });
        await engine.start();
        await engine.idle();

        const { run, checkpoint } = await stateOf(services, runId);

        expect(model.doStreamCalls).toHaveLength(calls);
        expect(run).toMatchObject(status === 'completed' ?
            { status, output: { label: 'bug', count: 1 } } :
            { status, error: { code: 'validation_error' } });
        expect(asksOf(checkpoint?.messages)).toHaveLength(asked + calls);

        if (calls > 0) {
            expect(userTexts(model.doStreamCalls[0]!).at(-1)).toMatch(ASK);
        }
    });

    describe.each(['live', 'stored'] as const)('while the check of a %s answer is pending', (source) => {
        async function startChecking() {
            const clock = new ControllableClock(Date.UTC(2026, 0, 1));
            const checking = Promise.withResolvers<void>();
            const check = Promise.withResolvers<never>();
            const slow = Object.create(output) as typeof output;

            slow.parseCompleteOutput = () => {
                checking.resolve();

                return check.promise;
            };

            const model = mockModel([textTurn(INVALID), textTurn(VALID)]);
            const { engine, services } = make(
                {
                    model,
                    output: slow,
                    budget: { timeoutMs: 1000 },
                },
                { clock, claimTtlMs: 60 * 60_000 },
            );
            const { runId } = await engine.dispatch(compactionEnvelope);

            if (source === 'stored') {
                await services.checkpointService.save({
                    runId,
                    stepIndex: 0,
                    messages: [{ role: 'user', content: 'go' }, { role: 'assistant', content: INVALID }],
                    finishReason: 'stop',
                    createdAt: new Date(clock.now()),
                });
            }

            await engine.start();
            await checking.promise;

            return {
                clock,
                engine,
                refuse: () => check.reject(new Error('refused')),
                // no ask is stored and no other model call starts
                settled: async () => {
                    const { run, checkpoint } = await stateOf(services, runId);

                    expect(asksOf(checkpoint?.messages)).toHaveLength(0);
                    expect(model.doStreamCalls).toHaveLength(source === 'live' ? 1 : 0);

                    return run;
                },
                runId,
            };
        }

        it('fails the run at the timeout', async () => {
            const {
                clock,
                engine,
                settled,
            } = await startChecking();

            clock.advance(1000);
            await engine.idle();

            expect(await settled()).toMatchObject({ status: 'failed', error: { code: 'Timeout' } });
        });

        it('reports the timeout of a check that refuses the answer too late', async () => {
            const {
                clock,
                engine,
                refuse,
                settled,
            } = await startChecking();

            clock.advance(1000);
            refuse();
            await engine.idle();

            expect(await settled()).toMatchObject({ status: 'failed', error: { code: 'Timeout' } });
        });

        it('cancels the run', async () => {
            const {
                engine,
                runId,
                settled,
            } = await startChecking();

            await engine.cancel(runId);
            await engine.idle();

            expect(await settled()).toMatchObject({ status: 'cancelled' });
        });

        it('interrupts the run on a drain', async () => {
            const {
                clock,
                engine,
                settled,
            } = await startChecking();
            let drained = false;
            const draining = engine.drain({ timeoutMs: 1 }).then(() => {
                drained = true;
            });

            // the drain's deadline is on the engine's clock, far before the run's
            await vi.waitFor(() => {
                clock.advance(1);
                expect(drained).toBe(true);
            });
            await draining;

            expect(await settled()).toMatchObject({ status: 'interrupted' });
        });
    });

    it('keeps the deadline of a stored answer for its correction round', async () => {
        const clock = new ControllableClock(Date.UTC(2026, 0, 1));
        const slow = Object.create(output) as typeof output;

        slow.parseCompleteOutput = async (...args) => {
            clock.advance(600);

            return output.parseCompleteOutput(...args);
        };

        const model = hangingAfter([]);
        const { engine, services } = make(
            {
                model,
                output: slow,
                budget: { timeoutMs: 1000 },
            },
            { clock, claimTtlMs: 60 * 60_000 },
        );
        const { runId } = await engine.dispatch(compactionEnvelope);

        await services.checkpointService.save({
            runId,
            stepIndex: 0,
            messages: [{ role: 'user', content: 'go' }, { role: 'assistant', content: INVALID }],
            finishReason: 'stop',
            createdAt: new Date(clock.now()),
        });
        await engine.start();
        await vi.waitFor(() => expect(model.doStreamCalls).toHaveLength(1));
        clock.advance(400);
        await engine.idle();

        expect((await stateOf(services, runId)).run).toMatchObject({ status: 'failed', error: { code: 'Timeout' } });
    });

    it('starts no model call after a cancel between two rounds', async () => {
        const model = mockModel([textTurn(INVALID), textTurn(VALID)]);
        let cancel: (() => Promise<unknown>) | undefined;
        const services = createTestServices({
            checkpointService: (ctx) => new AskCheckpointService(ctx, async (save) => {
                const checkpoint = await save();

                // it waits for the execution, so only its abort is awaited here
                cancel?.();
                await new Promise<void>((resolve) => {
                    setImmediate(resolve);
                });

                return checkpoint;
            }),
        });
        const { engine } = make({ model }, { services });

        await engine.start();

        const { runId } = await engine.dispatch(compactionEnvelope);

        cancel = () => engine.cancel(runId);
        await engine.idle();

        const { run, checkpoint } = await stateOf(services, runId);

        expect(run).toMatchObject({ status: 'cancelled', usage: { inputTokens: 100, outputTokens: 10 } });
        expect(run.error).toBeUndefined();
        expect(asksOf(checkpoint?.messages)).toHaveLength(1);
        expect(model.doStreamCalls).toHaveLength(1);
    });

    it('fails the run when the ask cannot be stored', async () => {
        const model = mockModel([textTurn(INVALID), textTurn(VALID)]);
        const services = createTestServices({ checkpointService: (ctx) => new AskCheckpointService(ctx, () => Promise.reject(new Error('store down'))) });
        const { engine } = make({ model }, { services });

        await engine.start();

        const { runId } = await engine.dispatch(compactionEnvelope);

        await engine.idle();

        expect((await stateOf(services, runId)).run).toMatchObject({ status: 'failed', error: { message: 'store down' } });
        expect(model.doStreamCalls).toHaveLength(1);
    });

    it('cancels a run during the round after an ask', async () => {
        const model = hangingAfter([textTurn(INVALID)]);
        const { engine, services } = make({ model });

        await engine.start();

        const { runId } = await engine.dispatch(compactionEnvelope);

        await vi.waitFor(() => expect(model.doStreamCalls).toHaveLength(2));
        await engine.cancel(runId);
        await engine.idle();

        expect((await stateOf(services, runId)).run).toMatchObject({ status: 'cancelled', usage: { inputTokens: 100 } });
    });

    it('asks in the execution that resumed an approval, within its extra step', async () => {
        const gated = defineTool({
            inputSchema: z.object({}),
            execute: async (_input, { context }) => ((await approve(context, { title: 'Go on?' })).approved ? 'approved' : 'denied'),
        });
        const model = mockModel([callTurn('gated', 10), textTurn(INVALID), textTurn(VALID)]);
        const { engine, services } = make({
            model,
            tools: { gated },
            budget: { maxSteps: 2 },
        });

        await engine.start();

        const { runId } = await engine.dispatch(compactionEnvelope);

        await engine.idle();

        const wait = approvalWait(await services.runService.findOneOrFail(runId))!;

        await engine.approve(runId, { approvalId: wait.approvalId, approved: true });
        await engine.idle();

        const { run, checkpoint } = await stateOf(services, runId);

        expect(run).toMatchObject({ status: 'completed', output: { label: 'bug', count: 1 } });
        expect(checkpoint?.messages.map((message) => message.role)).toEqual([
            'user',
            'assistant',
            'tool',
            'assistant',
            'user',
            'assistant',
        ]);
    });

    it('answers an ask within the extra step of an approval also after a drain', async () => {
        const gated = defineTool({
            inputSchema: z.object({}),
            execute: async (_input, { context }) => ((await approve(context, { title: 'Go on?' })).approved ? 'approved' : 'denied'),
        });
        const definition = { tools: { gated }, budget: { maxSteps: 2 } };
        const model = hangingAfter([callTurn('gated', 10), textTurn(INVALID)]);
        const { engine, services } = make({ model, ...definition }, { owner: 'A' });

        await engine.start();

        const { runId } = await engine.dispatch(compactionEnvelope);

        await engine.idle();

        const wait = approvalWait(await services.runService.findOneOrFail(runId))!;

        await engine.approve(runId, { approvalId: wait.approvalId, approved: true });
        await vi.waitFor(() => expect(model.doStreamCalls).toHaveLength(3));
        await engine.drain({ timeoutMs: 20 });

        // one more answer, and no step beyond it
        const secondModel = mockModel([textTurn(INVALID), textTurn(VALID)]);
        const second = make({ model: secondModel, ...definition }, { services, owner: 'B' });

        await second.engine.start();
        await second.engine.idle();

        expect(userTexts(secondModel.doStreamCalls[0]!).at(-1)).toMatch(ASK);
        expect(secondModel.doStreamCalls).toHaveLength(1);
        expect((await stateOf(services, runId)).run).toMatchObject({ status: 'failed', error: { code: 'validation_error' } });
    });

    it('gives an ask no step beyond a lowered limit', async () => {
        const model = hangingAfter([callTurn('small', 10), textTurn(INVALID)]);
        const { engine, services } = make({ model, budget: { maxSteps: 3 } }, { owner: 'A' });

        await engine.start();

        const { runId } = await engine.dispatch(compactionEnvelope);

        await vi.waitFor(() => expect(model.doStreamCalls).toHaveLength(3));
        await engine.drain({ timeoutMs: 20 });

        const secondModel = mockModel([textTurn(VALID)]);
        const second = make({ model: secondModel, budget: { maxSteps: 1 } }, { services, owner: 'B' });

        await second.engine.start();
        await second.engine.idle();

        expect(secondModel.doStreamCalls).toHaveLength(0);
        expect((await stateOf(services, runId)).run.status).toBe('failed');
    });

    it('names the choices, bounds and format the schema expects', () => {
        const schema = z.object({
            label: z.enum(['bug', 'feature']),
            count: z.number().min(3),
            share: z.number().lt(1),
            mail: z.email(),
        });
        const { error } = schema.safeParse({
            label: 'secret',
            count: 1,
            share: 7,
            mail: 'secret',
        });
        const { content } = toOutputAsk({ cause: error });

        expect(content).toContain('- label: expected one of "bug", "feature"\n');
        expect(content).toContain('- count: expected at least 3\n');
        expect(content).toContain('- share: expected less than 1\n');
        expect(content).toContain('- mail: expected format email\n');
        expect(content).not.toContain('secret');
    });

    it('takes the choices of a Zod issue only: another library may list the refused values', () => {
        const { content } = toOutputAsk({
            cause: {
                issues: [{
                    path: ['label'],
                    message: 'invalid',
                    values: ['secret'],
                }],
            },
        });

        expect(content).toContain('- label\n');
        expect(content).not.toContain('secret');
    });

    it('sends the bytes of an attachment again and marks one cache breakpoint in the messages', async () => {
        const model = mockModel([textTurn(INVALID), textTurn(VALID)], { provider: 'anthropic.messages', modelId: 'claude-opus-5-6' });
        const { engine, services } = make({ model });

        await engine.start();

        const { runId } = await engine.dispatch({
            ...compactionEnvelope,
            attachments: [{ mediaType: 'image/png', data: new Uint8Array([1, 2, 3]) }],
        });

        await engine.idle();

        const { run, checkpoint } = await stateOf(services, runId);
        const { prompt } = model.doStreamCalls[1]!;

        expect(run.status).toBe('completed');
        expect(prompt[1]).toMatchObject({ role: 'user', content: [{ type: 'text' }, { type: 'file', mediaType: 'image/png' }] });
        expect(JSON.stringify(prompt)).not.toContain('chamvi-artifact:');
        expect(JSON.stringify(checkpoint?.messages)).toContain('chamvi-artifact:');
        expect(prompt.filter((message) => message.role !== 'system' && message.providerOptions)).toEqual([prompt.at(-1)]);
    });
});

describe('an ask and the compaction', () => {
    it('keeps the trigger and the ask in a compaction after the ask', async () => {
        const summaryModel = mockModel([textTurn('S')]);
        const {
            calls,
            run,
            steps,
            checkpoint,
        } = await runOnce([
            textTurn(INVALID),
            longCallTurn('small', 100),
            callTurn('small', 95_000),
            textTurn(INVALID),
            textTurn(VALID),
        ], { tools: compactionTools, context: { ...SUMMARY_CONTEXT, summaryModel } });

        expect(compactionSteps(steps)).toMatchObject([{ name: 'summary' }]);

        const [trigger, summary, ask, ...tail] = userTexts(calls[3]!);

        expect(trigger).toContain('"go"');
        expect(summary).toBe(`${COMPACTION_SUMMARY_PREFIX}S`);
        expect(ask).toMatch(ASK);
        expect(tail).toEqual([]);
        // the trigger is the task of the summary, not the ask
        expect(JSON.stringify(summaryModel.doGenerateCalls[0]!.prompt)).toContain('\\"go\\"');

        // the kept ask still counts: one more, then the answer
        expect(asksOf(checkpoint?.messages)).toHaveLength(2);
        expect(run.status).toBe('completed');
    });

    it('asks after a compaction', async () => {
        const summaryModel = mockModel([textTurn('S')]);
        const { calls, run } = await runOnce([
            longCallTurn('small', 100),
            callTurn('small', 95_000),
            textTurn(INVALID),
            textTurn(VALID),
        ], { tools: compactionTools, context: { ...SUMMARY_CONTEXT, summaryModel } });

        expect(run.status).toBe('completed');
        expect(userTexts(calls[3]!)).toEqual([
            expect.stringContaining('"go"'),
            `${COMPACTION_SUMMARY_PREFIX}S`,
            expect.stringMatching(ASK),
        ]);
    });
});
