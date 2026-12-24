/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ModelMessage, ToolSet } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { z } from 'zod';
import { defineModelAgent, defineTool } from '@chamvi/core';
import type { IEngine, ModelAgentDefinition } from '@chamvi/core';
import type { CompactionStepOutput, Step } from '@chamvi/core-kit';
import { createTestEngine, createTestServices } from './engine.ts';
import type { TestEngineOptions, TestServiceSet } from './engine.ts';
import { mockModel } from './mock-model.ts';
import type { MockResponse } from './mock-model.ts';

/** What the `big` tool answers: 2000 estimated tokens, trimmed to about 760. */
export const BIG = 'x'.repeat(8000);

/** A piece of BIG no trimmed result holds. */
export const UNTRIMMED = 'x'.repeat(4001);

/** Starts a compaction at 9000 tokens: a trimmed `big` result gets below it from a usage of 9000. */
export const TRIM_CONTEXT = { contextWindow: 10_000, keepRecent: 2 };

/** Starts a compaction at 75000 tokens: a usage of 95000 stays above it after the trim. */
export const SUMMARY_CONTEXT = {
    contextWindow: 100_000,
    keepRecent: 2,
    thresholdPercent: 0.75,
};

/** 10000 estimated tokens of model text: alone enough for stage 2 to have something to save. */
export const LONG = 'n'.repeat(40_000);

export const compactionEnvelope = {
    agent: 'worker',
    channel: 'http',
    trigger: 'http',
    payload: { task: 'go' },
};

export const compactionTools = {
    big: defineTool({ inputSchema: z.object({}), execute: async () => BIG }),
    small: defineTool({ inputSchema: z.object({}), execute: async () => 'ok' }),
} satisfies ToolSet;

/** A model turn that calls `toolName`, reporting `inputTokens`. */
export function callTurn(toolName: string, inputTokens: number): MockResponse {
    return {
        parts: [{
            type: 'tool-call',
            toolName,
            input: {},
        }],
        usage: { inputTokens, outputTokens: 10 },
    };
}

/** callTurn() whose answer also holds LONG. */
export function longCallTurn(toolName: string, inputTokens: number): MockResponse {
    const response = callTurn(toolName, inputTokens);

    return { ...response, parts: [{ type: 'text', text: LONG }, ...response.parts] };
}

export function textTurn(text: string, inputTokens = 100, outputTokens = 10): MockResponse {
    return { parts: [{ type: 'text', text }], usage: { inputTokens, outputTokens } };
}

/** A model whose summary call only ends with its abort signal. */
export function hangingSummaryModel(): MockLanguageModelV4 {
    return new MockLanguageModelV4({
        doGenerate: ({ abortSignal }) => new Promise((_resolve, reject) => {
            abortSignal?.addEventListener('abort', () => reject(abortSignal.reason), { once: true });
        }),
    });
}

/** Answers `responses` in order, then streams nothing until the call is aborted. */
export function hangingAfter(responses: MockResponse[]): MockLanguageModelV4 {
    const scripted = mockModel(responses);
    let turn = 0;

    return new MockLanguageModelV4({
        doGenerate: (options) => scripted.doGenerate(options),
        doStream: async (options) => {
            if (turn++ < responses.length) {
                return scripted.doStream(options);
            }

            return new Promise((_resolve, reject) => {
                options.abortSignal?.addEventListener('abort', () => reject(options.abortSignal?.reason), { once: true });
            });
        },
    });
}

export function compactionEngine(
    definition: Partial<ModelAgentDefinition>,
    options: Omit<TestEngineOptions, 'services' | 'agents'> & { services?: TestServiceSet } = {},
): { engine: IEngine; services: TestServiceSet } {
    const services = options.services ?? createTestServices({ clock: options.clock });
    const engine = createTestEngine({
        ...options,
        services,
        agents: [defineModelAgent({
            name: 'worker',
            instructions: 'Work.',
            tools: compactionTools,
            ...definition,
        } as ModelAgentDefinition)],
    });

    return { engine, services };
}

export function compactionSteps(steps: Step[]): (Step & { output: CompactionStepOutput })[] {
    return steps.filter((step): step is Step & { output: CompactionStepOutput } => step.kind === 'compaction');
}

export function transcriptText(messages: ModelMessage[] | undefined): string {
    return JSON.stringify(messages);
}
