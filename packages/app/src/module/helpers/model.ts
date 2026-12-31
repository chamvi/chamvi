/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { Agent, IEngine } from '@chamvi/core';
import type { AgentIssue } from '@chamvi/core-kit';
import { isSchemaBehindError } from './schema.ts';

/**
 * The `loaded` agents nothing gives a model: they may register while the store is a
 * database, and their runs fail until one is set. None on a store whose
 * migrations have not run (a check): the start tells.
 */
export async function modelIssuesOf(engine: IEngine, loaded: readonly Agent[] = engine.listAgents()): Promise<AgentIssue[]> {
    const agents = loaded.filter((agent) => agent.kind === 'model' && agent.definition.model === undefined);

    if (agents.length === 0) {
        return [];
    }

    try {
        const effective = await engine.effectiveSettings(agents);

        return agents.filter(({ name }) => effective.get(name)?.model?.value === undefined).map(({ name }) => ({
            agent: name,
            message: `Agent "${name}" has no model, so its runs fail: set one in the dashboard, on the agent or as the default (MODEL).`,
            at: new Date(engine.clock.now()),
        }));
    } catch (error) {
        if (isSchemaBehindError(error)) {
            return [];
        }

        throw error;
    }
}
