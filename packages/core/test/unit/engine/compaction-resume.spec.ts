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
import { approve, defineTool } from '@chamvi/core';
import type { IEngine } from '@chamvi/core';
import { approvalWait } from '../../utils/approvals.ts';
import {
    TRIM_CONTEXT,
    UNTRIMMED,
    callTurn,
    compactionEngine,
    compactionEnvelope,
    compactionSteps,
    compactionTools,
    hangingAfter,
    textTurn,
    transcriptText,
} from '../../utils/compaction.ts';
import { ControllableClock } from '../../utils/clock.ts';
import { createTestServices } from '../../utils/engine.ts';
import { mockModel } from '../../utils/mock-model.ts';

const engines: IEngine[] = [];

afterEach(async () => {
    await Promise.all(engines.splice(0).map((engine) => engine.stop()));
});

const script = [callTurn('big', 100), callTurn('small', 9000)];

describe('compaction and resume', () => {
    it('a recovery after a compaction resumes from the small checkpoint', async () => {
        const model = hangingAfter(script);
        const first = compactionEngine({ model, context: TRIM_CONTEXT }, { owner: 'A' });
        const { services } = first;

        engines.push(first.engine);
        await first.engine.start();

        const { runId } = await first.engine.dispatch(compactionEnvelope);

        await vi.waitFor(() => expect(model.doStreamCalls).toHaveLength(3));

        // replaced under the index and finish reason of the last completed step
        expect(await services.checkpointService.findOne(runId)).toMatchObject({ stepIndex: 1, finishReason: 'tool-calls' });

        await first.engine.drain({ timeoutMs: 20 });
        expect((await services.runService.findOne(runId))?.status).toBe('interrupted');

        const secondModel = mockModel([textTurn('done')]);
        const second = compactionEngine({ model: secondModel, context: TRIM_CONTEXT }, { services, owner: 'B' });

        engines.push(second.engine);
        await second.engine.start();
        await second.engine.idle();

        const steps = await services.stepService.find(runId);

        expect(await services.runService.findOne(runId)).toMatchObject({ status: 'completed', output: 'done' });
        expect(JSON.stringify(secondModel.doStreamCalls[0]?.prompt)).toContain('characters removed by compaction');
        expect(JSON.stringify(secondModel.doStreamCalls[0]?.prompt)).not.toContain(UNTRIMMED);
        expect(compactionSteps(steps)).toHaveLength(1);
        expect(steps.map((step) => step.index)).toEqual(steps.map((_step, index) => index));
    });

    it('an approval requested after a compaction keeps its id and resumes', async () => {
        const { engine, services } = compactionEngine({
            model: mockModel([...script, callTurn('gated', 100), textTurn('done')]),
            tools: {
                ...compactionTools,
                gated: defineTool({
                    inputSchema: z.object({}),
                    execute: async (_input, { context }) => ((await approve(context, { title: 'Go on?' })).approved ? 'approved' : 'denied'),
                }),
            },
            context: TRIM_CONTEXT,
        });

        engines.push(engine);
        await engine.start();

        const { runId } = await engine.dispatch(compactionEnvelope);

        await engine.idle();

        const waiting = approvalWait(await services.runService.findOne(runId));

        expect(compactionSteps(await services.stepService.find(runId))).toHaveLength(1);
        expect(waiting?.approvalId).toMatch(/^2:/);
        await engine.approve(runId, { approvalId: waiting!.approvalId, approved: true });
        await engine.idle();
        expect(await services.runService.findOne(runId)).toMatchObject({ status: 'completed', output: 'done' });
        expect(transcriptText((await services.checkpointService.findOne(runId))?.messages)).toContain('"approved"');
    });

    it('a drain landing during the compaction writes lets them land before the run is interrupted', async () => {
        const clock = new ControllableClock();
        const services = createTestServices({ clock });
        const { promise: held, resolve: release } = Promise.withResolvers<void>();
        const create = services.stepService.create.bind(services.stepService);
        let holding = false;

        vi.spyOn(services.stepService, 'create').mockImplementation(async (step) => {
            if (step.kind === 'compaction') {
                holding = true;
                await held;
            }

            return create(step);
        });

        const { engine } = compactionEngine({ model: hangingAfter(script), context: TRIM_CONTEXT }, { services, clock });

        engines.push(engine);
        await engine.start();

        const { runId } = await engine.dispatch(compactionEnvelope);

        await vi.waitFor(() => expect(holding).toBe(true));

        const drained = engine.drain({ timeoutMs: 50 });

        await new Promise((resolve) => {
            setImmediate(resolve);
        });
        clock.advance(50);
        await new Promise((resolve) => {
            setImmediate(resolve);
        });
        expect((await services.runService.findOne(runId))?.status).toBe('running');
        release();
        await drained;

        expect((await services.runService.findOne(runId))?.status).toBe('interrupted');
        expect(compactionSteps(await services.stepService.find(runId))).toHaveLength(1);
        expect(transcriptText((await services.checkpointService.findOne(runId))?.messages)).not.toContain(UNTRIMMED);
    });

    it('a checkpoint write that fails after the step fails the run and keeps the full checkpoint', async () => {
        const services = createTestServices();
        const save = services.checkpointService.save.bind(services.checkpointService);

        vi.spyOn(services.checkpointService, 'save').mockImplementation(async (checkpoint) => {
            if (transcriptText(checkpoint.messages).includes('removed by compaction')) {
                throw new Error('store down');
            }

            return save(checkpoint);
        });

        const { engine } = compactionEngine({ model: mockModel([...script, textTurn('never')]), context: TRIM_CONTEXT }, { services });
        const events: unknown[] = [];

        engines.push(engine);
        engine.on('run.compacted', (event) => {
            events.push(event);
        });
        await engine.start();

        const { runId } = await engine.dispatch(compactionEnvelope);

        await engine.idle();
        expect(await services.runService.findOne(runId)).toMatchObject({ status: 'failed', error: { message: 'store down' } });
        expect(transcriptText((await services.checkpointService.findOne(runId))?.messages)).toContain(UNTRIMMED);
        expect(events).toEqual([]);
    });
});
