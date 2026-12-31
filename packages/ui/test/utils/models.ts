/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { AgentSettingsWire, AgentWire, ModelsWire } from '@chamvi/http-kit';

/** A model agent as `GET /agents` lists it. */
export function modelAgent(name: string, model?: AgentWire['model']): AgentWire {
    return {
        name,
        kind: 'model',
        channels: [{ channel: 'http', id: 'http' }],
        budget: { maxSteps: 20, timeoutMs: 900_000 },
        state: [],
        private: false,
        ...(model && { model }),
    };
}

export const TRIAGER = modelAgent('triager', { ref: 'team/large', source: 'setting' });
export const SCRIBE = modelAgent('scribe', { ref: 'anthropic/claude', source: 'default' });

/** `GET /models`: a declared and a stored provider, the default from `MODEL`, an agent the app does not register. */
export const MODELS: ModelsWire = {
    providers: [
        {
            name: 'anthropic', 
            type: 'anthropic', 
            source: 'implicit', 
        },
        {
            name: 'team', 
            type: 'openai-compatible', 
            source: 'store', 
        },
    ],
    default: { model: 'anthropic/claude', source: 'env' },
    agents: [
        {
            agent: 'triager',
            registered: true,
            model: 'team/large',
            revision: 'r1',
        },
        { agent: 'retired', registered: false },
    ],
};

/** `GET /agents/triager/settings`: an own model, the rest from the code or the framework. */
export const SETTINGS: AgentSettingsWire = {
    agent: 'triager',
    registered: true,
    data: [
        {
            name: 'model',
            value: 'team/large',
            source: 'setting',
            overridden: 'anthropic/claude',
            revision: 'r1',
        },
        {
            name: 'maxSteps', 
            value: 20, 
            source: 'code', 
        },
        {
            name: 'maxTokens', 
            value: false, 
            source: 'default', 
        },
        {
            name: 'timeoutMs', 
            value: 100_000, 
            source: 'code', 
        },
        {
            name: 'concurrencyMaxRuns', 
            value: false, 
            source: 'default', 
        },
    ],
};
