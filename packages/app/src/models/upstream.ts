/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { InvalidAgentDefinitionError } from '@chamvi/core';
import type { ModelUpstream, ModelUpstreamResolver } from '@chamvi/core';
import {
    createRedactingFetch,
    providerBaseURL,
    providerKeyHeaders,
    providerSecretsOf,
} from './helpers/index.ts';
import type {
    IStoredModelProviders,
    ModelProviderInput,
    ModelProviders,
    ModelSettings,
} from './types.ts';

function toModelUpstream(provider: ModelProviderInput): ModelUpstream {
    const baseURL = providerBaseURL(provider);
    const send = createRedactingFetch(provider.fetch, [...providerSecretsOf(provider), baseURL, new URL(baseURL).host]);

    return {
        type: provider.type,
        send: (path, init) => {
            const headers = new Headers(init.headers);

            for (const [name, value] of Object.entries({ ...providerKeyHeaders(provider.type, provider.apiKey), ...provider.headers })) {
                headers.set(name, value);
            }

            // a followed redirect would carry the key to any host
            return send(`${baseURL}${path}`, {
                ...init, 
                headers, 
                redirect: 'manual', 
            });
        },
    };
}

/** The upstreams of the declared and the stored providers, found as the model resolver finds them (`AppToken.MODEL_UPSTREAM`). */
export function createModelUpstreamResolver(
    settings: ModelSettings,
    models: ModelProviders,
    stored: IStoredModelProviders,
): ModelUpstreamResolver {
    return async (name) => {
        if (Object.hasOwn(models, name)) {
            throw new InvalidAgentDefinitionError(`The provider "${name}" is given as an object in code, so its key cannot be added to a request: declare it in providers, chamvi.json or env, or store it.`);
        }

        const declared = settings.providers.get(name);

        if (declared) {
            return toModelUpstream(declared);
        }

        if (!stored.inputOf(name)) {
            // another replica may have stored it since
            await stored.refresh();
        }

        const input = stored.inputOf(name);

        if (!input) {
            const problem = stored.problemOf(name);

            throw new InvalidAgentDefinitionError(problem === undefined ?
                `The provider "${name}" is not configured.` :
                `The stored provider "${name}" cannot be used: ${problem}`);
        }

        return toModelUpstream(input);
    };
}
