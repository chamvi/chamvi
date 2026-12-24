/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ModelMessage } from 'ai';
import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';
import { z } from 'zod';
import { defineTool } from '@chamvi/core';
import type { AgentContextOptions, IEngine } from '@chamvi/core';
import { withoutReasoning } from '../../../src/engine/execute/compaction/index.ts';
import { pairToolCalls } from '../../../src/engine/execute/helpers/index.ts';
import { assertStoredTranscript } from '../../../src/message/helpers.ts';
import { isAnthropicModel } from '../../../src/model/provider.ts';
import {
    SUMMARY_CONTEXT,
    TRIM_CONTEXT,
    callTurn,
    compactionEngine,
    compactionEnvelope,
    compactionSteps,
    compactionTools,
    longCallTurn,
    textTurn,
} from '../../utils/compaction.ts';
import { mockModel } from '../../utils/mock-model.ts';
import type { MockPart, MockResponse } from '../../utils/mock-model.ts';

const engines: IEngine[] = [];

afterEach(async () => {
    await Promise.all(engines.splice(0).map((engine) => engine.stop()));
});

const ANTHROPIC = { provider: 'anthropic.messages', modelId: 'claude-opus-5-6' };
const OPENAI = { provider: 'openai.responses', modelId: 'gpt-x' };
/** A Bedrock application inference profile: neither name says whose model it is. */
const PROFILE = { provider: 'amazon-bedrock', modelId: 'arn:aws:bedrock:eu-central-1:1:application-inference-profile/x' };

type ReasoningMetadata = NonNullable<Extract<MockPart, { type: 'reasoning' }>['metadata']>;

const SIGNED: ReasoningMetadata = { anthropic: { signature: 'signed' } };
const FOREIGN: ReasoningMetadata = { openai: { itemId: 'rs_1' } };

/** The turn with a thinking block before its other parts. */
function thinking(text: string, response: MockResponse, metadata: ReasoningMetadata): MockResponse {
    return {
        ...response,
        parts: [{
            type: 'reasoning',
            text,
            metadata,
        }, ...response.parts],
    };
}

function reasoningOf(messages: readonly { role: string; content: unknown }[]): string[] {
    return messages.flatMap(({ content }) => (Array.isArray(content) ? content : []))
        .filter((part) => part.type === 'reasoning')
        .map((part) => part.text);
}

async function runThinking(settings: { provider: string; modelId: string }, context: AgentContextOptions | false, responses: MockResponse[]) {
    const model = mockModel(responses, settings);
    const { engine, services } = compactionEngine({
        model,
        tools: {
            ...compactionTools,
            keep: defineTool({
                inputSchema: z.object({}),
                retain: true,
                execute: async () => 'kept',
            }),
        },
        context: context && { ...context, summaryModel: mockModel([textTurn('S')]) },
    });

    engines.push(engine);
    await engine.start();

    const { runId } = await engine.dispatch(compactionEnvelope);

    await engine.idle();

    return {
        last: model.doStreamCalls.at(-1)!.prompt,
        run: await services.runService.findOneOrFail(runId),
        steps: await services.stepService.find(runId),
        checkpoint: await services.checkpointService.findOneOrFail(runId),
    };
}

const stages = ['trim', 'summary'] as const;

function scriptOf(stage: typeof stages[number], metadata: ReasoningMetadata): [context: AgentContextOptions, responses: MockResponse[]] {
    const isTrim = stage === 'trim';

    return [isTrim ? TRIM_CONTEXT : SUMMARY_CONTEXT, [
        thinking('t1', callTurn('keep', 100), metadata),
        thinking('t2', isTrim ? callTurn('big', 100) : longCallTurn('big', 100), metadata),
        thinking('t3', callTurn('small', isTrim ? 9000 : 95_000), metadata),
        thinking('t4', textTurn('done'), metadata),
    ]];
}

describe('reasoning after a compaction', () => {
    it.each(stages)('leaves out every earlier thinking block of an Anthropic model (%s)', async (stage) => {
        const {
            last,
            run,
            steps,
            checkpoint,
        } = await runThinking(ANTHROPIC, ...scriptOf(stage, SIGNED));

        expect(run.status).toBe('completed');
        expect(compactionSteps(steps)).toMatchObject([{ name: stage }]);
        expect(reasoningOf(last)).toEqual([]);
        // the answer after the compaction was made on the compacted history, so its thinking stays valid
        expect(reasoningOf(checkpoint.messages)).toEqual(['t4']);
        expect(() => assertStoredTranscript(checkpoint.messages)).not.toThrow();

        const pairs = pairToolCalls(checkpoint.messages);

        expect(pairs.map(({ call }) => call.toolName)).toEqual(stage === 'trim' ? ['keep', 'big', 'small'] : ['keep', 'small']);
        expect(pairs.every(({ resultIndex }) => resultIndex !== undefined)).toBe(true);
    });

    it.each(stages)('keeps the reasoning of another provider (%s)', async (stage) => {
        const {
            last,
            steps,
            checkpoint,
        } = await runThinking(OPENAI, ...scriptOf(stage, FOREIGN));
        const kept = stage === 'trim' ? ['t1', 't2', 't3'] : ['t1', 't3'];

        expect(compactionSteps(steps)).toMatchObject([{ name: stage }]);
        expect(reasoningOf(last)).toEqual(kept);
        expect(reasoningOf(checkpoint.messages)).toEqual([...kept, 't4']);
    });

    it.each<[string, ReasoningMetadata]>([
        ['anthropic.signature', SIGNED],
        ['anthropic.redactedData', { anthropic: { redactedData: 'x' } }],
        ['bedrock.signature', { bedrock: { signature: 'signed' } }],
        ['amazonBedrock.redactedContent', { amazonBedrock: { redactedContent: 'x' } }],
    ])('leaves out thinking blocks marked with %s, whatever the model is named', async (_name, metadata) => {
        for (const stage of stages) {
            const {
                last,
                steps,
                checkpoint,
            } = await runThinking(PROFILE, ...scriptOf(stage, metadata));

            expect(compactionSteps(steps)).toMatchObject([{ name: stage }]);
            expect(reasoningOf(last)).toEqual([]);
            expect(reasoningOf(checkpoint.messages)).toEqual(['t4']);
        }
    });

    it.each(stages)('keeps reasoning without such a mark for a model whose name says nothing (%s)', async (stage) => {
        const { last, steps } = await runThinking(PROFILE, ...scriptOf(stage, { bedrock: {} }));

        expect(compactionSteps(steps)).toMatchObject([{ name: stage }]);
        expect(reasoningOf(last)).toEqual(stage === 'trim' ? ['t1', 't2', 't3'] : ['t1', 't3']);
    });

    it.each<[string, AgentContextOptions | false]>([
        ['context false', false],
        // due, but everything is part of the tail
        ['a pass that changes nothing', { ...TRIM_CONTEXT, keepRecent: 50 }],
    ])('strips nothing with %s', async (_name, context) => {
        const { last, steps } = await runThinking(ANTHROPIC, context, scriptOf('trim', SIGNED)[1]);

        expect(compactionSteps(steps)).toEqual([]);
        expect(reasoningOf(last)).toEqual(['t1', 't2', 't3']);
    });
});

describe('withoutReasoning', () => {
    it('keeps every other part and message, and drops a message that held only reasoning', () => {
        const user: ModelMessage = { role: 'user', content: 'go' };
        const plain: ModelMessage = { role: 'assistant', content: 'text' };
        const reasoning = { type: 'reasoning' as const, text: 'hm' };
        const text = { type: 'text' as const, text: 'so' };
        const out = withoutReasoning([
            user,
            plain,
            { role: 'assistant', content: [reasoning, text, reasoning] },
            { role: 'assistant', content: [reasoning] },
        ]);

        expect(out).toEqual([user, plain, { role: 'assistant', content: [text] }]);
        expect(out[0]).toBe(user);
        expect(out[1]).toBe(plain);
    });
});

describe('isAnthropicModel', () => {
    it.each([
        ['anthropic.messages', 'claude-opus-5-6', true],
        ['anthropic.messages', 'my-alias', true],
        ['amazon-bedrock', 'us.anthropic.claude-opus-5-6-v1:0', true],
        ['bedrock.anthropic.messages', 'x', true],
        ['vertex.anthropic.messages', 'claude-opus-5-6', true],
        ['gateway', 'anthropic/claude-opus-5-6', true],
        ['amazon-bedrock', 'amazon.nova-pro-v1:0', false],
        ['openai.responses', 'gpt-x', false],
    ])('%s %s: %j', (provider, modelId, expected) => {
        expect(isAnthropicModel(mockModel([], { provider, modelId }))).toBe(expected);
    });
});
