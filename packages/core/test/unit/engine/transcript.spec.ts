/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { validateModelMessages } from 'ai';
import type { LanguageModel, ModelMessage, ToolSet } from 'ai';
import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { z } from 'zod';
import {
    agent,
    agentChannel,
    approve,
    artifactFilePart,
    defineModelAgent,
    defineTool,
    dispatchTo,
    waitForDispatch,
} from '@chamvi/core';
import type { IEngine } from '@chamvi/core';
import { approvalWait } from '../../utils/approvals.ts';
import { createTestEngine, createTestServices } from '../../utils/engine.ts';
import type { TestServiceSet } from '../../utils/engine.ts';
import { mockModel } from '../../utils/mock-model.ts';
import type { MockPart, MockResponse } from '../../utils/mock-model.ts';

const SECRET = 'raw-transcript-content';

const engines: IEngine[] = [];

afterEach(async () => {
    await Promise.all(engines.splice(0).map((engine) => engine.stop()));
});

const call = (toolName: string, toolCallId: string, input: unknown = {}): MockPart => ({
    type: 'tool-call',
    toolName,
    toolCallId,
    input,
});
const turn = (...parts: MockPart[]): MockResponse => ({ parts });
const done: MockResponse = { parts: [{ type: 'text', text: 'done' }] };

const envelope = {
    agent: 'worker',
    channel: 'http',
    trigger: 'http',
    payload: {},
};

const user: ModelMessage = { role: 'user', content: 'go' };

function storedCall(toolCallId: string, toolName = 'lookup'): ModelMessage {
    return {
        role: 'assistant',
        content: [{
            type: 'tool-call',
            toolCallId,
            toolName,
            input: { value: SECRET },
        }],
    };
}

function storedResult(toolCallId: string, toolName = 'lookup'): ModelMessage {
    return {
        role: 'tool',
        content: [{
            type: 'tool-result',
            toolCallId,
            toolName,
            output: { type: 'text', value: SECRET },
        }],
    };
}

function open(store: TestServiceSet, model: LanguageModel, tools: ToolSet): IEngine {
    const engine = createTestEngine({
        services: store,
        agents: [defineModelAgent({
            name: 'worker',
            instructions: 'Work.',
            model,
            tools,
            toolPolicy: (name) => name !== 'refused',
        })],
    });

    engines.push(engine);

    return engine;
}

describe('stored transcripts', () => {
    it.each<[string, ModelMessage[], string]>([
        ['a result without a call', [user, storedResult(SECRET), storedCall('c1')], 'orphaned-tool-result at message 1, part 0'],
        ['a result naming another tool', [user, storedCall('c1'), storedResult('c1', SECRET), storedCall('c2')], 'tool-name-mismatch at message 2, part 0'],
        ['a second result of a call', [user, storedCall('c1'), storedResult('c1'), storedResult('c1'), storedCall('c2')], 'duplicate-tool-result at message 3, part 0'],
        ['a second open call of an id', [user, storedCall(SECRET), storedCall(SECRET)], 'duplicate-tool-call at message 2, part 0'],
        ['an open call before a later call', [user, storedCall(SECRET), storedCall('c2')], 'missing-tool-result at message 1'],
        ['an open call before a later message', [user, storedCall(SECRET), user, storedCall('c2')], 'missing-tool-result at message 2'],
    ])('%s fails the run before any tool or model call, without its content', async (_name, messages, problem) => {
        const store = createTestServices();
        const execute = vi.fn(async () => 'must not run');
        const model = mockModel([done]);
        const engine = open(store, model, { lookup: defineTool({ inputSchema: z.object({}), execute }) });
        const { runId } = await engine.dispatch(envelope);

        await store.checkpointService.save({
            runId,
            stepIndex: 0,
            messages,
            finishReason: 'tool-calls',
            createdAt: new Date(),
        });
        await engine.start();
        await engine.idle();

        const run = await store.runService.findOne(runId);

        expect(run).toMatchObject({
            status: 'failed',
            error: { code: 'validation_error', message: `The run's transcript is malformed: ${problem}.` },
        });
        expect(JSON.stringify(run?.error)).not.toContain(SECRET);
        expect(execute).not.toHaveBeenCalled();
        expect(model.doStreamCalls).toHaveLength(0);
    });

    it('every transcript the engine stores resumes: refused and unknown tools, files, reused ids, parallel approvals', async () => {
        const store = createTestServices();
        const gated = defineTool({
            inputSchema: z.object({}),
            execute: async (_input, { context, toolCallId }) => {
                const { approved } = await approve(context, { title: toolCallId });

                return approved ? 'yes' : 'no';
            },
        });
        const tools: ToolSet = {
            gated,
            refused: defineTool({ inputSchema: z.object({}), execute: async () => 'never' }),
            failing: defineTool({
                inputSchema: z.object({}),
                execute: async (): Promise<string> => {
                    throw new Error('tool failure');
                },
            }),
            file: defineTool({
                inputSchema: z.object({}),
                execute: async (_input, { context }) => context.artifacts.put({ mediaType: 'image/png', data: new Uint8Array([1]) }),
                toModelOutput: ({ output }) => ({ type: 'content', value: [artifactFilePart(output)] }),
            }),
        };
        const first = open(store, mockModel([
            turn(call('refused', 'a'), call('missing', 'b'), call('failing', 'c'), call('file', 'd')),
            // the ids of the first step again, two of the calls suspended
            turn(call('gated', 'a'), call('file', 'b'), call('gated', 'c')),
        ]), tools);

        await first.start();

        const { runId } = await first.dispatch({ ...envelope, attachments: [{ mediaType: 'text/plain', data: new Uint8Array([65]) }] });

        await first.idle();

        const model = mockModel([done]);

        // each answer is replayed by an engine that has only the stored transcript
        for (const approved of [true, false]) {
            const run = await store.runService.findOne(runId);

            expect(run?.status, JSON.stringify(run?.error)).toBe('waiting');
            expect(validateModelMessages({ messages: (await store.checkpointService.findOne(runId))!.messages }).issues).toEqual([]);
            await engines.pop()!.stop();

            const next = open(store, model, tools);

            await next.start();
            await next.approve(runId, { approvalId: approvalWait(run)!.approvalId, approved });
            await next.idle();
        }

        const run = await store.runService.findOne(runId);

        expect(run, JSON.stringify(run?.error)).toMatchObject({ status: 'completed', output: 'done' });
        expect(model.doStreamCalls).toHaveLength(1);
    });

    it('a transcript paused on a dispatch wait resumes', async () => {
        const store = createTestServices();
        const child = defineModelAgent({
            name: 'child',
            instructions: 'Answer.',
            model: mockModel([done]),
            channels: [agent.on({ role: 'sub', from: ['parent'] })],
        });
        const parent = defineModelAgent({
            name: 'parent',
            instructions: 'Ask.',
            model: mockModel([turn(call('ask', 'a'), call('note', 'b')), done]),
            tools: {
                ask: defineTool({
                    inputSchema: z.object({}),
                    execute: async (_input, { context }) => waitForDispatch(context, await dispatchTo(context, {
                        agent: 'child', 
                        role: 'sub', 
                        payload: 'q', 
                    })),
                }),
                note: defineTool({ inputSchema: z.object({}), execute: async () => 'noted' }),
            },
        });
        const engine = createTestEngine({
            services: store,
            agents: [parent, child],
            channels: [agentChannel()],
        });

        engines.push(engine);
        await engine.start();

        const { runId } = await engine.dispatch({ ...envelope, agent: 'parent' });

        await vi.waitFor(async () => {
            await engine.idle();

            const run = await store.runService.findOne(runId);

            expect(run, JSON.stringify(run?.error)).toMatchObject({ status: 'completed', output: 'done' });
        });

        const messages = (await store.checkpointService.findOne(runId))?.messages;

        expect(messages?.map((message) => message.role)).toEqual(['user', 'assistant', 'tool', 'assistant']);
        // the suspended call is answered after the one that finished
        expect(messages?.[2]?.content).toMatchObject([{ toolCallId: 'b' }, { toolCallId: 'a', output: { value: { output: 'done' } } }]);
    });
});
