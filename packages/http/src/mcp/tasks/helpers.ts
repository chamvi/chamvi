/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { canReadAgentContent, pendingApprovalOf } from '@chamvi/core';
import { RunStatus } from '@chamvi/core-kit';
import type { Run } from '@chamvi/core-kit';
import type { DetailedTask, Task, TaskStatus } from '@modelcontextprotocol/server/ext/tasks';
import type { HttpContext } from '../../app/types.ts';
import { buildActorContext } from '../../auth/helpers/index.ts';
import type { Principal } from '../../auth/types.ts';
import { MCP_CHANNEL_NAME } from '../../channels/constants.ts';
import { findWaitingApproval, toRunToolResult, toolResult } from '../helpers/index.ts';
import { MCP_TASK_POLL_MS } from './constants.ts';

/** Whether `principal` started the run through MCP: the only runs it reaches as tasks. */
export function isOwnTask(run: Run, principal: Principal): boolean {
    const { channel, invoker } = run.trigger;

    return channel === MCP_CHANNEL_NAME && invoker?.id === principal.id && invoker.kind === principal.kind;
}

/**
 * The approval the run or a descendant waits on, as text for the client's
 * user; `undefined` without one or when the principal may not read it.
 */
async function describeWait(ctx: HttpContext, run: Run, principal: Principal): Promise<string | undefined> {
    if (run.status !== RunStatus.WAITING) {
        return undefined;
    }

    const waiter = await findWaitingApproval(ctx.engine, run.id);
    const approval = waiter && pendingApprovalOf(waiter);

    if (!approval) {
        return undefined;
    }

    const actor = buildActorContext(principal, ctx.clock);
    const readable = await canReadAgentContent(actor, run.agent, ctx.agents) &&
        await canReadAgentContent(actor, waiter.agent, ctx.agents);

    if (!readable) {
        return undefined;
    }

    if (waiter.waiting?.kind === 'remote') {
        return `Waits on the approval "${approval.title}" at the peer ${waiter.waiting.peer}: answer it there${approval.url === undefined ? '' : ` (${approval.url})`}, not with approve_run (runId ${approval.runId}, approvalId ${approval.approvalId}).`;
    }

    return `Waits on the approval "${approval.title}": answer it with approve_run (runId ${approval.runId}, approvalId ${approval.approvalId}).`;
}

function toTask<S extends TaskStatus>(run: Pick<Run, 'id' | 'createdAt' | 'updatedAt'>, status: S): Task & { status: S } {
    return {
        taskId: run.id,
        status,
        createdAt: run.createdAt.toISOString(),
        lastUpdatedAt: run.updatedAt.toISOString(),
        // a run is kept, so its task never expires
        ttlMs: null,
        pollIntervalMs: MCP_TASK_POLL_MS,
    };
}

/** The task of a run that was started but cannot be read now. */
export function toStartedTask(id: string, now: Date): Task {
    return toTask({
        id,
        createdAt: now,
        updatedAt: now,
    }, 'working');
}

/**
 * The run as a task: a settled one is `completed` with what `run_<agent>`
 * answers for it (a failed run too: the tool call itself succeeded),
 * `cancelled` when it was cancelled, any other is `working`. An approval is
 * never a task's `input_required`: `approve_run` answers it, with its own
 * permission.
 */
export async function toDetailedTask(ctx: HttpContext, run: Run, principal: Principal): Promise<DetailedTask> {
    if (run.status === RunStatus.CANCELLED) {
        return toTask(run, 'cancelled');
    }

    if (run.status === RunStatus.COMPLETED || run.status === RunStatus.FAILED) {
        const readable = await canReadAgentContent(buildActorContext(principal, ctx.clock), run.agent, ctx.agents);

        return { ...toTask(run, 'completed'), result: { content: [], ...toolResult(toRunToolResult(run, false, readable)) } };
    }

    const statusMessage = await describeWait(ctx, run, principal);

    return { ...toTask(run, 'working'), ...(statusMessage !== undefined ? { statusMessage } : {}) };
}
