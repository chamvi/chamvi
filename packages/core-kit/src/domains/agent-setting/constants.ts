/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

/** The agent of an app-wide default setting; no agent can have this name. */
export const AGENT_SETTING_DEFAULT = '*';

/** What an operator can set of an agent. */
export enum AgentSettingName {
    MODEL = 'model',
    MAX_STEPS = 'maxSteps',
    MAX_TOKENS = 'maxTokens',
    TIMEOUT_MS = 'timeoutMs',
    CONCURRENCY_MAX_RUNS = 'concurrencyMaxRuns',
}

/** The settings each kind of agent has. */
export const AGENT_SETTING_NAMES: Record<'model' | 'simple' | 'remote', readonly AgentSettingName[]> = {
    model: [
        AgentSettingName.MODEL,
        AgentSettingName.MAX_STEPS,
        AgentSettingName.MAX_TOKENS,
        AgentSettingName.TIMEOUT_MS,
        AgentSettingName.CONCURRENCY_MAX_RUNS,
    ],
    simple: [AgentSettingName.TIMEOUT_MS, AgentSettingName.CONCURRENCY_MAX_RUNS],
    remote: [AgentSettingName.CONCURRENCY_MAX_RUNS],
};

/** Changes one save takes. */
export const AGENT_SETTING_CHANGES_MAX = 32;

/** The longest setting name a reset takes: another version may have stored names this one does not know. */
export const AGENT_SETTING_NAME_MAX_LENGTH = 64;

/** The longest revision a change sends back. */
export const AGENT_SETTING_REVISION_MAX_LENGTH = 64;

/** The longest model string a setting holds. */
export const MODEL_STRING_MAX_LENGTH = 255;

/** The longest `timeoutMs` a setting holds: a JavaScript timer set above it fires at once. */
export const AGENT_TIMEOUT_MAX_MS = 2_147_483_647;
