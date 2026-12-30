/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { LanguageModelV4CallOptions, LanguageModelV4StreamPart, LanguageModelV4StreamResult } from '@ai-sdk/provider';
import { APICallError, simulateReadableStream } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { z } from 'zod';
import { defineModelAgent, defineTool } from '@chamvi/core';
import type { IEngine, ModelAgentDefinition } from '@chamvi/core';
import { watchExecutionModel } from '../../../src/engine/execute/run/model.ts';
import type { RunExecution } from '../../../src/engine/execute/run/module.ts';
import { ControllableClock } from '../../utils/clock.ts';
import { createTestEngine, createTestServices } from '../../utils/engine.ts';
import { mockModel } from '../../utils/mock-model.ts';

const FIRST = 5 * 60_000;
const CHUNK = 2 * 60_000;

class CountingClock extends ControllableClock {
    get pending(): number {
        return this.timers.length;
    }
}

const engines: IEngine[] = [];

afterEach(() => {
    for (const engine of engines.splice(0)) {
        engine.stop();
    }
});

/** Lets the stream pipeline and the store settle; no clock moves. */
async function flush(): Promise<void> {
    for (let i = 0; i < 20; i++) {
        await new Promise<void>((resolve) => {
            setImmediate(resolve);
        });
    }
}

const START: LanguageModelV4StreamPart = { type: 'stream-start', warnings: [] };
const METADATA: LanguageModelV4StreamPart = {
    type: 'response-metadata',
    id: 'r1',
    modelId: 'm',
};

const delta = (text: string): LanguageModelV4StreamPart => ({
    type: 'text-delta',
    id: 't',
    delta: text,
});

const FINISH: LanguageModelV4StreamPart = {
    type: 'finish',
    finishReason: { unified: 'stop', raw: undefined },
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
};

/** A provider the test feeds by hand; it ignores its abort signal. */
function handModel() {
    const calls: LanguageModelV4CallOptions[] = [];
    let controller: ReadableStreamDefaultController<LanguageModelV4StreamPart> | undefined;
    const model = new MockLanguageModelV4({
        doStream: async (options) => {
            calls.push(options);

            return {
                stream: new ReadableStream<LanguageModelV4StreamPart>({
                    start: (c) => {
                        controller = c;
                    },
                }),
            };
        },
    });

    return {
        model,
        calls,
        send: async (...parts: LanguageModelV4StreamPart[]) => {
            for (const part of parts) {
                controller!.enqueue(part);
            }

            await flush();
        },
        close: async () => {
            controller!.close();
            await flush();
        },
    };
}

async function run(definition: Partial<ModelAgentDefinition>) {
    const clock = new CountingClock(Date.UTC(2026, 0, 1));
    const services = createTestServices({ clock });
    const engine = createTestEngine({
        clock,
        services,
        agents: [defineModelAgent({
            name: 'worker',
            instructions: 'Work.',
            // out of the way: only modelTimeout may end a silent call
            budget: { timeoutMs: 24 * 60 * 60_000 },
            ...definition,
        } as ModelAgentDefinition)],
        // no claim expires while a test jumps ahead
        claimTtlMs: 7 * 24 * 60 * 60_000,
        onError: () => {},
    });

    engines.push(engine);
    await engine.start();

    const idle = clock.pending;
    const { runId } = await engine.dispatch({
        agent: 'worker',
        channel: 'http',
        trigger: 'http',
        payload: {},
    });

    await flush();

    return {
        clock,
        engine,
        runId,
        /** The timers beyond the engine's own poll. */
        timers: () => clock.pending - idle,
        current: () => services.runService.findOneOrFail(runId),
        steps: () => services.stepService.find(runId),
        advance: async (ms: number) => {
            clock.advance(ms);
            await flush();
        },
    };
}

describe('modelTimeout', () => {
    it('fails a run whose stream opens and never brings a first part', async () => {
        const provider = handModel();
        const {
            advance,
            current,
            timers,
        } = await run({ model: provider.model });

        // the headers are no answer
        await provider.send(START, METADATA);
        await advance(FIRST - 1);
        expect((await current()).status).toBe('running');

        await advance(1);
        expect(await current()).toMatchObject({
            status: 'failed',
            error: { code: 'model_stalled', message: 'The model sent no output for 300000ms (modelTimeout.firstChunkMs).' },
        });
        expect(provider.calls).toHaveLength(1);
        expect(provider.calls[0]!.abortSignal?.aborted).toBe(true);
        expect(timers()).toBe(0);
    });

    it('counts parts sent with the headers into the first limit, not on top of it', async () => {
        const provider = handModel();
        const { advance, current } = await run({ model: provider.model });

        await advance(FIRST - 1000);
        await provider.send(START, METADATA);
        await advance(1000);

        expect((await current()).error?.code).toBe('model_stalled');
    });

    it('fails a run whose provider never answers the request', async () => {
        const model = new MockLanguageModelV4({ doStream: () => new Promise(() => {}) });
        const {
            advance,
            current,
            timers,
        } = await run({ model });

        await advance(FIRST - 1);
        expect((await current()).status).toBe('running');

        await advance(1);
        expect((await current()).error?.code).toBe('model_stalled');
        expect(model.doStreamCalls).toHaveLength(1);
        expect(timers()).toBe(0);
    });

    it('fails a run whose stream goes silent, keeping the text so far in its step', async () => {
        const provider = handModel();
        const {
            advance,
            current,
            steps,
        } = await run({ model: provider.model });

        await provider.send(START, { type: 'text-start', id: 't' }, delta('Hel'));
        await advance(CHUNK - 1);
        await provider.send(delta('lo'));
        await advance(CHUNK - 1);
        expect((await current()).status).toBe('running');

        await advance(1);
        expect(await current()).toMatchObject({
            status: 'failed',
            error: { code: 'model_stalled', message: 'The model sent no output for 120000ms (modelTimeout.chunkMs).' },
        });
        expect(await steps()).toMatchObject([{ kind: 'llm', output: { text: 'Hello', finishReason: 'error' } }]);
    });

    it('gives an opened reasoning block the first limit: a provider may hide the thinking', async () => {
        const provider = handModel();
        const { advance, current } = await run({ model: provider.model });

        await provider.send(START, { type: 'reasoning-start', id: 'r' });
        await advance(FIRST - 1);
        expect((await current()).status).toBe('running');

        await provider.send({ type: 'reasoning-end', id: 'r' }, { type: 'text-start', id: 't' }, delta('ok'), { type: 'text-end', id: 't' }, FINISH);
        await provider.close();
        expect(await current()).toMatchObject({ status: 'completed', output: 'ok' });
    });

    it('takes the limits of the agent, each one off with false', async () => {
        const first = handModel();
        const custom = await run({ model: first.model, modelTimeout: { firstChunkMs: 1000, chunkMs: false } });

        await first.send(START, { type: 'text-start', id: 't' });
        await custom.advance(FIRST);
        expect((await custom.current()).status).toBe('running');

        const silent = await run({ model: handModel().model, modelTimeout: { firstChunkMs: 1000 } });

        await silent.advance(1000);
        expect((await silent.current()).error?.code).toBe('model_stalled');

        const off = await run({ model: handModel().model, modelTimeout: false });

        await off.advance(FIRST * 10);
        expect((await off.current()).status).toBe('running');
    });

    it('never counts the time a tool runs', async () => {
        let finish: (() => void) | undefined;
        const slow = defineTool({
            inputSchema: z.object({}),
            execute: () => new Promise<string>((resolve) => {
                finish = () => resolve('done');
            }),
        });
        const {
            advance,
            current,
            timers,
        } = await run({
            tools: { slow },
            model: mockModel([
                {
                    parts: [{
                        type: 'tool-call',
                        toolName: 'slow',
                        input: {},
                    }],
                },
                { parts: [{ type: 'text', text: 'after' }] },
            ]),
        });

        await vi.waitFor(() => expect(finish).toBeDefined());
        await flush();
        // the budget's and the claim's
        expect(timers()).toBe(2);
        await advance(FIRST * 4);
        expect((await current()).status).toBe('running');

        finish!();
        await vi.waitFor(async () => expect(await current()).toMatchObject({ status: 'completed', output: 'after' }));
        expect(timers()).toBe(0);
    });

    it('a cancel during the silence settles cancelled and leaves no timer', async () => {
        const provider = handModel();
        const {
            engine,
            runId,
            current,
            timers,
            steps,
        } = await run({ model: provider.model });

        await provider.send(START, { type: 'text-start', id: 't' }, delta('Hel'));
        await engine.cancel(runId);
        await flush();

        expect((await current()).status).toBe('cancelled');
        expect(await steps()).toEqual([]);
        expect(timers()).toBe(0);
    });

    it.each([
        ['the stream', () => handModel().model],
        ['the request', () => new MockLanguageModelV4({ doStream: () => new Promise(() => {}) })],
    ])('a drain during the silence of %s settles interrupted and leaves no timer', async (_name, model) => {
        const {
            engine,
            clock,
            current,
            steps,
        } = await run({ model: model() });
        const drained = engine.drain({ timeoutMs: 1000 });

        await flush();
        clock.advance(1000);
        await drained;

        expect((await current()).status).toBe('interrupted');
        expect(await steps()).toEqual([]);
        expect(clock.pending).toBe(0);
    });

    it('gives a call the AI SDK retries its own limit and never retries a stall', async () => {
        let calls = 0;
        const model = new MockLanguageModelV4({
            doStream: () => {
                calls++;

                if (calls > 1) {
                    return new Promise(() => {});
                }

                return Promise.reject(new APICallError({
                    message: 'overloaded',
                    url: 'http://model',
                    requestBodyValues: {},
                    statusCode: 529,
                    isRetryable: true,
                    responseHeaders: { 'retry-after-ms': '0' },
                }));
            },
        });
        const { advance, current } = await run({ model });

        await vi.waitFor(() => expect(calls).toBe(2));
        await advance(FIRST - 1);
        expect((await current()).status).toBe('running');

        await advance(1);
        // no RetryError around it, though an attempt failed before
        expect((await current()).error?.code).toBe('model_stalled');
        expect(calls).toBe(2);
    });

    it('records the steps under the id of the agent\'s model', async () => {
        const { steps } = await run({ model: mockModel([{ parts: [{ type: 'text', text: 'ok' }] }], { provider: 'anthropic.messages', modelId: 'claude-opus-5-6' }) });

        await vi.waitFor(async () => expect((await steps()).map((step) => step.name)).toEqual(['claude-opus-5-6']));
    });
});

describe('watchExecutionModel', () => {
    function watch(model: MockLanguageModelV4) {
        const clock = new CountingClock();
        const execution = { ctx: { clock, agent: defineModelAgent({ name: 'worker', instructions: 'Work.' }) } } as unknown as RunExecution;

        return {
            clock,
            execution,
            watched: watchExecutionModel(execution, model) as MockLanguageModelV4,
        };
    }

    it('keeps the provider and the id of the model', () => {
        const { watched } = watch(mockModel([], { provider: 'bedrock.anthropic.messages', modelId: 'arn:x' }));

        expect(watched).toMatchObject({ provider: 'bedrock.anthropic.messages', modelId: 'arn:x' });
    });

    it('runs no timer while nobody reads', async () => {
        const provider = handModel();
        const { clock, watched } = watch(provider.model);
        const { stream } = await watched.doStream({ prompt: [] });
        const reader = stream.getReader();

        await provider.send(START, delta('a'), delta('b'));
        await reader.read();
        await reader.read();
        await flush();
        expect(clock.pending).toBe(0);

        clock.advance(FIRST * 10);
        expect((await reader.read()).value).toEqual(delta('b'));

        const read = reader.read();

        await flush();
        expect(clock.pending).toBe(1);
        clock.advance(CHUNK);
        expect((await read).value).toMatchObject({ type: 'error', error: { code: 'model_stalled' } });
        expect((await reader.read()).done).toBe(true);
        expect(clock.pending).toBe(0);
    });

    it('cancels a stream the provider opens after the limit passed', async () => {
        const cancelled = vi.fn();
        const answer = Promise.withResolvers<LanguageModelV4StreamResult>();
        const { clock, watched } = watch(new MockLanguageModelV4({ doStream: () => answer.promise }));
        const call = watched.doStream({ prompt: [] });

        await flush();
        clock.advance(FIRST);
        await call;
        answer.resolve({ stream: new ReadableStream({ cancel: cancelled }) });
        await flush();

        expect(cancelled).toHaveBeenCalledOnce();
    });

    it('ends a finished answer whose provider keeps the stream open, without an error', async () => {
        const provider = handModel();
        const {
            clock,
            execution,
            watched,
        } = watch(provider.model);
        const reader = (await watched.doStream({ prompt: [] })).stream.getReader();

        await provider.send(FINISH);
        await reader.read();

        const read = reader.read();

        await flush();
        clock.advance(CHUNK);
        expect((await read).done).toBe(true);
        expect(execution.modelError).toBeUndefined();
        expect(clock.pending).toBe(0);
    });

    it('completes a run whose provider keeps the stream open after its answer', async () => {
        const provider = handModel();
        const { advance, current } = await run({ model: provider.model });

        await provider.send(START, { type: 'text-start', id: 't' }, delta('done'), { type: 'text-end', id: 't' }, FINISH);
        expect((await current()).status).toBe('running');

        await advance(CHUNK);
        expect(await current()).toMatchObject({ status: 'completed', output: 'done' });
    });

    it('stops the timer and the provider when the reader cancels', async () => {
        const cancelled = vi.fn();
        const { clock, watched } = watch(new MockLanguageModelV4({ doStream: async () => ({ stream: new ReadableStream({ cancel: cancelled }) }) }));
        const { stream } = await watched.doStream({ prompt: [] });
        const reader = stream.getReader();
        const read = reader.read();

        await reader.cancel('enough');
        expect((await read).done).toBe(true);
        await flush();

        expect(cancelled).toHaveBeenCalledWith('enough');
        expect(clock.pending).toBe(0);
    });

    it('keeps the error of the last call only, as the provider gave it', async () => {
        const refused = new Error('refused');
        const answers = [
            () => Promise.reject(refused),
            async () => ({ stream: simulateReadableStream<LanguageModelV4StreamPart>({ chunks: [START, { type: 'error', error: { message: 'mid' } }] }) }),
            async () => ({ stream: simulateReadableStream<LanguageModelV4StreamPart>({ chunks: [START, FINISH] }) }),
        ];
        const { execution, watched } = watch(new MockLanguageModelV4({ doStream: () => answers.shift()!() }));

        await expect(watched.doStream({ prompt: [] })).rejects.toBe(refused);
        expect(execution.modelError).toEqual({ error: refused });

        await Array.fromAsync((await watched.doStream({ prompt: [] })).stream);
        expect(execution.modelError).toEqual({ error: { message: 'mid' } });

        await Array.fromAsync((await watched.doStream({ prompt: [] })).stream);
        expect(execution.modelError).toBeUndefined();
    });
});
