/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ModelMessage, ToolSet } from 'ai';
import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';
import { z } from 'zod';
import { artifactFilePart, defineTool } from '@chamvi/core';
import type { IEngine, ModelAgentDefinition } from '@chamvi/core';
import {
    ANTHROPIC_CACHE_OPTIONS,
    BEDROCK_CACHE_OPTIONS,
    ExecutionPromptCache,
    resolveCacheBreakpoint,
} from '../../../src/engine/execute/prompt-cache/index.ts';
import {
    TRIM_CONTEXT,
    callTurn,
    compactionEngine,
    compactionEnvelope,
    compactionSteps,
    textTurn,
} from '../../utils/compaction.ts';
import { mockModel } from '../../utils/mock-model.ts';
import type { MockResponse } from '../../utils/mock-model.ts';

const ANTHROPIC = { provider: 'anthropic.messages', modelId: 'claude-opus-5-6' };

const HOUR = { anthropic: { cacheControl: { type: 'ephemeral', ttl: '1h' } } };

const engines: IEngine[] = [];

afterEach(async () => {
    await Promise.all(engines.splice(0).map((engine) => engine.stop()));
});

async function runCached(
    responses: MockResponse[],
    definition: Partial<ModelAgentDefinition> = {},
    settings: { provider?: string; modelId?: string } = ANTHROPIC,
) {
    const model = mockModel(responses, settings);
    const { engine, services } = compactionEngine({ model, ...definition });

    engines.push(engine);
    await engine.start();

    const { runId } = await engine.dispatch(compactionEnvelope);

    await engine.idle();

    return {
        calls: model.doStreamCalls,
        run: await services.runService.findOneOrFail(runId),
        steps: await services.stepService.find(runId),
        checkpoint: await services.checkpointService.findOneOrFail(runId),
    };
}

type Call = Awaited<ReturnType<typeof runCached>>['calls'][number];

/** The names of the call's tools that carry provider options. */
function markedTools(call: Call): string[] {
    return (call.tools ?? []).filter((tool) => 'providerOptions' in tool && tool.providerOptions).map((tool) => tool.name);
}

function markedMessages(call: Call): number[] {
    return call.prompt.flatMap((message, index) => (message.role !== 'system' && message.providerOptions ? [index] : []));
}

describe('resolveCacheBreakpoint', () => {
    it.each([
        ['anthropic.messages', 'claude-opus-5-6', undefined, ANTHROPIC_CACHE_OPTIONS],
        ['amazon-bedrock', 'anthropic.claude-opus-5-6-v1:0', undefined, BEDROCK_CACHE_OPTIONS],
        ['amazon-bedrock', 'us.anthropic.claude-opus-5-6-v1:0', undefined, BEDROCK_CACHE_OPTIONS],
        ['amazon-bedrock', 'amazon.nova-pro-v1:0', undefined, undefined],
        ['amazon-bedrock', 'arn:aws:bedrock:eu-central-1:1:application-inference-profile/x', true, BEDROCK_CACHE_OPTIONS],
        // Anthropic's own message format over Bedrock's InvokeModel
        ['bedrock.anthropic.messages', 'anthropic.claude-opus-5-6-v1:0', undefined, ANTHROPIC_CACHE_OPTIONS],
        ['openai.responses', 'gpt-x', undefined, undefined],
        ['gateway', 'anthropic/claude-opus-5-6', undefined, undefined],
        ['gateway', 'anthropic/claude-opus-5-6', true, ANTHROPIC_CACHE_OPTIONS],
        ['anthropic.messages', 'claude-opus-5-6', false, undefined],
    ])('resolves the breakpoint for %s %s with promptCache %j', (provider, modelId, setting, expected) => {
        expect(resolveCacheBreakpoint(mockModel([], { provider, modelId }), setting)).toEqual(expected);
    });

    it('gives a string model none', () => {
        expect(resolveCacheBreakpoint('anthropic/claude-opus-5-6', undefined)).toBeUndefined();
    });
});

describe('prompt cache breakpoints of a run', () => {
    it('marks the last tool, the last system message and the last message of a call', async () => {
        const { calls: [call] } = await runCached([textTurn('done')]);

        expect(call!.tools?.map((tool) => tool.name)).toEqual(['big', 'small']);
        expect(call!.tools?.at(-1)).toMatchObject({ providerOptions: ANTHROPIC_CACHE_OPTIONS });
        expect(markedTools(call!)).toEqual(['small']);
        expect(call!.prompt.filter((m) => m.role === 'system').at(-1)?.providerOptions).toEqual(ANTHROPIC_CACHE_OPTIONS);
        expect(call!.prompt.at(-1)?.providerOptions).toEqual(ANTHROPIC_CACHE_OPTIONS);
    });

    it('only the last message of each call carries a breakpoint', async () => {
        const { calls } = await runCached([callTurn('small', 1), callTurn('small', 1), textTurn('done')]);

        expect(calls).toHaveLength(3);

        for (const call of calls) {
            expect(markedMessages(call)).toEqual([call.prompt.length - 1]);
            expect(call.prompt.at(-1)?.providerOptions).toEqual(ANTHROPIC_CACHE_OPTIONS);
        }
    });

    it('keeps one breakpoint when a tool result with a file is hydrated', async () => {
        const file = defineTool({
            inputSchema: z.object({}),
            execute: async (_input, { context }) => context.artifacts.put({ mediaType: 'text/plain', data: Buffer.from('bytes') }),
            toModelOutput: ({ output }) => ({ type: 'content', value: [artifactFilePart(output)] }),
        });
        const {
            run,
            calls,
            steps,
        } = await runCached(
            [callTurn('file', 1), callTurn('file', 1), textTurn('done')],
            { tools: { file } },
        );

        expect(run.status).toBe('completed');
        expect(steps.filter((step) => step.kind === 'tool' && step.error)).toEqual([]);
        expect(calls.map((call) => markedMessages(call))).toEqual([[1], [3], [5]]);
    });

    it('stores no breakpoint in the checkpoint or a step', async () => {
        const { checkpoint, steps } = await runCached([callTurn('small', 1), callTurn('small', 1), textTurn('done')]);

        expect(JSON.stringify(checkpoint.messages)).not.toContain('cacheControl');
        expect(JSON.stringify(steps)).not.toContain('cacheControl');
    });

    it('marks the compacted history and stores none of it', async () => {
        const {
            calls,
            checkpoint,
            steps,
        } = await runCached(
            [callTurn('big', 100), callTurn('small', 9000), callTurn('small', 100), textTurn('done')],
            { context: TRIM_CONTEXT },
        );

        expect(compactionSteps(steps)).toHaveLength(1);
        expect(calls.map((call) => markedMessages(call))).toEqual(calls.map((call) => [call.prompt.length - 1]));
        expect(JSON.stringify(checkpoint.messages)).not.toContain('cacheControl');
    });

    it('leaves an instruction block with its own cacheControl alone and stays within 4', async () => {
        const { calls: [call] } = await runCached([textTurn('done')], {
            instructions: ['a', 'b', 'c'].map((content) => ({
                role: 'system' as const,
                content,
                providerOptions: HOUR,
            })),
        });

        expect(call!.prompt.filter((m) => m.role === 'system').map((m) => m.providerOptions)).toEqual([HOUR, HOUR, HOUR]);
        expect(call!.prompt.at(-1)?.providerOptions).toEqual(ANTHROPIC_CACHE_OPTIONS);
        expect(markedTools(call!)).toEqual([]);
    });

    it('marks a model of an unnamed provider when promptCache is true', async () => {
        const { calls, checkpoint } = await runCached(
            [callTurn('small', 1), textTurn('done')],
            { promptCache: true },
            { provider: 'gateway', modelId: 'x' },
        );

        expect(calls).toHaveLength(2);

        for (const call of calls) {
            expect(markedTools(call)).toEqual(['small']);
            expect(call.prompt[0]?.providerOptions).toEqual(ANTHROPIC_CACHE_OPTIONS);
            expect(markedMessages(call)).toEqual([call.prompt.length - 1]);
            expect(call.prompt.at(-1)?.providerOptions).toEqual(ANTHROPIC_CACHE_OPTIONS);
        }

        expect(JSON.stringify(checkpoint.messages)).not.toContain('cacheControl');
    });

    it('marks the system message and the last message with cache points on Bedrock', async () => {
        const { calls, checkpoint } = await runCached(
            [callTurn('small', 1), textTurn('done')],
            {},
            { provider: 'amazon-bedrock', modelId: 'eu.anthropic.claude-opus-5-6-v1:0' },
        );

        expect(calls).toHaveLength(2);

        for (const call of calls) {
            // its provider reads no cache point on a tool
            expect(markedTools(call)).toEqual([]);
            expect(call.prompt[0]?.providerOptions).toEqual(BEDROCK_CACHE_OPTIONS);
            expect(markedMessages(call)).toEqual([call.prompt.length - 1]);
            expect(call.prompt.at(-1)?.providerOptions).toEqual(BEDROCK_CACHE_OPTIONS);
        }

        expect(JSON.stringify(checkpoint.messages)).not.toContain('cachePoint');
    });

    it.each([
        ['another provider', {}, { provider: 'openai.responses' }],
        ['promptCache false', { promptCache: false }, ANTHROPIC],
    ])('adds nothing for %s', async (_name, definition, settings) => {
        const { calls } = await runCached([callTurn('small', 1), textTurn('done')], definition, settings);

        expect(calls).toHaveLength(2);

        for (const call of calls) {
            expect(markedTools(call)).toEqual([]);
            expect(call.prompt.filter((message) => message.providerOptions)).toEqual([]);
        }
    });

    it('respects activeTools when choosing the last tool', async () => {
        const { calls: [call] } = await runCached([textTurn('done')], { toolPolicy: (name) => name !== 'small' });

        expect(call!.tools?.map((tool) => tool.name)).toEqual(['big']);
        expect(markedTools(call!)).toEqual(['big']);
    });
});

describe('ExecutionPromptCache', () => {
    const plain = defineTool({ inputSchema: z.object({}), execute: async () => 'ok' });
    const user: ModelMessage = { role: 'user', content: 'go' };

    function cacheOf(options: Partial<ConstructorParameters<typeof ExecutionPromptCache>[0]> = {}) {
        return new ExecutionPromptCache({
            breakpoint: ANTHROPIC_CACHE_OPTIONS,
            configured: { instructions: [{ role: 'system', content: 'Work.' }], messages: [] },
            tools: { plain },
            activeTools: undefined,
            ...options,
        });
    }

    it('changes none of the objects it is given and keeps their other provider options', () => {
        const tools: ToolSet = { plain: { ...plain, providerOptions: { anthropic: { eagerInputStreaming: true } } } };
        const system = { role: 'system' as const, content: 'Work.' };
        const before = { ...tools.plain };
        const cache = cacheOf({ tools, configured: { instructions: [system], messages: [] } });
        const marked = cache.messages([user]);

        expect(cache.tools().plain?.providerOptions).toEqual({ anthropic: { eagerInputStreaming: true, cacheControl: { type: 'ephemeral' } } });
        expect(cache.instructions()[0]).toEqual({ ...system, providerOptions: ANTHROPIC_CACHE_OPTIONS });
        expect(marked[0]).toEqual({ ...user, providerOptions: ANTHROPIC_CACHE_OPTIONS });
        expect(tools.plain).toEqual(before);
        expect(system).not.toHaveProperty('providerOptions');
        expect(user).not.toHaveProperty('providerOptions');
        // the next call gives the message back as it was
        expect(cache.messages([...marked, { role: 'assistant', content: 'a' }])[0]).toBe(user);
    });

    it('counts a breakpoint the author set on a tool', () => {
        const cache = cacheOf({
            tools: {
                first: { ...plain, providerOptions: ANTHROPIC_CACHE_OPTIONS },
                second: { ...plain, providerOptions: ANTHROPIC_CACHE_OPTIONS },
                plain,
            },
        });

        expect(cache.tools().plain?.providerOptions).toBeUndefined();
        expect(cache.instructions()[0]?.providerOptions).toEqual(ANTHROPIC_CACHE_OPTIONS);
        expect(cache.messages([user])[0]?.providerOptions).toEqual(ANTHROPIC_CACHE_OPTIONS);
    });

    it('counts no breakpoint of a tool on Bedrock, where it has no effect', () => {
        const marked = { ...plain, providerOptions: BEDROCK_CACHE_OPTIONS };
        const cache = cacheOf({
            breakpoint: BEDROCK_CACHE_OPTIONS,
            tools: {
                a: marked,
                b: marked,
                c: marked,
                d: marked,
            },
        });

        expect(cache.instructions()[0]?.providerOptions).toEqual(BEDROCK_CACHE_OPTIONS);
        expect(cache.messages([user])[0]?.providerOptions).toEqual(BEDROCK_CACHE_OPTIONS);
    });

    it('adds none to a message whose part or tool output has its own', () => {
        const part: ModelMessage = {
            role: 'user',
            content: [{
                type: 'text',
                text: 'go',
                providerOptions: HOUR,
            }],
        };
        const output: ModelMessage = {
            role: 'tool',
            content: [{
                type: 'tool-result',
                toolCallId: 'a',
                toolName: 'plain',
                output: {
                    type: 'content',
                    value: [{
                        type: 'text',
                        text: 'x',
                        providerOptions: HOUR,
                    }],
                },
            }],
        };

        expect(cacheOf().messages([part])).toEqual([part]);
        expect(cacheOf().messages([output])).toEqual([output]);
    });

    it('adds none to the messages once four are used', () => {
        const own = (content: string): ModelMessage => ({
            role: 'user',
            content,
            providerOptions: ANTHROPIC_CACHE_OPTIONS,
        });
        const messages = [own('a'), own('b'), own('c'), own('d'), user];
        const cache = cacheOf({ configured: { instructions: [], messages: messages.slice(0, 4) as never } });

        expect(cache.messages(messages)).toEqual(messages);
        expect(cache.tools().plain?.providerOptions).toBeUndefined();
    });

    it('puts no 5 minute breakpoint before a 1 hour one of the author', () => {
        const instructions = [{
            role: 'system' as const,
            content: 'a',
            providerOptions: HOUR,
        }, { role: 'system' as const, content: 'b' }];
        const first = cacheOf({ configured: { instructions, messages: [] } });
        const second = cacheOf({
            configured: {
                instructions: [{ role: 'system', content: 'a' }],
                messages: [{
                    role: 'user',
                    content: 'example',
                    providerOptions: HOUR,
                }],
            },
        });

        expect(first.tools().plain?.providerOptions).toBeUndefined();
        expect(first.instructions()[1]?.providerOptions).toEqual(ANTHROPIC_CACHE_OPTIONS);
        expect(second.tools().plain?.providerOptions).toBeUndefined();
        expect(second.instructions()[0]?.providerOptions).toBeUndefined();
    });

    it('passes over a deferred tool, which is not part of the prefix', () => {
        const cache = cacheOf({ tools: { plain, late: { ...plain, providerOptions: { anthropic: { deferLoading: true } } } } });

        expect(cache.tools().plain?.providerOptions).toEqual(ANTHROPIC_CACHE_OPTIONS);
        expect(cache.tools().late?.providerOptions).toEqual({ anthropic: { deferLoading: true } });
    });
});
