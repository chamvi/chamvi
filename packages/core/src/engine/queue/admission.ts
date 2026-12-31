/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { randomUUID } from 'node:crypto';
import type { Agent } from '../../agent/types.ts';
import { RunStatus } from '@chamvi/core-kit';
import type { Run } from '@chamvi/core-kit';
import type { AgentRunCap } from '../settings/types.ts';
import type { RunQueueOptions } from './types.ts';

const definitionCap: AgentRunCap = ({ definition }) => definition.concurrencyMaxRuns;

function hasCaps(agent: Agent, capOf: AgentRunCap): boolean {
    return typeof capOf(agent) === 'number' ||
        (agent.definition.channels ?? []).some((subscription) => typeof subscription.concurrencyMaxRuns === 'number');
}

/** Count and transition share the agent lock, including starts of uncapped sibling subscriptions. */
export async function admitRun(
    opts: RunQueueOptions,
    run: Run,
    start: (candidate: Run) => Promise<Run | undefined>,
    { mayStart, capOf = definitionCap }: { mayStart?: (candidate: Run) => boolean; capOf?: AgentRunCap } = {},
): Promise<Run | undefined> {
    const registered = opts.getAgent(run.agent);

    if (!registered || !hasCaps(registered, capOf)) {
        return start(run);
    }

    const key = `admission:${run.agent}`;
    const owner = randomUUID();

    if (await opts.lockService.acquire(key, owner, opts.claimTtlMs) === undefined) {
        return undefined;
    }

    try {
        const candidate = await opts.runService.findOne(run.id);

        if (!candidate || candidate.status !== RunStatus.QUEUED || (mayStart && !mayStart(candidate))) {
            return undefined;
        }

        const agent = opts.getAgent(candidate.agent);

        if (!agent && !candidate.cancelRequested) {
            return undefined;
        }

        if (!candidate.cancelRequested && agent) {
            const agentCap = capOf(agent);
            const subscriptionCap = agent.definition.channels
                ?.find((subscription) => subscription.id === candidate.trigger.trigger)?.concurrencyMaxRuns;

            if (typeof agentCap === 'number' || typeof subscriptionCap === 'number') {
                const { data: running } = await opts.runService.find({ agent: candidate.agent, status: [RunStatus.RUNNING] });

                if (typeof agentCap === 'number' && running.length >= agentCap) {
                    return undefined;
                }

                if (typeof subscriptionCap === 'number') {
                    const subscriptionRuns = running.filter((active) => active.trigger.trigger === candidate.trigger.trigger);

                    if (subscriptionRuns.length >= subscriptionCap) {
                        return undefined;
                    }
                }
            }
        }

        return await start(candidate);
    } finally {
        try {
            await opts.lockService.release(key, owner);
        } catch (error) {
            try {
                opts.onError(error, run);
            } catch {
                // A throwing reporter must not prevent launch after the running transition.
            }
        }
    }
}
