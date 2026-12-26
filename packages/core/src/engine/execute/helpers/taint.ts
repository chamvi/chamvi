/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { RunTaint } from '@chamvi/core-kit';
import { assertExecutionActive, endExecution } from '../../../effect/frame.ts';
import type { ExecuteContext, ExecutionGate } from '../types.ts';

/**
 * Persists the taint of one execution. A call that outlives its execution
 * (an abort does not wait for it) is refused before the write: its result
 * reaches nobody, and a write on the settled run would read as a lost claim.
 */
export function persistTaint(ctx: ExecuteContext, gate: ExecutionGate): (taint: RunTaint) => Promise<unknown> {
    return async (taint) => {
        assertExecutionActive(gate.ended, ctx.run.id, 'A taint write');
        gate.taint = ctx.update({ taint });

        return gate.taint;
    };
}

/** Ends an execution before its run settles or pauses: refuses its later writes and lets a taint write in flight land. */
export async function closeExecution(gate: ExecutionGate): Promise<void> {
    endExecution(gate);

    // its failure belongs to the call that made it
    await gate.taint?.catch(() => {});
}
