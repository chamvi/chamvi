/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { AgentSettingName } from '@chamvi/core-kit';
import { ApiError } from '@chamvi/http-kit';
import { Container } from 'validup';
import { describe, expect, it } from 'vitest';
import { isSettingConflict, modelIssueOf, settingDraft } from '../../../../../app/agents/settings/helpers.ts';
import type { SettingWire } from '../../../../../app/agents/settings/types.ts';
import { isSettingDraft } from '../../../../../app/agents/settings/validators.ts';

async function parse(name: AgentSettingName, draft: string) {
    const container = new Container<{ value: unknown }>();

    container.mount('value', isSettingDraft(name, 'no model'));

    const result = await container.safeRun({ value: draft });

    return result.success ? result.data.value : result.error.issues.map((issue) => issue.code);
}

describe('settingDraft', () => {
    it.each<[string, SettingWire['value'], string]>([
        ['model', 'team/large', 'team/large'],
        ['maxSteps', 20, '20'],
        ['maxTokens', false, ''],
        ['timeoutMs', 900_000, '15'],
        ['timeoutMs', 90_000, '1.5'],
        ['timeoutMs', 100_000, '1.667'],
        ['concurrencyMaxRuns', undefined, ''],
    ])('%s %j reads %j', (name, value, draft) => {
        expect(settingDraft({
            name,
            source: 'code',
            ...(value !== undefined && { value }),
        })).toBe(draft);
    });

    it('leaves the label of a model object out: it is no string to save', () => {
        expect(settingDraft({
            name: 'model',
            value: 'anthropic.messages/claude',
            object: true,
            source: 'code',
        })).toBe('');
    });
});

describe('isSettingDraft', () => {
    it.each([
        [AgentSettingName.MODEL, ' team/small ', 'team/small'],
        [AgentSettingName.MODEL, 'small', ['model']],
        [AgentSettingName.MAX_STEPS, '12', 12],
        [AgentSettingName.MAX_STEPS, '', ['required']],
        [AgentSettingName.MAX_STEPS, '0', ['min_value']],
        [AgentSettingName.MAX_STEPS, '1.5', ['integer']],
        [AgentSettingName.MAX_STEPS, '1e3', ['integer']],
        [AgentSettingName.MAX_STEPS, '99999999999999999999', ['integer']],
        [AgentSettingName.MAX_TOKENS, ' ', false],
        [AgentSettingName.MAX_TOKENS, '0', ['min_value']],
        [AgentSettingName.CONCURRENCY_MAX_RUNS, '', false],
        [AgentSettingName.TIMEOUT_MS, '', ['required']],
        [AgentSettingName.TIMEOUT_MS, '15', 900_000],
        [AgentSettingName.TIMEOUT_MS, '1.667', 100_000],
        [AgentSettingName.TIMEOUT_MS, '0', ['min_value']],
        [AgentSettingName.TIMEOUT_MS, 'soon', ['numeric']],
        [AgentSettingName.TIMEOUT_MS, '99999', ['max_value']],
    ])('%s %j gives %j', async (name, draft, expected) => {
        expect(await parse(name, draft)).toEqual(expected);
    });
});

describe('refusals of a save', () => {
    it('tells a changed setting from another conflict, and a refused model from other errors', () => {
        expect(isSettingConflict(new ApiError(409, 'agent_setting_changed', 'changed'))).toBe(true);
        expect(isSettingConflict(new ApiError(409, 'conflict', 'no such setting'))).toBe(false);
        expect(modelIssueOf(new ApiError(400, 'bad_request', 'no provider'))).toMatchObject({ path: ['model'], message: 'no provider' });
        expect(modelIssueOf(new ApiError(400, 'validation_error', 'x'))).toBeUndefined();
    });
});
