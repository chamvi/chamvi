/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { Agent, IEngine } from '@chamvi/core';
import type { AgentIssue } from '@chamvi/core-kit';
import { isSchemaBehindError } from './schema.ts';

/** Why `ref` does not resolve; undefined for one that does. */
function modelProblemOf(engine: IEngine, ref: string): string | undefined {
    try {
        engine.resolveModel(ref);

        return undefined;
    } catch (error) {
        return Error.isError(error) ? error.message : String(error);
    }
}

/**
 * The `loaded` agents nothing gives a model, or one no provider answers: they
 * may register while the store is a database, and their runs fail until it is
 * set. None on a store whose migrations have not run (a check): the start tells.
 */
export async function modelIssuesOf(engine: IEngine, loaded: readonly Agent[] = engine.listAgents()): Promise<AgentIssue[]> {
    const agents = loaded.filter((agent) => agent.kind === 'model');

    if (agents.length === 0) {
        return [];
    }

    try {
        const effective = await engine.effectiveSettings(agents);

        return agents.flatMap(({ name, definition }) => {
            const model = effective.get(name)?.model?.value;
            const summary = definition.context ? definition.context.summaryModel : undefined;
            const problems = model === undefined ?
                [' has no model, so its runs fail: set one in the dashboard, on the agent or as the default (MODEL).'] :
                Array.from(new Set([model, summary]))
                    .filter((ref) => typeof ref === 'string')
                    .map((ref) => modelProblemOf(engine, ref))
                    .filter((problem) => problem !== undefined)
                    .map((problem) => `: ${problem}`);

            return problems.map((problem) => ({
                agent: name,
                message: `Agent "${name}"${problem}`,
                at: new Date(engine.clock.now()),
            }));
        });
    } catch (error) {
        if (isSchemaBehindError(error)) {
            return [];
        }

        throw error;
    }
}
