/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    InvalidAgentDefinitionError,
    createDestinationGuard,
    createGuardedFetch,
    lookupHostAddresses,
    systemClock,
} from '@chamvi/core';
import { FetchTransport, createClient, isClient } from 'hapic';
import type { IClient } from 'hapic';
import { isObject } from 'smob';
import { WEB_FETCH_MAX_BYTES, WEB_TIMEOUT_MS } from '../request/constants.ts';
import { TIMER_MAX_MS } from './constants.ts';
import type { WebToolsOptions, WebToolsOptionsNormalized } from './types.ts';

function positiveInteger(value: unknown, name: string, fallback: number, max = Number.MAX_SAFE_INTEGER): number {
    if (value === undefined) {
        return fallback;
    }

    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > max) {
        throw new InvalidAgentDefinitionError(`webTools() ${name} must be an integer from 1 to ${max}.`);
    }

    return value;
}

/**
 * The default client: each request connects to the addresses checked for it
 * (no DNS rebinding), a proxy of the environment connects itself. A URL
 * `allowUrl` allows goes out unchecked, as `checkUrl()` lets it pass.
 */
function defaultClient({ lookup, allowUrl }: Pick<WebToolsOptionsNormalized, 'lookup' | 'allowUrl'>): IClient {
    const guarded = createGuardedFetch(fetch, createDestinationGuard({ lookup }), { proxyEnv: process.env });

    const send = (input: string, init?: RequestInit) => {
        const isAllowed = allowUrl?.(new URL(input)) === true;

        return isAllowed ? fetch(input, init) : guarded(input, init);
    };

    return createClient({ transport: new FetchTransport({ fetch: send }) });
}

/** The options checked, with their defaults (InvalidAgentDefinitionError). */
export function normalizeOptions(options: WebToolsOptions): WebToolsOptionsNormalized {
    if (!isObject(options)) {
        throw new InvalidAgentDefinitionError('webTools() options must be an object.');
    }

    if (options.client !== undefined && !isClient(options.client)) {
        throw new InvalidAgentDefinitionError('webTools() client must be a hapic client.');
    }

    for (const name of ['lookup', 'allowUrl'] as const) {
        if (options[name] !== undefined && typeof options[name] !== 'function') {
            throw new InvalidAgentDefinitionError(`webTools() ${name} must be a function.`);
        }
    }

    const clock = options.clock ?? systemClock;

    if (!isObject(clock) || typeof clock.now !== 'function' || typeof clock.setTimeout !== 'function') {
        throw new InvalidAgentDefinitionError('webTools() clock must have now() and setTimeout().');
    }

    const lookup = options.lookup ?? lookupHostAddresses;
    const { allowUrl } = options;

    return {
        client: options.client ?? defaultClient({ lookup, allowUrl }),
        lookup,
        allowUrl,
        maxBytes: positiveInteger(options.maxBytes, 'maxBytes', WEB_FETCH_MAX_BYTES),
        timeoutMs: positiveInteger(options.timeoutMs, 'timeoutMs', WEB_TIMEOUT_MS, TIMER_MAX_MS),
        clock,
    };
}
