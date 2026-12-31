/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { isAgentSettingName, isAgentSettingValue } from '@chamvi/core-kit';
import type { AgentSetting, AgentSettingRecord } from '@chamvi/core-kit';

/** The setting without its storage id, copied; undefined for a name or value this version does not know. */
export function readAgentSetting(record: AgentSettingRecord): AgentSetting | undefined {
    if (!isAgentSettingName(record.agent, record.name) || !isAgentSettingValue(record.name, record.value)) {
        return undefined;
    }

    return {
        agent: record.agent,
        name: record.name,
        value: record.value,
        revision: record.revision,
        updatedAt: new Date(record.updatedAt.getTime()),
        ...(record.updatedBy !== undefined && { updatedBy: record.updatedBy }),
    };
}
