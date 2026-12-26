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
import type { Checkpoint } from '@chamvi/core-kit';
import { LeaseLostError } from '@chamvi/core';
import type { EngineEvent, IEngine } from '@chamvi/core';
import {
    TRIM_CONTEXT,
    callTurn,
    compactionEngine,
    compactionEnvelope,
    hangingAfter,
    transcriptText,
} from '../../utils/compaction.ts';
import { ControllableClock } from '../../utils/clock.ts';
import { createTestServices } from '../../utils/engine.ts';
import type { TestServiceSet } from '../../utils/engine.ts';

const CLAIM_TTL_MS = 3000;

const engines: IEngine[] = [];

afterEach(async () => {
    await Promise.all(engines.splice(0).map((engine) => engine.stop()));
});

/** The services with the first save `matches` held until `release()`, for one replica only. */
function stallSave(services: TestServiceSet, matches: (checkpoint: Checkpoint) => boolean) {
    const reached = Promise.withResolvers<void>();
    const held = Promise.withResolvers<void>();
    const { checkpointService } = services;
    let stalled = false;

    return {
        reached: reached.promise,
        release: () => held.resolve(),
        services: {
            ...services,
            checkpointService: {
                findOne: (runId: string) => checkpointService.findOne(runId),
                findOneOrFail: (runId: string) => checkpointService.findOneOrFail(runId),
                save: async (...args: Parameters<typeof checkpointService.save>) => {
                    if (!stalled && matches(args[0])) {
                        stalled = true;
                        reached.resolve();
                        await held.promise;
                    }

                    return checkpointService.save(...args);
                },
            },
        } satisfies TestServiceSet,
    };
}

/** A runs `script` until its held save, its lease expires and B recovers the run. */
async function takeOver(matches: (checkpoint: Checkpoint) => boolean) {
    const clock = new ControllableClock();
    const services = createTestServices({ clock });
    const stalled = stallSave(services, matches);
    const script = [callTurn('big', 100), callTurn('small', 9000)];
    const errors: unknown[] = [];
    const compacted: Record<'A' | 'B', EngineEvent[]> = { A: [], B: [] };
    const a = compactionEngine({ model: hangingAfter(script), context: TRIM_CONTEXT }, {
        services: stalled.services,
        clock,
        owner: 'A',
        claimTtlMs: CLAIM_TTL_MS,
        onError: (error) => {
            errors.push(error);
        },
    });

    engines.push(a.engine);
    a.engine.on('run.compacted', (event) => {
        compacted.A.push(event);
    });
    await a.engine.start();
    // A stalls as a whole: it neither renews its claim nor notices that it expired
    vi.spyOn(services.runService, 'renewClaim').mockImplementation(() => new Promise(() => {}));

    const { runId } = await a.engine.dispatch(compactionEnvelope);

    await stalled.reached;
    clock.advance(CLAIM_TTL_MS + 1);

    // B holds the run at the model call after its last save
    const model = hangingAfter([]);
    const b = compactionEngine({ model, context: { contextWindow: 2300, keepRecent: 2 } }, {
        services,
        clock,
        owner: 'B',
        claimTtlMs: CLAIM_TTL_MS,
    });

    engines.push(b.engine);
    b.engine.on('run.compacted', (event) => {
        compacted.B.push(event);
    });
    await b.engine.start();
    await vi.waitFor(() => expect(model.doStreamCalls).toHaveLength(1));

    return {
        ...stalled,
        store: services,
        runId,
        errors,
        compacted,
        engine: a.engine,
    };
}

describe('checkpoint writes of a worker that lost its claim', () => {
    it('a step-end save landing after the takeover is refused and the new owner\'s checkpoint stays', async () => {
        const {
            store,
            runId,
            release,
            errors,
            engine,
        } = await takeOver((checkpoint) => checkpoint.stepIndex === 1);
        const kept = await store.checkpointService.findOneOrFail(runId);
        const steps = await store.stepService.find(runId);

        expect(kept.stepIndex).toBe(0);
        release();
        await engine.idle();

        expect(await store.checkpointService.findOneOrFail(runId)).toStrictEqual(kept);
        expect(await store.stepService.find(runId)).toStrictEqual(steps);
        expect(await store.runService.findOneOrFail(runId)).toMatchObject({
            status: 'running', 
            claim: { owner: 'B' }, 
            usage: { inputTokens: 100 }, 
        });
        expect(errors).toHaveLength(1);
        expect(errors[0]).toBeInstanceOf(LeaseLostError);
    });

    it('a compaction landing after the new owner compacted the same index is refused and not reported', async () => {
        const {
            store,
            runId,
            release,
            errors,
            compacted,
            engine,
        } = await takeOver((checkpoint) => transcriptText(checkpoint.messages).includes('removed by compaction'));
        const kept = await store.checkpointService.findOneOrFail(runId);

        expect(kept.stepIndex).toBe(1);
        expect(compacted.B).toHaveLength(1);
        release();
        await engine.idle();

        expect(await store.checkpointService.findOneOrFail(runId)).toStrictEqual(kept);
        expect(compacted.A).toEqual([]);
        expect(errors).toHaveLength(1);
        expect(errors[0]).toBeInstanceOf(LeaseLostError);
    });
});
