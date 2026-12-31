/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { DestinationRefusedError, InvalidAgentDefinitionError, createGuardedFetch } from '@chamvi/core';
import type { ConnectionTypeDefinition, ConnectionValues } from '@chamvi/core';
import { PROVIDER_TYPES } from '../constants.ts';
import { assertBaseUrl, isProviderType } from '../helpers/index.ts';
import type { ModelProviderInput, ProviderType } from '../types.ts';
import { MODEL_PROVIDER_CONNECTION_TYPE } from './constants.ts';
import type { DestinationGuardSource } from './types.ts';
import { verifyModelProvider } from './verify.ts';

/**
 * The requests of a stored provider: through the guard, and no redirect is
 * followed, since the key's header (`x-api-key`) would go along to any host.
 */
function createStoredFetch(guardOf: DestinationGuardSource): typeof fetch {
    return (input, init) => {
        const guard = guardOf();

        return (guard ? createGuardedFetch(fetch, guard) : fetch)(input, { ...init, redirect: 'manual' });
    };
}

/** The provider the stored values describe; an InvalidAgentDefinitionError refuses them, never naming a value. */
export function toModelProviderInput(
    name: string,
    values: ConnectionValues,
    guardOf: DestinationGuardSource,
): ModelProviderInput {
    const { type } = values;
    const apiKey = values.apiKey as string | undefined;
    const baseURL = values.baseUrl as string | undefined;

    if (!isProviderType(type)) {
        throw new InvalidAgentDefinitionError(`The type must be one of ${Object.keys(PROVIDER_TYPES).join(', ')}.`);
    }

    if (baseURL !== undefined) {
        assertBaseUrl(baseURL, 'The base URL');

        if (new URL(baseURL).protocol === 'http:' && guardOf()) {
            throw new InvalidAgentDefinitionError(new DestinationRefusedError('cleartext').message);
        }
    }


    return {
        name,
        type,
        ...(apiKey !== undefined && { apiKey }),
        ...(baseURL !== undefined && { baseURL }),
        // the public URL of the type needs no guard
        fetch: createStoredFetch(baseURL === undefined ? () => undefined : guardOf),
    };
}

/** The connection type of a model provider: its account id is the part of a model string before the first `/`. */
export function modelProviderDefinition(guardOf: DestinationGuardSource): ConnectionTypeDefinition {
    const types = Object.keys(PROVIDER_TYPES) as ProviderType[];

    return {
        type: MODEL_PROVIDER_CONNECTION_TYPE,
        label: 'Model provider',
        multiple: true,
        fields: [
            {
                key: 'type',
                label: 'Type',
                kind: 'select',
                options: types,
                required: true,
                bindsSecrets: true,
            },
            {
                key: 'apiKey',
                label: 'API key',
                kind: 'secret',
                requiredWhen: { field: 'type', in: types.filter((type) => PROVIDER_TYPES[type].keyRequired) },
            },
            {
                key: 'baseUrl',
                label: 'Base URL',
                kind: 'string',
                requiredWhen: { field: 'type', in: types.filter((type) => PROVIDER_TYPES[type].defaultBaseURL === '') },
                description: 'Default the public URL of the type.',
                bindsSecrets: true,
            },
        ],
        test: (values, signal) => verifyModelProvider(toModelProviderInput('test', values, guardOf), signal),
    };
}
