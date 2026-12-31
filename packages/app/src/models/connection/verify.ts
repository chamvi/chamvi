/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ChamviError, isChamviError } from '@chamvi/errors';
import { PROVIDER_TYPES } from '../constants.ts';
import type { ModelProviderInput, ProviderType } from '../types.ts';
import { MODEL_PROVIDER_REQUEST_ERROR_CODE } from './constants.ts';

function failure(message: string): ChamviError {
    return new ChamviError({ message, code: MODEL_PROVIDER_REQUEST_ERROR_CODE });
}

/** The test's answer for a provider without a request that proves its key. */
export function untestableProvider(subject: string): ChamviError {
    return failure(`${subject} cannot be tested.`);
}

/** The headers a provider type sends its key in; undefined for one without a model list behind its key. */
function keyHeadersOf(type: ProviderType, apiKey: string | undefined): Record<string, string> | undefined {
    switch (type) {
        case 'gateway':
            // its model list is public: it says nothing about the key
            return undefined;
        case 'anthropic':
            return { 'x-api-key': apiKey ?? '', 'anthropic-version': '2023-06-01' };
        case 'google':
            return { 'x-goog-api-key': apiKey ?? '' };
        default:
            return apiKey === undefined ? {} : { authorization: `Bearer ${apiKey}` };
    }
}

/**
 * Asks the provider for its model list, which costs no tokens. Bounded by
 * `signal`; every failure is a fixed sentence with the status at most, never
 * the provider's text, a refused destination its DestinationRefusedError.
 */
export async function verifyModelProvider(provider: ModelProviderInput, signal: AbortSignal): Promise<void> {
    const { type, apiKey } = provider;
    const headers = keyHeadersOf(type, apiKey);

    if (!headers) {
        throw untestableProvider(`A provider of the type ${type}`);
    }

    const baseURL = (provider.baseURL ?? PROVIDER_TYPES[type].defaultBaseURL).replace(/\/+$/, '');
    let response: Response;

    try {
        response = await (provider.fetch ?? fetch)(`${baseURL}/models`, {
            headers, 
            signal, 
            redirect: 'manual', 
        });
        await response.body?.cancel();
    } catch (error) {
        signal.throwIfAborted();

        throw isChamviError(error) ? error : failure('The provider cannot be reached.');
    }

    if (response.status === 401 || response.status === 403) {
        throw failure(`The provider refused the API key (${response.status}).`);
    }

    if (!response.ok) {
        throw failure(`The provider answered ${response.status} to the request for its model list.`);
    }
}
