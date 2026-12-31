/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { HttpModels } from '@chamvi/http';
import { TypedToken } from 'eldin';
import type { StoredModelProviders } from './connection/index.ts';
import type { ModelProviders, ModelResolver, ModelSettings } from './types.ts';

/** What `/models` shows, built by the engine module for the http module (internal, not exported). */
export const HTTP_MODELS = new TypedToken<HttpModels>('chamvi.http-models');

/** What `/models` shows: every provider a model string can name, the declared ones first, and the configured default; never a value. */
export function describeModels(
    settings: ModelSettings,
    models: ModelProviders,
    resolver: ModelResolver,
    stored: StoredModelProviders,
): HttpModels {
    const declared = [
        ...Object.keys(models).map((name) => ({ name, source: 'code' as const })),
        ...Array.from(settings.providers.values())
            .filter(({ name }) => !Object.hasOwn(models, name))
            .map(({
                name, 
                type, 
                sources, 
            }) => {
                const problem = resolver.errors.get(name);

                return {
                    name,
                    type,
                    source: sources.type,
                    ...(problem !== undefined && { problem }),
                };
            }),
    ];

    return {
        providers: () => [...declared, ...stored.describe()],
        ...(settings.model && { default: settings.model }),
        refresh: async (ref) => resolver.refresh?.(ref),
    };
}
