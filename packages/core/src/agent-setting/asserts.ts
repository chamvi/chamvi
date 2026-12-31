/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    AGENT_NAME_PATTERN,
    AGENT_SETTING_DEFAULT,
    isAgentName,
    isAgentSettingName,
    isAgentSettingValue,
} from '@chamvi/core-kit';
import { ValidationError } from '@chamvi/errors';
import type { AgentSettingChange } from './types.ts';

/**
 * A ValidationError unless every change names a setting `agent` can have,
 * once, with a value it can hold. A reset (`null`) takes any name, so a row
 * another version stored can be removed.
 */
export function assertAgentSettingChanges(agent: unknown, changes: readonly AgentSettingChange[]): asserts agent is string {
    if (agent !== AGENT_SETTING_DEFAULT && !isAgentName(agent)) {
        throw new ValidationError(`A setting is of "${AGENT_SETTING_DEFAULT}" or an agent name (${AGENT_NAME_PATTERN}).`);
    }

    const names = new Set<string>();

    for (const { name, value } of changes) {
        if (value !== null) {
            if (!isAgentSettingName(agent, name)) {
                throw new ValidationError(`"${agent}" has no setting "${String(name)}".`);
            }

            if (!isAgentSettingValue(name, value)) {
                throw new ValidationError(`The setting "${name}" cannot hold this value.`);
            }
        }

        if (names.has(name)) {
            throw new ValidationError(`The setting "${name}" is changed twice.`);
        }

        names.add(name);
    }
}
