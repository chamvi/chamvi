/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { describe, expect, it } from 'vitest';
import {
    AGENT_SETTING_DEFAULT,
    AGENT_SETTING_NAMES,
    AGENT_TIMEOUT_MAX_MS,
    AgentSettingName,
    isAgentName,
    isAgentSettingName,
    isAgentSettingValue,
} from '@chamvi/core-kit';

describe('agent settings', () => {
    it('the default is no agent name and holds the model only', () => {
        expect(isAgentName(AGENT_SETTING_DEFAULT)).toBe(false);
        expect(Object.values(AgentSettingName).filter((name) => isAgentSettingName(AGENT_SETTING_DEFAULT, name))).toEqual(['model']);
    });

    it('an agent takes the closed list of names', () => {
        expect(AGENT_SETTING_NAMES.model.toSorted()).toEqual(Object.values(AgentSettingName).toSorted());
        expect(AGENT_SETTING_NAMES.model.every((name) => isAgentSettingName('triager', name))).toBe(true);

        for (const name of ['instructions', 'toString', '', undefined, 1]) {
            expect(isAgentSettingName('triager', name)).toBe(false);
        }
    });

    it.each([
        '',
        'gpt-5',
        '/gpt-5',
        'openai/',
        'litellm/anthropic/',
        'p/a\0b',
        'p/\uD800',
        `p/${'m'.repeat(254)}`,
        5,
        false,
        undefined,
    ])('a model is not %j', (value) => {
        expect(isAgentSettingValue(AgentSettingName.MODEL, value)).toBe(false);
    });

    it.each(['openai/gpt-5', 'litellm/anthropic/claude-opus-5-6', `p/${'m'.repeat(253)}`])('a model is %j', (value) => {
        expect(isAgentSettingValue(AgentSettingName.MODEL, value)).toBe(true);
    });

    it('a limit is a positive safe integer; only the token and the concurrency limit can be lifted', () => {
        for (const name of AGENT_SETTING_NAMES.model.filter((entry) => entry !== AgentSettingName.MODEL)) {
            expect(isAgentSettingValue(name, 1)).toBe(true);

            for (const value of [0, -1, 1.5, NaN, 2 ** 53, '1', true, null, undefined]) {
                expect(isAgentSettingValue(name, value)).toBe(false);
            }

            expect(isAgentSettingValue(name, false)).toBe(name === 'maxTokens' || name === 'concurrencyMaxRuns');
        }

        expect(isAgentSettingValue(AgentSettingName.TIMEOUT_MS, AGENT_TIMEOUT_MAX_MS)).toBe(true);
        expect(isAgentSettingValue(AgentSettingName.TIMEOUT_MS, AGENT_TIMEOUT_MAX_MS + 1)).toBe(false);
    });
});
