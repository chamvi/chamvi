/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { readFileSync } from 'node:fs';
import { createTestEngine, mockModel } from '@chamvi/test-kit';
import { defineModelAgent } from '@chamvi/core';
import { describe, expect, it } from 'vitest';
import { provideModelGatewayContext } from '@chamvi/model-gateway';
import type { RunTokenOptions } from '@chamvi/model-gateway';
import { askClaude } from '../fixtures/readme-example.ts';
import { startAnthropic } from '../utils/anthropic.ts';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('README example', () => {
    it('is the code of test/fixtures/readme-example.ts', () => {
        const blocks = read('../../README.md').matchAll(/```typescript\n([\s\S]*?)```/g).map((match) => match[1]).toArray();

        expect(blocks).toContain(read('../fixtures/readme-example.ts'));
    });

    it('asks with the token it was given and closes it', async () => {
        const fake = await startAnthropic();
        const issued: RunTokenOptions[] = [];
        let closed = 0;
        const engine = createTestEngine({
            agents: [defineModelAgent({
                name: 'asker',
                instructions: 'ask',
                tools: { askClaude },
                model: mockModel([
                    {
                        parts: [{
                            type: 'tool-call',
                            toolName: 'askClaude',
                            toolCallId: 'c1',
                            input: { question: 'why?' },
                        }],
                    },
                    { parts: [{ type: 'text', text: 'done' }] },
                ]),
            })],
        });

        provideModelGatewayContext(engine, {
            route: {
                method: 'POST',
                path: '/unused',
                handler: async () => ({ status: 404 }),
            },
            issue: async (_, options) => {
                issued.push(options);

                return {
                    token: 'run-token',
                    url: fake.url.replace(/\/v1$/, ''),
                    usage: async () => ({ inputTokens: 0, outputTokens: 0 }),
                    close: async () => {
                        closed++;
                    },
                };
            },
        });

        try {
            await engine.start();
            await engine.dispatch({
                agent: 'asker',
                trigger: 'test',
                channel: 'test',
                payload: 'go',
            });
            await engine.idle();

            expect(issued).toMatchObject([{ provider: 'claude', maxTokens: 100_000 }]);
            expect(fake.requests).toMatchObject([{ headers: { 'x-api-key': 'run-token' } }]);
            expect(closed).toBe(1);
        } finally {
            await engine.stop();
            await fake.close();
        }
    });
});
