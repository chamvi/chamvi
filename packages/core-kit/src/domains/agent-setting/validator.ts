/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { createValidator } from '@validup/zod';
import { Container } from 'validup';
import { z } from 'zod';
import {
    arraySchema,
    objectSchema,
    reportInvalid,
    stringSchema,
} from '../../helpers/schemas/index.ts';
import {
    AGENT_SETTING_CHANGES_MAX,
    AGENT_SETTING_NAME_MAX_LENGTH,
    AGENT_SETTING_REVISION_MAX_LENGTH,
    AgentSettingName,
} from './constants.ts';
import { isAgentSettingValue } from './helpers.ts';
import type { AgentSettingChangeBody, AgentSettingsBody } from './types.ts';

/** A value a stored setting can have at all; which one its name takes is checked with the name. */
function settingValueSchema() {
    return z.custom<AgentSettingChangeBody['value']>().check((ctx) => {
        const { value } = ctx;

        if (value !== null && value !== false && typeof value !== 'string' && typeof value !== 'number') {
            reportInvalid(ctx, 'must be a string, a number, false or null');
        }
    }).meta({ anyOf: [{ type: 'string' }, { type: 'number' }, { type: 'boolean', enum: [false] }, { type: 'null' }] });
}

function changeSchema() {
    return objectSchema({
        name: stringSchema({ min: 1, max: AGENT_SETTING_NAME_MAX_LENGTH }),
        value: settingValueSchema(),
        revision: stringSchema({ min: 1, max: AGENT_SETTING_REVISION_MAX_LENGTH }).optional(),
    });
}

/** A change of agent settings (`PATCH /agents/{name}/settings`); a reset takes any name. */
export class AgentSettingsValidator extends Container<AgentSettingsBody> {
    protected override initialize() {
        super.initialize();

        this.mount('changes', createValidator(arraySchema(changeSchema(), { max: AGENT_SETTING_CHANGES_MAX, noun: 'changes' }).check((ctx) => {
            for (const [index, { name, value }] of ctx.value.entries()) {
                const known = Object.values(AgentSettingName).find((entry) => entry === name);

                if (value !== null && (known === undefined || !isAgentSettingValue(known, value))) {
                    ctx.issues.push({
                        code: 'custom',
                        input: value,
                        path: [index, 'value'],
                        message: `is no value of the setting "${name}"`,
                    });
                }
            }
        })));
    }
}
