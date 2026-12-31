/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { describe, expect, it } from 'vitest';
import { AgentSettingsValidator, ModelDefaultValidator } from '@chamvi/core-kit';
import { chars, verify } from '../../../utils/validator.ts';
import type { Row } from '../../../utils/validator.ts';

const refused = (title: string, change: unknown, path: PropertyKey[], message: string): Row => ({
    title,
    input: { changes: [change] },
    issues: [expect.objectContaining({ path: ['changes', 0, ...path], message })],
}) as Row;

describe('AgentSettingsValidator', () => {
    const changes = [
        {
            name: 'model', 
            value: 'a/b/c', 
            revision: 'r', 
        },
        { name: 'maxTokens', value: false },
        { name: 'maxSteps', value: null },
        { name: 'of-another-version', value: null },
    ];

    it.each<Row>([
        {
            title: 'accepts values and resets, a reset of any name', 
            input: { changes, other: 1 }, 
            output: { changes }, 
        },
        refused('refuses a value of an unknown name', { name: 'instructions', value: 'x' }, ['value'], 'is no value of the setting "instructions"'),
        refused('refuses an inherited name', { name: 'toString', value: 'x' }, ['value'], 'is no value of the setting "toString"'),
        refused('refuses a value the setting cannot hold', { name: 'maxSteps', value: 0 }, ['value'], 'is no value of the setting "maxSteps"'),
        refused('refuses true', { name: 'maxTokens', value: true }, ['value'], 'must be a string, a number, false or null'),
        refused('refuses a missing value', { name: 'maxTokens' }, ['value'], 'must be a string, a number, false or null'),
        refused('refuses a number as revision', {
            name: 'maxTokens', 
            value: 1, 
            revision: 1, 
        }, ['revision'], 'must be a string of 1 to 64 characters'),
    ])('$title', async (row) => {
        await verify(new AgentSettingsValidator(), row);
    });
});

describe('ModelDefaultValidator', () => {
    it.each<Row>([
        {
            title: 'accepts a model id with slashes', 
            input: { model: 'a/b/c' }, 
            output: { model: 'a/b/c' }, 
        },
        ...['gpt', '/m', 'a/', `a/${chars(254)}`, 1].map((model) => ({
            title: `refuses ${String(model).slice(0, 10)}`,
            input: { model },
            issues: [expect.objectContaining({ path: ['model'] })],
        }) as Row),
    ])('$title', async (row) => {
        await verify(new ModelDefaultValidator(), row);
    });
});
