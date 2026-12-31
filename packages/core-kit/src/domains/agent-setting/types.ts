/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { AgentSettingName } from './constants.ts';

/** The values operators set of one agent; an absent one follows the code. */
export type AgentSettings = {
    /** `<provider>/<model id>`. */
    model?: string;
    maxSteps?: number;
    /** `false`: no limit. */
    maxTokens?: number | false;
    timeoutMs?: number;
    /** `false`: no limit. */
    concurrencyMaxRuns?: number | false;
};

/** One value an operator set of an agent, over the one its code gives. */
export type AgentSetting = {
    /** An agent name, or `AGENT_SETTING_DEFAULT` for the default of every agent. */
    agent: string;
    name: `${AgentSettingName}`;
    value: string | number | false;
    /** A new uuid per write: what a writer read and sends back. */
    revision: string;
    updatedAt: Date;
    /** Who wrote it (`<kind>:<id>` of the invoker). */
    updatedBy?: string;
};

export type AgentSettingRecord = AgentSetting & {
    /** The row's storage id (a uuid). */
    id: string;
};

/** The settings a run keeps from its first execution on. */
export type RunSettings = Pick<AgentSettings, 'model' | 'maxSteps' | 'maxTokens' | 'timeoutMs'>;

/**
 * Where a value comes from: a `setting` of the agent, its `code`, the
 * stored default of every agent (`default-setting`, the model only), or
 * what applies without any of them (`default`).
 */
export type AgentSettingSource = 'setting' | 'code' | 'default-setting' | 'default';

/** One value of `GET /agents/{name}/settings`. */
export type AgentSettingView = {
    /** An `AgentSettingName`. */
    name: string;
    /**
     * What a new run gets, `false` for no limit; absent when nothing gives
     * one. A model given as an object in code shows as `<provider>/<model id>`
     * with `object`: a label, no string to save.
     */
    value?: AgentSetting['value'];
    object?: true;
    source: AgentSettingSource;
    /** What applies after a reset (a label like `value`); only while a stored value applies. */
    overridden?: AgentSetting['value'];
    /** A stored value nothing uses: the agent is not registered or its kind has no such setting. It can only be reset. */
    ignored?: true;
    /** Of the agent's stored setting: what a change of it sends back. */
    revision?: string;
    updatedAt?: Date;
    /** `<kind>:<id>` of who set it. */
    updatedBy?: string;
};

/** `GET /agents/{name}/settings`, and the answer to a change. */
export type AgentSettingsView = {
    agent: string;
    /** `false`: only stored settings are left of it. */
    registered: boolean;
    data: AgentSettingView[];
};

/** One change of a `PATCH /agents/{name}/settings`. */
export type AgentSettingChangeBody = {
    /**
     * @minLength 1
     * @maxLength 64
     */
    name: string;
    /** `null` resets the setting to the code's value. */
    value: string | number | false | null;
    /**
     * The `revision` read; left out when the setting had none.
     *
     * @minLength 1
     * @maxLength 64
     */
    revision?: string;
};

/** `PATCH /agents/{name}/settings`: every change applies, or none. */
export type AgentSettingsBody = {
    /** @maxItems 32 */
    changes: AgentSettingChangeBody[];
};
