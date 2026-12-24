/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { defineModelAgent, defineTool } from '@chamvi/core';
import { defineSkill } from '@chamvi/skills';
import { createTestEngine, mockModel } from '@chamvi/test-kit';
import type { MockResponse } from '@chamvi/test-kit';
import {
    describe,
    expect,
    it,
} from 'vitest';
import { z } from 'zod';

/** A model turn that calls `toolName`, with `text` before the call. */
function callTurn(toolName: string, input: unknown, inputTokens: number, text = 'next'): MockResponse {
    return {
        parts: [{ type: 'text', text }, {
            type: 'tool-call', 
            toolName, 
            input, 
        }],
        usage: { inputTokens, outputTokens: 10 },
    };
}

describe('a loaded skill and compaction', () => {
    it('survives with its identity and content while the history around it is summarized', async () => {
        // above the size a tool result is trimmed at
        const skill = defineSkill({
            name: 'audit',
            version: '1.0.0',
            hash: 'a'.repeat(64),
            description: 'Review code',
            ignoredFields: [],
            body: 'rule '.repeat(2000),
            references: { 'references/checks.md': 'check '.repeat(2000) },
        });
        const model = mockModel([
            callTurn('load_skill', { name: 'audit' }, 100),
            callTurn('load_skill', { name: 'audit', reference: 'references/checks.md' }, 100),
            callTurn('work', {}, 100, 'n'.repeat(40_000)),
            callTurn('work', {}, 95_000),
            { parts: [{ type: 'text', text: 'SUMMARY' }] },
            { parts: [{ type: 'text', text: 'done' }] },
        ]);
        const engine = createTestEngine({
            agents: [defineModelAgent({
                name: 'reviewer',
                instructions: 'Review.',
                model,
                skills: [skill],
                tools: { work: defineTool({ inputSchema: z.object({}), execute: async () => 'ok' }) },
                context: {
                    contextWindow: 100_000,
                    thresholdPercent: 0.75,
                    keepRecent: 2,
                },
            })],
        });

        try {
            await engine.start();

            const { runId } = await engine.dispatch({
                agent: 'reviewer',
                channel: 'http',
                trigger: 'http',
                payload: {},
            });

            await engine.idle();

            const steps = await engine.stepService.find(runId);
            const stored = JSON.stringify((await engine.checkpointService.findOne(runId))?.messages);

            expect(await engine.runService.findOne(runId)).toMatchObject({ status: 'completed', output: 'done' });
            expect(steps.filter((step) => step.kind === 'compaction')).toMatchObject([{ name: 'summary' }]);
            expect(stored).toContain('SUMMARY');
            expect(stored).not.toContain('n'.repeat(40_000));
            expect(stored).toContain(skill.body);
            expect(stored).toContain(skill.references['references/checks.md']);
            expect(stored).toContain(skill.name);
            expect(stored).toContain(skill.hash);
        } finally {
            await engine.stop();
        }
    });
});
