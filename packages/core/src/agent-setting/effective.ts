/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { AGENT_SETTING_DEFAULT, AGENT_SETTING_NAMES, AgentSettingName } from '@chamvi/core-kit';
import type {
    AgentSetting,
    AgentSettingSource,
    AgentSettings,
    RunSettings,
} from '@chamvi/core-kit';
import { DEFAULT_MAX_STEPS, DEFAULT_TIMEOUT_MS } from '../agent/constants.ts';
import type { Agent } from '../agent/types.ts';
import type { ModelRef } from '../model/types.ts';
import type { EffectiveAgentSettings, EffectiveSetting } from './types.ts';

/** The stored settings by agent, the default under `AGENT_SETTING_DEFAULT`. */
export function groupAgentSettings(settings: readonly AgentSetting[]): Map<string, AgentSettings> {
    const grouped = new Map<string, AgentSettings>();

    for (const {
        agent,
        name,
        value,
    } of settings) {
        grouped.set(agent, { ...grouped.get(agent), [name]: value });
    }

    return grouped;
}

/** The first candidate with a value; a stored one also names the next, which it overrides. */
function firstSetting<T>(candidates: [source: AgentSettingSource, value: T | undefined][]): EffectiveSetting<T> {
    const [first, next] = candidates.filter(([, value]) => value !== undefined);

    if (!first) {
        return { source: 'default' };
    }

    const [source, value] = first;
    const isStored = source === 'setting' || source === 'default-setting';

    return {
        value,
        source,
        ...(isStored && next && { overridden: next[1] }),
    };
}

/** A limit of the definition, which holds the defaults already: one equal to them counts as the default. */
function limitSetting<T extends number | false>(stored: T | undefined, code: T | undefined, fallback: T): EffectiveSetting<T> {
    return firstSetting([['setting', stored], [code === fallback ? 'default' : 'code', code]]);
}

/** What applies to a new run of `agent`, for each setting its kind has; `model` is the engine's default. */
export function resolveAgentSettings(
    agent: Agent,
    stored: ReadonlyMap<string, AgentSettings>,
    model: ModelRef | undefined,
): EffectiveAgentSettings {
    const settings = stored.get(agent.name) ?? {};
    const { budget, concurrencyMaxRuns } = agent.definition;
    const every: EffectiveAgentSettings = {
        model: firstSetting<ModelRef>([
            ['setting', settings.model],
            ['code', agent.definition.model],
            ['default-setting', stored.get(AGENT_SETTING_DEFAULT)?.model],
            ['default', model],
        ]),
        maxSteps: limitSetting(settings.maxSteps, budget?.maxSteps ?? DEFAULT_MAX_STEPS, DEFAULT_MAX_STEPS),
        maxTokens: limitSetting<number | false>(settings.maxTokens, budget?.maxTokens ?? false, false),
        timeoutMs: limitSetting(settings.timeoutMs, budget?.timeoutMs, DEFAULT_TIMEOUT_MS),
        concurrencyMaxRuns: limitSetting<number | false>(settings.concurrencyMaxRuns, concurrencyMaxRuns ?? false, false),
    };

    return Object.fromEntries(AGENT_SETTING_NAMES[agent.kind].map((name) => [name, every[name]]));
}

/**
 * What a run keeps: only values an operator stored, so the rest follows the
 * code and the configured default, also over a deploy.
 */
export function toRunSettings({
    kind,
    name,
    definition,
}: Agent, stored: ReadonlyMap<string, AgentSettings>): RunSettings {
    const settings = stored.get(name) ?? {};
    const model = definition.model === undefined ? stored.get(AGENT_SETTING_DEFAULT)?.model : undefined;
    // a cap is about starting runs, not about one
    const names = AGENT_SETTING_NAMES[kind].filter((key) => key !== AgentSettingName.CONCURRENCY_MAX_RUNS && settings[key] !== undefined);

    return {
        ...(model !== undefined && { model }),
        ...Object.fromEntries(names.map((key) => [key, settings[key]])),
    };
}
