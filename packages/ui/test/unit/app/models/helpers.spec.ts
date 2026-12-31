/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ModelsWire } from '@chamvi/http-kit';
import { describe, expect, it } from 'vitest';
import {
    joinModel,
    providerIssue,
    providerUsers,
    splitModel,
} from '../../../../app/models/helpers.ts';
import {
    MODELS,
    SCRIBE,
    TRIAGER,
    modelAgent,
} from '../../../utils/models.ts';

const PROVIDERS: ModelsWire['providers'] = [
    { name: 'anthropic', source: 'implicit' },
    { name: 'team', source: 'env' },
    {
        name: 'team',
        source: 'store',
        problem: 'declared in the environment',
    },
    {
        name: 'broken',
        source: 'store',
        problem: 'The API key is missing',
    },
];

describe('model strings', () => {
    it.each([
        ['team/large', 'team', 'large'],
        ['router/meta/llama', 'router', 'meta/llama'],
        ['', '', ''],
        ['/large', '', 'large'],
        ['team/', 'team', ''],
    ])('splits %j at the first slash and joins it back', (model, provider, id) => {
        expect(splitModel(model)).toEqual({ provider, id });
        expect(joinModel(provider, id)).toBe(model);
    });
});

describe('providerIssue', () => {
    it('accepts a provider with a usable entry, also when a stored one of its name is not used', () => {
        expect(providerIssue('anthropic/claude', PROVIDERS)).toBeUndefined();
        expect(providerIssue('team/large', PROVIDERS)).toBeUndefined();
        expect(providerIssue(undefined, PROVIDERS)).toBeUndefined();
    });

    it('names a missing provider and one with a problem', () => {
        expect(providerIssue('gone/x', PROVIDERS)).toEqual({ name: 'gone' });
        expect(providerIssue('broken/x', PROVIDERS)).toEqual({ name: 'broken', problem: 'The API key is missing' });
    });

    it('calls no provider missing for a label: a model object in code needs none', () => {
        expect(providerIssue('gone/x', PROVIDERS, true)).toBeUndefined();
    });
});

describe('providerUsers', () => {
    const agents = [TRIAGER, SCRIBE, modelAgent('plain')];

    it('names the agents whose new runs use the provider, and the default model', () => {
        expect(providerUsers('team', agents, MODELS)).toEqual({ agents: ['triager'], isDefault: false });

        const stored: ModelsWire = { ...MODELS, providers: [{ name: 'anthropic', source: 'store' }] };

        expect(providerUsers('anthropic', agents, stored)).toEqual({ agents: ['scribe'], isDefault: true });
    });

    it('names nobody while a declared provider of the name is used instead', () => {
        expect(providerUsers('team', agents, { ...MODELS, providers: PROVIDERS })).toEqual({ agents: [], isDefault: false });
    });
});
