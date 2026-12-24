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
import type { IDestinationGuard } from './types.ts';

type FetchInput = Parameters<typeof fetch>[0];

function headersWithout(headers: RequestInit['headers'], names: readonly string[]): Headers {
    const rest = new Headers(headers);

    for (const name of names) {
        rest.delete(name);
    }

    return rest;
}

/** The parts of a Request as an init (`init` wins), its body buffered so a redirect can send it again. */
async function requestInitOf(request: Request, init: RequestInit | undefined): Promise<RequestInit> {
    const isBodySet = init?.body !== undefined && init.body !== null;

    return {
        method: request.method,
        headers: request.headers,
        signal: request.signal,
        ...(!isBodySet && request.body && { body: await request.arrayBuffer() }),
        ...init,
    };
}

/** The target of a redirect response; undefined for any other response. */
function redirectTargetOf(response: Response, from: URL): URL | undefined {
    const location = response.headers.get('location');

    if (!REDIRECT_STATUSES.includes(response.status) || location === null) {
        return undefined;
    }

    const target = URL.parse(location, from);

    if (!target || target.username || target.password) {
        throw new DestinationRefusedError('redirect');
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
 */
export function createGuardedFetch(inner: typeof fetch, guard: IDestinationGuard): typeof fetch {
    return async (input: FetchInput, init?: RequestInit): Promise<Response> => {
        const request = typeof input === 'string' || input instanceof URL ? undefined : input;
        const target = request ? request.url : String(input);
        const signal = (init?.signal === undefined ? request?.signal : init.signal) ?? new AbortController().signal;
        const redirect = init?.redirect ?? request?.redirect ?? 'follow';

        await guard.assertUrl(target, signal);

        if (redirect !== 'follow') {
            return inner(input, init);
        }

        let url = new URL(target);
        let current = request ? await requestInitOf(request, init) : { ...init };

        for (let hop = 0; ; hop++) {
            const response = await inner(url.href, { ...current, redirect: 'manual' });
            let next: URL | undefined;

            try {
                next = redirectTargetOf(response, url);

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
            await guard.assertUrl(next, signal);

            current = redirectInitOf(current, response.status, next.origin === url.origin);
            url = next;
        }
    };
}
