/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { describe, expect, it } from 'vitest';
import type { IRunService } from '@chamvi/core';
import { RunStatus } from '@chamvi/core-kit';
import type { Run } from '@chamvi/core-kit';
import { EngineSettlement } from '../../../src/engine/settlement/module.ts';
import type { EngineSettlementContext } from '../../../src/engine/settlement/types.ts';
import type { EngineEvent } from '../../../src/engine/types.ts';
import { ControllableClock } from '../../utils/clock.ts';

const START = new Date(Date.UTC(2026, 10, 20, 6));

function settledRun(status: Run['status'], parentRunId?: string): Run {
    return {
        id: 'run-1',
        agent: 'test',
        status,
        ...(parentRunId !== undefined && { parentRunId }),
        trigger: {
            id: 't-1',
            agent: 'test',
            trigger: 'test',
            channel: 'test',
            payload: {},
            receivedAt: START,
        },
        usage: { inputTokens: 0, outputTokens: 0 },
        createdAt: START,
        updatedAt: START,
    } as Run;
}

function setup(overrides: Partial<EngineSettlementContext> = {}) {
    const calls: string[] = [];
    const events: EngineEvent[] = [];
    const runs: Run[] = [];

    const ctx: EngineSettlementContext = {
        emit: (event) => {
            calls.push('emit');
            events.push(event);
        },
        reconcileConversation: async (run) => {
            calls.push('reconcile');
            runs.push(run);
        },
        remote: {
            cancelSettled: (run) => {
                calls.push('remote');
                runs.push(run);
            },
        },
        peerReceiver: {
            onRunEvent: (run) => {
                calls.push('peer');
                runs.push(run);
            },
        },
        dispatch: {
            runService: {
                find: async () => {
                    calls.push('dispatch');

                    return { data: [], total: 0 };
                },
            } as unknown as IRunService,
            clock: new ControllableClock(START),
            claimTtlMs: 30_000,
            resume: async () => {},
            cancel: async () => {},
            onError: () => {},
            emit: () => {},
        },
        ...overrides,
    };

    return {
        calls,
        events,
        runs,
        settlement: new EngineSettlement(ctx),
    };
}

describe('engine settlement', () => {
    it('publishes the event, then the reactions in order', async () => {
        const {
            calls,
            events,
            runs,
            settlement,
        } = setup();
        const run = settledRun(RunStatus.CANCELLED);

        await settlement.publish(run);

        // `dispatch` is the one listing of the cancel cascade
        expect(calls).toEqual(['emit', 'reconcile', 'remote', 'peer', 'dispatch']);
        expect(events).toEqual([{ type: 'run.updated', run }]);
        expect(runs).toHaveLength(3);
        expect(runs.every((seen) => seen === run)).toBe(true);
    });

    it('publishes an interrupted run without a cascade', async () => {
        const { calls, settlement } = setup();

        await settlement.publish(settledRun(RunStatus.INTERRUPTED, 'parent-1'));

        expect(calls).toEqual(['emit', 'reconcile', 'remote', 'peer']);
    });

    it('runs without peers', async () => {
        const { calls, settlement } = setup({ remote: undefined, peerReceiver: undefined });

        await settlement.publish(settledRun(RunStatus.COMPLETED));

        expect(calls).toEqual(['emit', 'reconcile']);
    });

    it('does not swallow a rejecting reaction', async () => {
        const { calls, settlement } = setup({
            reconcileConversation: async () => {
                calls.push('reconcile');

                throw new Error('reconcile failed');
            },
        });

        await expect(settlement.publish(settledRun(RunStatus.CANCELLED))).rejects.toThrow('reconcile failed');
        expect(calls).toEqual(['emit', 'reconcile']);
    });
});
