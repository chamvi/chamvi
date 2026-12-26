/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import type { ToolSet } from 'ai';
import { z } from 'zod';
import {
    ToolDeniedError,
    approve,
    defineEffectTool,
    defineModelAgent,
    defineSimpleAgent,
    defineTool,
    toolPrepared,
    waitForDispatch,
} from '@chamvi/core';
import type {
    AgentHooks,
    AgentTrust,
    Engine,
    ToolContext,
    ToolPrepare,
} from '@chamvi/core';
import { approvalWait, gateTool } from '../../utils/approvals.ts';
import { ControllableClock } from '../../utils/clock.ts';
import { createTestEngine, createTestServices } from '../../utils/engine.ts';
import type { TestServiceSet } from '../../utils/engine.ts';
import { mockModel } from '../../utils/mock-model.ts';
import type { MockResponse } from '../../utils/mock-model.ts';

const engines: Engine[] = [];

afterEach(async () => {
    await Promise.all(engines.splice(0).map((engine) => engine.stop()));
});

const call = (toolName: string, input: unknown = {}, toolCallId = toolName): MockResponse => ({
    parts: [{
        type: 'tool-call',
        toolName,
        toolCallId,
        input,
    }],
});
const done: MockResponse = { parts: [{ type: 'text', text: 'done' }] };

const read = defineTool({
    inputSchema: z.object({}),
    trust: { taint: true },
    execute: async () => 'untrusted',
});

const inputSchema = z.object({ to: z.string() });

/** A tool `send` whose prepare counts its runs and whose execute answers what it was prepared with. */
function sendTool(kind: 'tool' | 'effect', prepare?: ToolPrepare<{ to: string }>) {
    const log: string[] = [];
    const def = {
        inputSchema,
        prepare: prepare ?? (async (input: { to: string }) => {
            log.push(`prepare ${input.to}`);

            return { n: log.filter((entry) => entry.startsWith('prepare')).length, to: input.to };
        }),
        execute: async (input: { to: string }, { context }: { context: ToolContext }) => {
            log.push(`execute ${input.to}`);

            return toolPrepared(context) ?? 'nothing';
        },
    };

    return {
        log,
        tool: kind === 'tool' ?
            defineTool<{ to: string }, unknown>(def) :
            defineEffectTool<{ to: string }, unknown>({
                ...def,
                alreadyApplied: async (_key, _input, ctx) => {
                    log.push(`lookup ${JSON.stringify(toolPrepared(ctx))}`);

                    return undefined;
                },
            }),
    };
}

async function start(options: {
    tools: ToolSet;
    responses: MockResponse[];
    hooks?: AgentHooks;
    trust?: AgentTrust;
    services?: TestServiceSet;
}) {
    const services = options.services ?? createTestServices();
    const engine = createTestEngine({
        services,
        clock: new ControllableClock(new Date(1_000_000)),
        agents: [defineModelAgent({
            name: 'worker',
            instructions: 'Work.',
            model: mockModel(options.responses),
            tools: options.tools,
            ...(options.hooks && { hooks: options.hooks }),
            ...(options.trust && { trust: options.trust }),
        })],
    });

    engines.push(engine);
    await engine.start();

    const { runId } = await engine.dispatch({
        agent: 'worker',
        channel: 'test',
        trigger: 'test',
        payload: {},
    });

    await engine.idle();

    return {
        engine,
        services,
        runId,
        run: () => services.runService.findOne(runId),
        answer: async (approved = true) => {
            const { approvalId } = approvalWait(await services.runService.findOne(runId))!;

            await engine.approve(runId, { approvalId, approved });
            await engine.idle();
        },
        step: async (name = 'send') => (await services.stepService.find(runId)).findLast((step) => step.kind === 'tool' && step.name === name),
    };
}

describe.each(['tool', 'effect'] as const)('prepare of a %s', (kind) => {
    const lookup = (value: unknown) => (kind === 'effect' ? [`lookup ${JSON.stringify(value)}`] : []);

    it('runs without any hook or gate, before the tool', async () => {
        const { log, tool } = sendTool(kind);
        const { step } = await start({ tools: { send: tool }, responses: [call('send', { to: 'a' }), done] });

        expect(log).toEqual(['prepare a', ...lookup({ n: 1, to: 'a' }), 'execute a']);
        expect((await step())?.output).toEqual({ n: 1, to: 'a' });
    });

    it('runs once across an approval the before hook asks, on the model\'s input', async () => {
        const { log, tool } = sendTool(kind);
        const gate = gateTool('send');
        const {
            answer, 
            step, 
            run, 
        } = await start({
            tools: { send: tool },
            responses: [call('send', { to: 'a' }), done],
            hooks: {
                beforeToolExecution: async (info, ctx) => {
                    log.push(`hook ${JSON.stringify(toolPrepared(ctx))}`);
                    await gate.beforeToolExecution!(info, ctx);

                    return { to: 'b' };
                },
            },
        });

        expect((await run())?.status).toBe('waiting');
        expect(log).toEqual(['prepare a', 'hook {"n":1,"to":"a"}']);

        await answer();

        expect(log).toEqual([
            'prepare a',
            'hook {"n":1,"to":"a"}',
            'hook {"n":1,"to":"a"}',
            ...lookup({ n: 1, to: 'a' }),
            'execute b',
        ]);
        expect((await step())?.output).toEqual({ n: 1, to: 'a' });
    });

    it('runs once across an approval the trust gate asks', async () => {
        const { log, tool } = sendTool(kind);
        const {
            answer, 
            step, 
            run, 
        } = await start({
            tools: { read, send: tool },
            responses: [call('read'), call('send', { to: 'a' }), done],
            trust: { tools: { send: { guardWhenTainted: true } } },
        });

        expect(approvalWait(await run())?.title).toMatch(/outbound/);
        expect(log).toEqual(['prepare a']);

        await answer();

        expect(log).toEqual(['prepare a', ...lookup({ n: 1, to: 'a' }), 'execute a']);
        expect((await step())?.output).toEqual({ n: 1, to: 'a' });
    });

    it('keeps the hook before the gate, and the gate on the final input', async () => {
        const { log, tool } = sendTool(kind);
        const { run } = await start({
            tools: { read, send: tool },
            responses: [call('read'), call('send', { to: 'a' }), done],
            trust: { tools: { send: { guardWhenTainted: true } } },
            hooks: { beforeToolExecution: async (info) => (info.toolName === 'send' ? { to: 'b' } : info.input) },
        });

        expect(JSON.parse(approvalWait(await run())!.body!)).toMatchObject({ tool: 'send', input: { to: 'b' } });
        expect(log).toEqual(['prepare a']);
    });

    it('a throw is a tool error: no approval, nothing recorded, nothing executed', async () => {
        const { log, tool } = sendTool(kind, async () => {
            throw new Error('no account');
        });
        const { run, step } = await start({
            tools: { send: tool },
            responses: [call('send', { to: 'a' }), done],
            hooks: gateTool('send'),
        });

        expect(await run()).toMatchObject({ status: 'completed' });
        expect((await run())?.taint).toBeUndefined();
        expect((await step())?.error).toMatchObject({ message: 'no account' });
        expect(log).toEqual([]);
    });
});

describe('prepare', () => {
    it('does not run again when another worker takes over the resumed call after a crash', async () => {
        const clock = new ControllableClock(new Date(1_000_000));
        const services = createTestServices({ clock });
        const executing = Promise.withResolvers<void>();
        const hung = Promise.withResolvers<void>();
        const log: string[] = [];
        const worker = (owner: string) => {
            const engine = createTestEngine({
                services,
                clock,
                owner,
                claimTtlMs: 3000,
                onError: () => {},
                agents: [defineModelAgent({
                    name: 'worker',
                    instructions: 'Work.',
                    model: mockModel(owner === 'A' ? [call('send', { to: 'a' })] : [done]),
                    hooks: gateTool('send'),
                    tools: {
                        send: defineTool({
                            inputSchema,
                            prepare: async () => {
                                log.push(`prepare ${owner}`);

                                return owner;
                            },
                            execute: async (_input, { context }) => {
                                log.push(`execute ${owner}`);

                                if (owner === 'A') {
                                    executing.resolve();
                                    await hung.promise;
                                }

                                return toolPrepared(context) ?? 'nothing';
                            },
                        }),
                    },
                })],
            });

            engines.push(engine);

            return engine;
        };
        const a = worker('A');

        await a.start();
        // A dies while it executes: it never renews its claim
        vi.spyOn(services.runService, 'renewClaim').mockImplementation(() => new Promise(() => {}));

        const { runId } = await a.dispatch({
            agent: 'worker',
            channel: 'test',
            trigger: 'test',
            payload: {},
        });

        await a.idle();
        await a.approve(runId, { approvalId: approvalWait(await services.runService.findOne(runId))!.approvalId, approved: true });
        await executing.promise;
        clock.advance(3001);

        await worker('B').start();
        await vi.waitFor(async () => expect((await services.runService.findOne(runId))?.status).toBe('completed'));

        expect(log).toEqual(['prepare A', 'execute A', 'execute B']);
        expect((await services.stepService.find(runId)).find((step) => step.kind === 'tool')?.output).toBe('A');
        hung.resolve();
        await a.idle();
    });

    it('keeps the value an approval was asked with when a worker that lost the run prepares late', async () => {
        const clock = new ControllableClock(new Date(1_000_000));
        const services = createTestServices({ clock });
        const preparing = Promise.withResolvers<void>();
        const late = Promise.withResolvers<string>();
        const settled = Promise.withResolvers<void>();
        const worker = (owner: string) => {
            const engine = createTestEngine({
                services,
                clock,
                owner,
                claimTtlMs: 3000,
                onError: () => {},
                agents: [defineModelAgent({
                    name: 'worker',
                    instructions: 'Work.',
                    model: mockModel([call('send', { to: 'a' }), done]),
                    hooks: {
                        beforeToolExecution: async (input, ctx) => {
                            // reached once the late value was stored or dropped
                            if (owner === 'A') {
                                settled.resolve();
                            }

                            return gateTool('send').beforeToolExecution!(input, ctx);
                        },
                    },
                    tools: {
                        send: defineTool({
                            inputSchema,
                            prepare: () => {
                                preparing.resolve();

                                return owner === 'A' ? late.promise : owner;
                            },
                            execute: async (_input, { context }) => toolPrepared(context) ?? 'nothing',
                        }),
                    },
                })],
            });

            engines.push(engine);

            return engine;
        };
        const a = worker('A');

        await a.start();
        vi.spyOn(services.runService, 'renewClaim').mockImplementation(() => new Promise(() => {}));

        const { runId } = await a.dispatch({
            agent: 'worker',
            channel: 'test',
            trigger: 'test',
            payload: {},
        });

        await preparing.promise;
        clock.advance(3001);

        const b = worker('B');

        await b.start();
        await vi.waitFor(async () => expect((await services.runService.findOne(runId))?.status).toBe('waiting'));
        late.resolve('A');
        await settled.promise;

        await b.approve(runId, { approvalId: approvalWait(await services.runService.findOne(runId))!.approvalId, approved: true });
        await vi.waitFor(async () => expect((await services.runService.findOne(runId))?.status).toBe('completed'));

        expect((await services.stepService.find(runId)).find((step) => step.kind === 'tool')?.output).toBe('B');
    });

    it('runs per call: the same input in two calls is prepared twice', async () => {
        const { log, tool } = sendTool('effect');

        await start({
            tools: { send: tool },
            responses: [call('send', { to: 'a' }, 'c1'), call('send', { to: 'a' }, 'c2'), done],
        });

        // the second call gets the recorded effect
        expect(log).toEqual(['prepare a', 'lookup {"n":1,"to":"a"}', 'execute a', 'prepare a']);
    });

    it('records a missing value too', async () => {
        let runs = 0;
        const { tool } = sendTool('tool', () => {
            runs++;

            return undefined;
        });
        const { answer, step } = await start({
            tools: { send: tool },
            responses: [call('send', { to: 'a' }), done],
            hooks: gateTool('send'),
        });

        await answer();

        expect(runs).toBe(1);
        expect((await step())?.output).toBe('nothing');
    });

    it('taints the run before the error of an untrusted reader\'s prepare is exposed', async () => {
        const { run } = await start({
            tools: {
                send: defineTool({
                    inputSchema,
                    trust: { taint: true },
                    prepare: async () => {
                        throw new Error('remote text');
                    },
                    execute: async () => 'never',
                }),
            },
            responses: [call('send', { to: 'a' }), done],
        });

        expect((await run())?.taint).toMatchObject({ source: 'tool:send' });
    });

    it.each([
        ['approve()', (ctx: ToolContext) => approve(ctx, { title: 'Prepare?' })],
        ['waitForDispatch()', (ctx: ToolContext) => waitForDispatch(ctx, ['r1'])],
    ])('refuses %s, whose replay would answer another request', async (name, ask) => {
        const { log, tool } = sendTool('tool', async (_input, ctx) => {
            await ask(ctx);

            return null;
        });
        const { run, step } = await start({ tools: { send: tool }, responses: [call('send', { to: 'a' }), done] });

        expect((await run())?.status).toBe('completed');
        expect((await step())?.error).toMatchObject({ message: `${name} cannot run in the prepare of the tool "send".` });
        expect(log).toEqual([]);
    });

    it('runs once across an approval in a simple agent, too', async () => {
        const { log, tool } = sendTool('effect');
        const engine = createTestEngine({
            agents: [defineSimpleAgent({
                name: 'worker',
                tools: { send: tool },
                hooks: gateTool('send'),
                run: async (_payload, ctx) => ctx.tools.send!({ to: 'a' }),
            })],
        });

        engines.push(engine);
        await engine.start();

        const { runId } = await engine.dispatch({
            agent: 'worker',
            channel: 'test',
            trigger: 'test',
            payload: {},
        });

        await engine.idle();

        const { approvalId } = approvalWait(await engine.runService.findOne(runId))!;

        await engine.approve(runId, { approvalId, approved: true });
        await engine.idle();

        expect(await engine.runService.findOne(runId)).toMatchObject({ status: 'completed', output: { n: 1, to: 'a' } });
        expect(log.filter((entry) => entry.startsWith('prepare'))).toEqual(['prepare a']);
    });

    it('is a function, and only of a chamvi tool', async () => {
        expect(() => defineTool({
            inputSchema,
            prepare: 'account' as never,
            execute: async () => 'x',
        })).toThrow('prepare must be a function');

        let ran = false;
        const { step } = await start({
            tools: {
                send: {
                    inputSchema,
                    prepare: () => {
                        ran = true;
                    },
                    execute: async () => 'third party',
                } as never,
            },
            responses: [call('send', { to: 'a' }), done],
        });

        expect((await step())?.output).toBe('third party');
        expect(ran).toBe(false);
    });

    it('toolPrepared() needs the tool call of the run', () => {
        expect(() => toolPrepared({ run: { runId: 'r' } } as ToolContext)).toThrow('active tool call');
    });

    it('a denial stands and the prepared call never executes', async () => {
        const { log, tool } = sendTool('effect');
        const { answer, step } = await start({
            tools: { send: tool },
            responses: [call('send', { to: 'a' }), done],
            hooks: gateTool('send'),
        });

        await answer(false);

        expect((await step())?.error).toMatchObject({ code: new ToolDeniedError('x').code });
        expect(log).toEqual(['prepare a']);
    });
});
