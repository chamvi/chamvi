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
import type { IDestinationGuard } from '@chamvi/core';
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

/** Whether NO_PROXY keeps `host` off the proxy: an entry is the host itself, or the ending it starts with a dot for. */
function isProxyBypassed(host: string, env: NodeJS.ProcessEnv): boolean {
    return (env.no_proxy || env.NO_PROXY || '')
        .split(',')
        .some((entry) => entry === host || (entry.startsWith('.') && host.endsWith(entry.slice(1))));
}

/**
 * The proxy variables for a request to `host`, chosen as hapic's own proxy
 * is: one proxy for http and https pages alike, whichever variable names it
 * (Node picks per scheme, so an https page would pass by a lone HTTP_PROXY),
 * and none for a host NO_PROXY lists.
 */
function proxyEnvOf(host: string, env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
    const value = env.https_proxy || env.http_proxy || env.HTTPS_PROXY || env.HTTP_PROXY;

    if (!value) {
        return {};
    }

    // hapic refused a value that is no http(s) URL before this
    const { href } = new URL(value);

    return isProxyBypassed(host, env) ? {} : { HTTP_PROXY: href, HTTPS_PROXY: href };
}

/**
 * The default client: each request connects to the addresses checked for it
 * (no DNS rebinding), a proxy of the environment connects itself. A URL
 * `allowUrl` allows goes out unchecked, as `checkUrl()` lets it pass, through
 * the same proxy.
 */
function defaultClient({ lookup, allowUrl }: Pick<WebToolsOptionsNormalized, 'lookup' | 'allowUrl'>): IClient {
    const guard = createDestinationGuard({ lookup });
    const inner = fetch;

    const send = async (input: string, init?: RequestInit) => {
        const url = new URL(input);
        const proxyEnv = proxyEnvOf(url.hostname, process.env);

        if (allowUrl?.(url) !== true) {
            return createGuardedFetch(inner, guard, { proxyEnv })(input, init);
        }

        if (proxyEnv.HTTP_PROXY) {
            // the proxy resolves the name: the address answered here is never connected to
            const unchecked: IDestinationGuard = { assertHost: async (host) => [host], assertUrl: async () => [url.hostname] };

            return createGuardedFetch(inner, unchecked, { proxyEnv })(input, init);
        }

        // hapic adds a dispatcher for the proxy variables, which Node's fetch refuses
        return inner(input, { ...init, dispatcher: undefined } as RequestInit);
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
