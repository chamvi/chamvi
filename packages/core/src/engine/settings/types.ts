/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { Run } from '@chamvi/core-kit';
import type { Agent, ModelAgent, SimpleAgent } from '../../agent/types.ts';
import type { EffectiveAgentSettings } from '../../agent-setting/types.ts';
import type { IModelResolver, ModelRef } from '../../model/types.ts';
import type { EngineContext } from '../context/types.ts';

/** The run cap of an agent, over all its subscriptions. */
export type AgentRunCap = (agent: Agent) => number | false | undefined;

/** What EngineSettings needs from the engine (internal). */
export type EngineSettingsContext = Pick<EngineContext, 'agentSettingService' | 'checkpointService'> & {
    /** The default model of agents without one. */
    model?: ModelRef;
    /** Resolves string model refs. */
    models?: IModelResolver;
    /** An execution's owner-guarded patch of its run; throws once another owner took it over. */
    update(runId: string, patch: Partial<Run>): Promise<Run>;
};

/** What operators set of agents, applied to this engine's runs (internal). */
export interface IEngineSettings {
    /** What applies to a new run of each agent, by name; one store read, none without the service. */
    effective(agents: readonly Agent[]): Promise<Map<string, EffectiveAgentSettings>>;
    /**
     * The run caps in force now; one store read, none without the service.
     * Read per scheduling pass, so a changed cap applies from each replica's next one.
     */
    readRunCaps(): Promise<AgentRunCap>;
    /**
     * The run with the settings it keeps: the stored ones its first execution
     * reads, left as they are by every later one (`{}` too). What no setting
     * gave follows the code and the default, also over a deploy. A run with a
     * checkpoint and none stored started before it could keep any: it follows
     * the code.
     */
    pin(run: Run, agent: ModelAgent | SimpleAgent): Promise<Run>;
    /**
     * The model `run` runs on. A string the resolver refuses is refreshed
     * once (another replica may have added its provider); the execution
     * reports one that still does not resolve.
     */
    modelOf(run: Run, agent: ModelAgent | SimpleAgent): Promise<ModelRef | undefined>;
}
