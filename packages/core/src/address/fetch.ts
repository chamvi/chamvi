/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { DestinationRefusedError } from '../errors/index.ts';
import {
    CREDENTIAL_HEADERS,
    DESTINATION_MAX_REDIRECTS,
    REDIRECT_STATUSES,
    REQUEST_BODY_HEADERS,
} from './constants.ts';
import { createPinnedFetch, readRequestBody } from './pinned.ts';
import type { GuardedFetchOptions, IDestinationGuard } from './types.ts';

type FetchInput = Parameters<typeof fetch>[0];

/** Node's `fetch`, taken at load: a `fetch` a test or an app puts in its place later is a transport of its own. */
const nodeFetch = fetch;

function headersWithout(headers: RequestInit['headers'], names: readonly string[]): Headers {
    const rest = new Headers(headers);

    for (const name of names) {
        rest.delete(name);
    }

    return rest;
}

/** The parts of a Request as an init (`init` wins), its body buffered so a redirect can send it again. */
async function requestInitOf(request: Request, init: RequestInit | undefined, signal: AbortSignal): Promise<RequestInit> {
    const isBodySet = init?.body !== undefined && init.body !== null;
    const body = isBodySet ? undefined : await readRequestBody(request, signal);

    return {
        method: request.method,
        headers: request.headers,
        signal: request.signal,
        ...(body && { body }),
        ...init,
    };
}

/** The target of a redirect response; undefined for any other response. */
function redirectTargetOf(response: Response, from: URL, options: GuardedFetchOptions): URL | undefined {
    const location = response.headers.get('location');

    if (!REDIRECT_STATUSES.includes(response.status) || location === null) {
        return undefined;
    }

    const target = URL.parse(location, from);

    const isHttp = target?.protocol === 'http:' || target?.protocol === 'https:';

    if (!target || !isHttp || target.username || target.password) {
        throw new DestinationRefusedError('redirect');
    }

    if (options.refuseCleartextRedirects && from.protocol === 'https:' && target.protocol === 'http:') {
        throw new DestinationRefusedError('cleartext');
    }

    return target;
}

/** The request a redirect asks for, by the rules of fetch: the method it turns into, and no credentials for another origin. */
function redirectInitOf(init: RequestInit, status: number, isSameOrigin: boolean): RequestInit {
    const method = (init.method ?? 'GET').toUpperCase();
    const isGet = status === 303 ?
        method !== 'GET' && method !== 'HEAD' :
        (status === 301 || status === 302) && method === 'POST';
    const dropped = [...(isGet ? REQUEST_BODY_HEADERS : []), ...(isSameOrigin ? [] : CREDENTIAL_HEADERS)];

    return {
        ...init,
        ...(isGet && { method: 'GET', body: undefined }),
        headers: headersWithout(init.headers, dropped),
    };
}

/**
 * `inner` with `guard` asked before every request, also before each redirect
 * hop: redirects are followed by hand (at most `DESTINATION_MAX_REDIRECTS`),
 * without credentials once the origin changes. A caller that handles
 * redirects itself (`redirect` `manual` or `error`) gets the answer as it is.
 *
 * With Node's global `fetch` as `inner`, each hop connects to the addresses
 * the guard just checked (no second resolution, so no DNS rebinding) under
 * the original host name. Any other `inner` is called as given: it resolves
 * the name itself, so pass the global `fetch` unwrapped and wrap the result.
 */
export function createGuardedFetch(inner: typeof fetch, guard: IDestinationGuard, options: GuardedFetchOptions = {}): typeof fetch {
    const checkedFetch = async (url: string | URL, signal: AbortSignal): Promise<typeof fetch> => {
        const addresses = await guard.assertUrl(url, signal);

        return inner === nodeFetch ? createPinnedFetch(addresses, options) : inner;
    };

    return async (input: FetchInput, init?: RequestInit): Promise<Response> => {
        const request = typeof input === 'string' || input instanceof URL ? undefined : input;
        const target = request ? request.url : String(input);
        const signal = (init?.signal === undefined ? request?.signal : init.signal) ?? new AbortController().signal;
        const redirect = init?.redirect ?? request?.redirect ?? 'follow';

        let send = await checkedFetch(target, signal);

        if (redirect !== 'follow') {
            return send(input, init);
        }

        let url = new URL(target);
        let current = request ? await requestInitOf(request, init, signal) : { ...init };

        for (let hop = 0; ; hop++) {
            const response = await send(url.href, { ...current, redirect: 'manual' });
            let next: URL | undefined;

            try {
                next = redirectTargetOf(response, url, options);

                if (next && hop >= DESTINATION_MAX_REDIRECTS) {
                    throw new DestinationRefusedError('redirect');
                }
            } catch (error) {
                await response.body?.cancel().catch(() => undefined);

                throw error;
            }

            if (!next) {
                return response;
            }

            await response.body?.cancel().catch(() => undefined);

            send = await checkedFetch(next, signal);
            current = redirectInitOf(current, response.status, next.origin === url.origin);
            url = next;
        }
    };
}
