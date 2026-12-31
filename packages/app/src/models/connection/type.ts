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
import { CUSTOM_PROVIDER_TYPE, MODEL_PROVIDER_CONNECTION_TYPE } from './constants.ts';
import type { DestinationGuardSource } from './types.ts';
import { untestableProvider, verifyModelProvider } from './verify.ts';

/** What a request header can carry; the error of `fetch` for anything else quotes the value. */
const HEADER_VALUE_PATTERN = /^[\x21-\x7E]+$/;

/** The fields a provider of the stored type needs beside its type. */
function missingProviderFields({
    type, 
    apiKey, 
    baseUrl, 
}: ConnectionValues): string[] {
    return [
        ...(isProviderType(type) && PROVIDER_TYPES[type].keyRequired && apiKey === undefined ? ['apiKey'] : []),
        ...(type === 'openai-compatible' && baseUrl === undefined ? ['baseUrl'] : []),
    ];
}

/**
 * Requests to a base URL the store set: through the guard, and no redirect is
 * followed, since the key's header (`x-api-key`) would go along to any host.
 */
function createStoredFetch(guardOf: DestinationGuardSource): typeof fetch {
    return (input, init) => {
        const guard = guardOf();

        return (guard ? createGuardedFetch(fetch, guard) : fetch)(input, { ...init, redirect: 'manual' });
    };
}

/** The provider the values describe; an InvalidAgentDefinitionError refuses them, never naming a value. */
export function toModelProviderInput(
    name: string,
    values: ConnectionValues,
    stored: readonly string[],
    guardOf: DestinationGuardSource,
): ModelProviderInput {
    const { type } = values;
    const apiKey = values.apiKey as string | undefined;
    const baseURL = values.baseUrl as string | undefined;

    if (!isProviderType(type)) {
        throw new InvalidAgentDefinitionError(`The type must be one of ${Object.keys(PROVIDER_TYPES).join(', ')}.`);
    }

    if (apiKey !== undefined && !HEADER_VALUE_PATTERN.test(apiKey)) {
        throw new InvalidAgentDefinitionError('The API key holds a character no request header can carry.');
    }

    if (baseURL !== undefined) {
        assertBaseUrl(baseURL, 'The base URL');
    }

    const isStoredUrl = baseURL !== undefined && stored.includes('baseUrl');

    if (isStoredUrl && new URL(baseURL).protocol === 'http:' && guardOf()) {
        throw new InvalidAgentDefinitionError(new DestinationRefusedError('cleartext').message);
    }

    return {
        name,
        type,
        ...(apiKey !== undefined && { apiKey }),
        ...(baseURL !== undefined && { baseURL }),
        ...(isStoredUrl && { fetch: createStoredFetch(guardOf) }),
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
                description: `Optional for ${types.filter((type) => !PROVIDER_TYPES[type].keyRequired).join(', ')} only.`,
            },
            {
                key: 'baseUrl',
                label: 'Base URL',
                kind: 'string',
                description: 'Default the public URL of the type; openai-compatible needs one.',
                bindsSecrets: true,
            },
        ],
        missing: missingProviderFields,
        test: async (values, signal, context) => {
            if (values.type === CUSTOM_PROVIDER_TYPE) {
                throw untestableProvider('A provider given as an object');
            }

            // without a context nothing says where the values come from: all of them are checked
            await verifyModelProvider(toModelProviderInput('test', values, context?.stored ?? Object.keys(values), guardOf), signal);
        },
    };
}
