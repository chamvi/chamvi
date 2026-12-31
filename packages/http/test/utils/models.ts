/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    InvalidAgentDefinitionError,
    defineModelAgent,
    defineRemoteAgent,
    defineSimpleAgent,
} from '@chamvi/core';
import type { IModelResolver, IPeerResolver } from '@chamvi/core';
import { ControllableClock, createTestEngine } from '@chamvi/test-kit';
import type { HttpModels } from '@chamvi/http';
import { createTestApp, testChannels } from './app.ts';
import type { TestAppOverrides } from './app.ts';
import { textModel } from './model.ts';

/** Resolves models of the providers in `known`; a `refresh()` adds those in `stored`. */
export function modelResolver() {
    const known = new Set(['team']);
    const stored = new Set<string>();
    const providerOf = (ref: string) => ref.slice(0, ref.indexOf('/'));
    const check = (ref: string) => {
        if (!known.has(providerOf(ref))) {
            throw new InvalidAgentDefinitionError(`The model "${ref}" uses provider "${providerOf(ref)}", which is not configured.`);
        }
    };
    const resolver: IModelResolver = {
        check,
        resolve: (ref) => {
            check(ref);

            return textModel(`from ${ref}`);
        },
        refresh: async () => {
            for (const name of stored) {
                known.add(name);
            }
        },
    };

    return { resolver, stored };
}

/** `ops` (model), `vault` (private, a model object), `fan` (simple), `far` (remote) on the default `team/default`. */
export function createModelTestApp(overrides: TestAppOverrides & { models?: HttpModels } = {}) {
    const clock = new ControllableClock(new Date(1_000_000));
    const { resolver, stored } = modelResolver();
    const engine = createTestEngine({
        clock,
        channels: testChannels(),
        model: 'team/default',
        models: resolver,
        peers: {
            names: () => ['dev'], 
            has: () => true,
            recognize: () => undefined,
            settings: () => ({}), 
        } as unknown as IPeerResolver,
        agents: [
            defineModelAgent({
                name: 'ops',
                instructions: 'Ops.',
                budget: { maxSteps: 5 },
                concurrencyMaxRuns: 2,
            }),
            defineModelAgent({
                name: 'vault',
                model: textModel(),
                instructions: 'Vault.',
                private: true,
            }),
            defineSimpleAgent({ name: 'fan', run: () => 'ok' }),
            defineRemoteAgent({
                name: 'far',
                peer: 'dev',
                agent: 'coder',
            }),
        ],
    });

    return {
        ...createTestApp({
            engine,
            models: {
                providers: () => [
                    {
                        name: 'team',
                        type: 'openai-compatible',
                        source: 'env',
                    },
                ],
                default: { ref: 'team/default', source: 'env' },
                refresh: (ref) => resolver.refresh!(ref),
            },
            ...overrides,
        }),
        settings: engine.agentSettingService!,
        stored,
    };
}
