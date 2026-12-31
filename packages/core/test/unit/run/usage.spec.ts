/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ValidationError } from '@chamvi/errors';
import { jsonSchema } from 'ai';
import { describe, expect, it } from 'vitest';
import {
    InvalidRunStateError,
    defineModelAgent,
    defineSimpleAgent,
    defineTool,
    reportUsage,
} from '@chamvi/core';
import type { Agent, ToolContext } from '@chamvi/core';
import { ControllableClock } from '../../utils/clock.ts';
import { createTestEngine } from '../../utils/engine.ts';
import { mockModel } from '../../utils/mock-model.ts';

const START = new Date(Date.UTC(2026, 11, 31, 6));
const SPENT = { inputTokens: 100, outputTokens: 20 };

async function execute(agent: Agent) {
    const engine = createTestEngine({
        agents: [agent], 
        clock: new ControllableClock(START), 
        onError: () => {}, 
    });

    await engine.start();

    const { runId } = await engine.dispatch({
        agent: agent.name,
        trigger: 'test',
        channel: 'test',
        payload: 'go',
    });

    await engine.idle();

    const run = await engine.runService.findOneOrFail(runId);

    await engine.stop();

    return run;
}

function spender(work: (ctx: ToolContext) => unknown = (ctx) => reportUsage(ctx, SPENT)) {
    return defineTool({
        inputSchema: jsonSchema({ type: 'object' }),
        execute: async (_, { context }) => {
            await work(context);

            return 'spent';
        },
    });
}

function caller(spend = spender(), budget = {}) {
    return defineModelAgent({
        name: 'caller',
        instructions: 'go',
        budget,
        tools: { spend },
        model: mockModel([
            {
                parts: [{
                    type: 'tool-call', 
                    toolName: 'spend', 
                    input: {}, 
                }],
                usage: { inputTokens: 1, outputTokens: 1 }, 
            },
            { parts: [{ type: 'text', text: 'done' }], usage: { inputTokens: 1, outputTokens: 1 } },
        ]),
    });
}

describe('reportUsage()', () => {
    it('adds what a tool spent to the usage of a model run', async () => {
        expect(await execute(caller())).toMatchObject({ status: 'completed', usage: { inputTokens: 102, outputTokens: 22 } });
    });

    it('counts for the token budget of the run', async () => {
        expect(await execute(caller(spender(), { maxTokens: 50 }))).toMatchObject({
            status: 'failed',
            error: { code: 'BudgetExceeded' },
            usage: { inputTokens: 101, outputTokens: 21 },
        });
    });

    it('adds to the usage of a simple run, also of one that fails', async () => {
        const run = async (_: unknown, ctx: ToolContext) => {
            reportUsage(ctx, SPENT);
            reportUsage(ctx, SPENT);
        };

        expect(await execute(defineSimpleAgent({ name: 'plain', run }))).toMatchObject({ status: 'completed', usage: { inputTokens: 200, outputTokens: 40 } });
        expect(await execute(defineSimpleAgent({
            name: 'plain',
            run: async (payload, ctx) => {
                await run(payload, ctx);

                throw new ValidationError('no');
            },
        }))).toMatchObject({ status: 'failed', usage: { inputTokens: 200, outputTokens: 40 } });
    });

    it('refuses a count that is none, and a context without its tool call', async () => {
        const errors: unknown[] = [];
        let kept: ToolContext | undefined;

        await execute(caller(spender((ctx) => {
            kept = ctx;

            for (const inputTokens of [-1, 0.5, NaN]) {
                try {
                    reportUsage(ctx, { inputTokens, outputTokens: 0 });
                } catch (error) {
                    errors.push(error);
                }
            }
        })));

        expect(errors).toHaveLength(3);
        expect(errors.every((error) => error instanceof ValidationError)).toBe(true);
        expect(() => reportUsage(kept!, SPENT)).toThrow(InvalidRunStateError);
    });
});

describe('RunContext.expiresAt', () => {
    it('is the end of the execution by the run timeout, absent without one', async () => {
        const seen: (Date | undefined)[] = [];
        const look = spender((ctx) => {
            seen.push(ctx.run.expiresAt);
        });
        const run = async (_: unknown, ctx: ToolContext) => {
            seen.push(ctx.run.expiresAt);
        };

        await execute(caller(look, { timeoutMs: 60_000 }));
        await execute(defineSimpleAgent({
            name: 'plain', 
            budget: { timeoutMs: 1_000 }, 
            run, 
        }));
        await execute(defineSimpleAgent({
            name: 'plain', 
            budget: { timeoutMs: undefined }, 
            run, 
        }));

        expect(seen).toEqual([new Date(START.getTime() + 60_000), new Date(START.getTime() + 1_000), undefined]);
    });
});
