/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    AGENT_SETTING_DEFAULT,
    AGENT_TIMEOUT_MAX_MS,
    AgentSettingName,
    MODEL_STRING_MAX_LENGTH,
} from './constants.ts';
import type { AgentSetting } from './types.ts';

/**
 * Whether `value` is a model string a setting can hold:
 * `<provider>/<model id>` (the id may contain further slashes), at most
 * `MODEL_STRING_MAX_LENGTH` characters of well-formed text without NUL.
 */
export function isModelString(value: unknown): value is string {
    return typeof value === 'string' &&
        value.length <= MODEL_STRING_MAX_LENGTH &&
        value.indexOf('/') > 0 &&
        !value.endsWith('/') &&
        !value.includes('\0') &&
        // not isWellFormed(): the dashboard polyfills only this one
        value.toWellFormed() === value;
}

function isPositiveInteger(value: unknown): value is number {
    return Number.isSafeInteger(value) && (value as number) > 0;
}

const IS_VALUE: Record<AgentSettingName, (value: unknown) => boolean> = {
    [AgentSettingName.MODEL]: isModelString,
    [AgentSettingName.MAX_STEPS]: isPositiveInteger,
    [AgentSettingName.MAX_TOKENS]: (value) => value === false || isPositiveInteger(value),
    [AgentSettingName.TIMEOUT_MS]: (value) => isPositiveInteger(value) && value <= AGENT_TIMEOUT_MAX_MS,
    [AgentSettingName.CONCURRENCY_MAX_RUNS]: (value) => value === false || isPositiveInteger(value),
};

/** Whether `agent` (an agent name or `AGENT_SETTING_DEFAULT`, which holds the model only) can have a setting `name`. */
export function isAgentSettingName(agent: string, name: unknown): name is AgentSettingName {
    return agent === AGENT_SETTING_DEFAULT ?
        name === AgentSettingName.MODEL :
        typeof name === 'string' && Object.hasOwn(IS_VALUE, name);
}

/** Whether the setting `name` can hold `value`. */
export function isAgentSettingValue(name: AgentSettingName, value: unknown): value is AgentSetting['value'] {
    return IS_VALUE[name](value);
}
