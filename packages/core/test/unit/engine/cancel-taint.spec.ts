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
import { z } from 'zod';
import { defineModelAgent, defineSimpleAgent, defineTool } from '@chamvi/core';
import type { Agent, IEngine } from '@chamvi/core';
import { ControllableClock } from '../../utils/clock.ts';
import { createTestEngine, createTestServices } from '../../utils/engine.ts';
import type { TestServiceSet } from '../../utils/engine.ts';
import { mockModel } from '../../utils/mock-model.ts';

const engines: IEngine[] = [];

afterEach(async () => {
    await Promise.all(engines.splice(0).map((engine) => engine.stop()));
});

/** What the tool does with the abort of its signal. */
type OnAbort = 'throws' | 'returns';

/** An untrusted reader that waits for its signal, or answers at once without `onAbort`. */
function readTool(started: () => void, onAbort?: OnAbort) {
    return defineTool({
        inputSchema: z.object({}),
        trust: { taint: true },
        execute: async (_input, { abortSignal }) => {
            started();

            if (onAbort) {
                await new Promise<void>((resolve) => {
                    abortSignal!.addEventListener('abort', () => resolve(), { once: true });
                });
            }

            if (onAbort === 'throws') {
                throw new Error('stopped');
            }

            return 'untrusted';
        },
    });
}

const agents: Record<string, (read: ReturnType<typeof readTool>) => Agent> = {
    simple: (read) => defineSimpleAgent({
        name: 'worker',
        tools: { read },
        run: async (_payload, ctx) => {
            await ctx.tools.read!({});

            return 'done';
        },
    }),
    model: (read) => defineModelAgent({
        name: 'worker',
        instructions: 'Work.',
        tools: { read },
        model: mockModel([
            {
                parts: [{
                    type: 'tool-call', 
                    toolName: 'read', 
                    input: {}, 
                }], 
            },
            { parts: [{ type: 'text', text: 'done' }] },
        ]),
    }),
};

async function startRun(kind: string, services: TestServiceSet, clock: ControllableClock, onAbort?: OnAbort) {
    const started = Promise.withResolvers<void>();
    const errors: unknown[] = [];
    const engine = createTestEngine({
        services,
        clock,
        agents: [agents[kind]!(readTool(() => started.resolve(), onAbort))],
        onError: (error) => {
            errors.push(error);
        },
    });

    engines.push(engine);
    await engine.start();

    const { runId } = await engine.dispatch({
        agent: 'worker',
        channel: 'http',
        trigger: 'http',
        payload: {},
    });

    await started.promise;

    return {
        engine, 
        runId, 
        errors, 
    };
}

const flush = () => new Promise<void>((resolve) => {
    setImmediate(resolve);
});

describe.each(Object.keys(agents))('cancel during a tainting tool call of a %s agent', (kind) => {
    it.each<OnAbort>(['throws', 'returns'])('settles cancelled when the tool %s on the abort', async (onAbort) => {
        const clock = new ControllableClock();
        const services = createTestServices({ clock });
        const {
            engine, 
            runId, 
            errors, 
        } = await startRun(kind, services, clock, onAbort);

        await engine.cancel(runId);
        await engine.idle();

        expect((await services.runService.findOneOrFail(runId)).status).toBe('cancelled');
        expect(errors).toEqual([]);
    });

    it('settles cancelled after a taint write in flight landed', async () => {
        const clock = new ControllableClock();
        const services = createTestServices({ clock });
        const { runService } = services;
        const update = runService.update.bind(runService);
        const reached = Promise.withResolvers<void>();
        const held = Promise.withResolvers<void>();

        vi.spyOn(runService, 'update').mockImplementation(async (id, patch, expected) => {
            if (patch.taint) {
                reached.resolve();
                await held.promise;
            }

            return update(id, patch, expected);
        });

        const {
            engine, 
            runId, 
            errors, 
        } = await startRun(kind, services, clock);

        await reached.promise;

        const cancelled = engine.cancel(runId);

        await flush();
        expect((await runService.findOneOrFail(runId)).status).toBe('running');
        held.resolve();
        await cancelled;
        await engine.idle();

        expect(await runService.findOneOrFail(runId)).toMatchObject({ status: 'cancelled', taint: { source: 'tool:read' } });
        expect(errors).toEqual([]);
    });
});

describe('cancel during a step write of a simple agent', () => {
    it('settles cancelled after the ownership read and the write landed', async () => {
        const clock = new ControllableClock();
        const services = createTestServices({ clock });
        const { runService, stepService } = services;
        const findOne = runService.findOne.bind(runService);
        const reached = Promise.withResolvers<void>();
        const held = Promise.withResolvers<void>();
        let armed = false;

        const {
            engine, 
            runId, 
            errors, 
        } = await (async () => {
            const update = runService.update.bind(runService);

            // the step write follows the taint write: its first read is the ownership check
            vi.spyOn(runService, 'update').mockImplementation(async (id, patch, expected) => {
                const updated = await update(id, patch, expected);

                armed ||= patch.taint !== undefined;

                return updated;
            });
            vi.spyOn(runService, 'findOne').mockImplementation(async (id) => {
                if (armed) {
                    armed = false;
                    reached.resolve();
                    await held.promise;
                }

                return findOne(id);
            });

            return startRun('simple', services, clock);
        })();

        await reached.promise;

        const cancelled = engine.cancel(runId);

        await flush();
        held.resolve();
        await cancelled;
        await engine.idle();

        expect((await findOne(runId))!.status).toBe('cancelled');
        expect(await stepService.find(runId)).toMatchObject([{ kind: 'tool', name: 'read' }]);
        expect(errors).toEqual([]);
    });
});
