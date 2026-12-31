/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { IAgentSettingRepository } from '@chamvi/store';
import type { AgentSetting, AgentSettings } from '@chamvi/core-kit';
import type { IClock } from '../clock/index.ts';
import type { ModelRef } from '../model/types.ts';

export type AgentSettingServiceContext = {
    repository: IAgentSettingRepository;
    clock: IClock;
    /** Told once of a stored setting this version cannot read (default: nobody). */
    onError?: (error: unknown) => void;
};

export type AgentSettingChange = {
    /** An `AgentSettingName`. */
    name: string;
    /** `null` removes the setting. Whether a model string resolves is the caller's check. */
    value: AgentSetting['value'] | null;
    /** The revision the caller read; absent when it read no such setting. */
    revision?: string;
};

export interface IAgentSettingService {
    /**
     * The settings of `agent` (or `AGENT_SETTING_DEFAULT`), or of every
     * one, ordered by agent and name in code-point order. A stored one this
     * version cannot read is left out.
     */
    find(agent?: string): Promise<AgentSetting[]>;

    /**
     * Applies every change or none and resolves the agent's settings after
     * it. AgentSettingChangedError when a stored setting holds another
     * revision than its change (or one without a revision finds one);
     * ValidationError for a change the agent or the setting cannot take.
     */
    save(agent: string, changes: AgentSettingChange[], updatedBy?: string): Promise<AgentSetting[]>;
}

/**
 * Where a value comes from: a `setting` of the agent, its `code`, the
 * stored default of every agent (`default-setting`, the model only), or
 * what applies without any of them (`default`).
 */
export type AgentSettingSource = 'setting' | 'code' | 'default-setting' | 'default';

export type EffectiveSetting<T> = {
    /** Absent when nothing gives one: an agent without a model, a run without a time limit. */
    value?: T;
    source: AgentSettingSource;
    /** What would apply without the stored value; only while one applies. */
    overridden?: T;
};

/** What a new run of an agent gets, for each setting its kind has; `false` is no limit. */
export type EffectiveAgentSettings = {
    [K in Exclude<keyof AgentSettings, 'model'>]?: EffectiveSetting<NonNullable<AgentSettings[K]>>;
} & {
    /** A model string, or the LanguageModel object the code gives. */
    model?: EffectiveSetting<ModelRef>;
};
