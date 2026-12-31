/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { AgentSettings, Run } from '@chamvi/core-kit';
import type { Agent, ModelAgent, SimpleAgent } from '../../agent/types.ts';
import { groupAgentSettings, resolveAgentSettings, toRunSettings } from '../../agent-setting/effective.ts';
import type { EffectiveAgentSettings } from '../../agent-setting/types.ts';
import type { ModelRef } from '../../model/types.ts';
import { untilAborted } from '../../run/helpers.ts';
import { resolveBudget, timeoutSignal } from '../budget.ts';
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
        if (run.settings || !this.ctx.agentSettingService) {
            return run;
        }

        return this.ctx.update(run.id, { settings: toRunSettings(agent, await this.read()) });
    }

    async modelOf(run: Run, agent: ModelAgent | SimpleAgent, signal: AbortSignal): Promise<ModelRef | undefined> {
        const { model, models } = this.ctx;
        const ref = run.settings?.model ?? agent.definition.model ?? model;

        if (typeof ref === 'string' && models?.refresh) {
            try {
                models.resolve(ref);
            } catch {
                await this.refresh(models.refresh(ref), resolveBudget(agent, run.settings).timeoutMs, signal);
            }
        }

        return ref;
    }

    /** Waits for a refresh other runs may share, so it is left running: at most `timeoutMs`, and not past the run's `signal`. */
    protected async refresh(work: Promise<void>, timeoutMs: number | undefined, signal: AbortSignal): Promise<void> {
        const timeout = timeoutMs === undefined ? undefined : timeoutSignal(this.ctx.clock, timeoutMs);

        try {
            await untilAborted(work, timeout ? AbortSignal.any([signal, timeout.signal]) : signal);
        } catch (error) {
            // the execution settles a stopped run itself, by what stopped it
            if (!signal.aborted) {
                throw error;
            }
        } finally {
            timeout?.clear();
        }
    }

    protected async read(): Promise<Map<string, AgentSettings>> {
        return groupAgentSettings(await this.ctx.agentSettingService?.find() ?? []);
    }
}
