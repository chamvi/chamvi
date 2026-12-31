/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { AGENT_SETTING_DEFAULT } from '@chamvi/core-kit';
import type { AgentSettings, Run } from '@chamvi/core-kit';
import type { Agent, ModelAgent, SimpleAgent } from '../../agent/types.ts';
import { groupAgentSettings, resolveAgentSettings, toRunSettings } from '../../agent-setting/effective.ts';
import type { EffectiveAgentSettings } from '../../agent-setting/types.ts';
import type { ModelRef } from '../../model/types.ts';
import type { AgentRunCap, EngineSettingsContext, IEngineSettings } from './types.ts';

export class EngineSettings implements IEngineSettings {
    protected readonly ctx: EngineSettingsContext;

    constructor(ctx: EngineSettingsContext) {
        this.ctx = ctx;
    }

    async effective(agents: readonly Agent[]): Promise<Map<string, EffectiveAgentSettings>> {
        const stored = await this.read();

        return new Map(agents.map((agent) => [agent.name, resolveAgentSettings(agent, stored, this.ctx.model)]));
    }

    async readRunCaps(): Promise<AgentRunCap> {
        const stored = await this.read();

        return ({ name, definition }) => stored.get(name)?.concurrencyMaxRuns ?? definition.concurrencyMaxRuns;
    }

    async pin(run: Run, agent: ModelAgent | SimpleAgent): Promise<Run> {
        if (run.settings || !this.ctx.agentSettingService || await this.ctx.checkpointService.findOne(run.id)) {
            return run;
        }

        const stored = await this.read();
        const settings = toRunSettings(resolveAgentSettings(agent, stored, this.ctx.model));
        // a simple agent has no model setting, but resolveModel(ctx) in it takes the default
        const model = agent.kind === 'simple' ? stored.get(AGENT_SETTING_DEFAULT)?.model : undefined;

        return this.ctx.update(run.id, { settings: { ...settings, ...(model !== undefined && { model }) } });
    }

    async modelOf(run: Run, agent: ModelAgent | SimpleAgent): Promise<ModelRef | undefined> {
        const { model, models } = this.ctx;
        const ref = run.settings?.model ?? agent.definition.model ?? model;

        if (typeof ref === 'string' && models?.refresh) {
            try {
                models.check(ref, agent.name);
            } catch {
                await models.refresh(ref);
            }
        }

        return ref;
    }

    protected async read(): Promise<Map<string, AgentSettings>> {
        return groupAgentSettings(await this.ctx.agentSettingService?.find() ?? []);
    }
}
