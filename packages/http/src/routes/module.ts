/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { isObject } from 'smob';
import { defineCoreHandler } from 'routup';
import type { App, IAppEvent } from 'routup';
import { REST_ROUTE_SUFFIX } from '../app/constants.ts';
import type {
    HttpContext,
    HttpRoute,
    HttpRouteContext,
    HttpRouteRequest,
    HttpRouteResult,
} from '../app/types.ts';
import { authorize } from '../auth/helpers/index.ts';
import { JSON_MEDIA_TYPES } from '../request/constants.ts';
import { assertContentLength, readBodyBytes } from '../request/helpers/index.ts';
import { toBody } from '../runs/helpers/index.ts';
import { routeSubpath } from './helpers.ts';

/**
 * The route's view of the request: URL, method, headers and signal without
 * the body, so the limited `readBody()` (memoized: every call gets the same
 * bytes) is the only way to it; `authorize()` runs the app's authenticator
 * chain once per request, as the built-in routes do.
 */
function toRouteRequest(event: IAppEvent, ctx: HttpContext, route: HttpRoute): HttpRouteRequest {
    const { request } = event;
    const bodyLimit = route.bodyLimit ?? ctx.bodyLimit;
    let body: Promise<Uint8Array> | undefined;

    return {
        subpath: route.prefix ? routeSubpath(new URL(request.url).pathname, ctx.basePath, route.path) : '',
        request: new Request(request.url, {
            method: request.method,
            headers: request.headers,
            signal: request.signal,
        }),
        authorize: (permission, attributes) => authorize(event, ctx, permission, attributes),
        readBody: () => {
            body ??= (async () => {
                assertContentLength(event, bodyLimit);

                return readBodyBytes(event, bodyLimit, JSON_MEDIA_TYPES);
            })();

            return body;
        },
    };
}

/**
 * Serves the app's extra routes (`HttpAppOptions.routes`), unauthenticated
 * unless the handler calls `request.authorize()`. A result without `body` answers
 * an empty body (routup waits forever on a handler returning `undefined`).
 */
export function registerRoutes(app: App, ctx: HttpContext): void {
    const routeCtx: HttpRouteContext = {
        engine: ctx.engine,
        // a getter: the engine's agents change at runtime
        get agents() {
            return ctx.agents.list();
        },
        clock: ctx.clock,
        onError: ctx.onError,
        basePath: ctx.basePath,
    };

    // routup answers with the first match: a nested prefix route must come before the one around it, in any given order
    const ordered = [...ctx.routes].sort((a, b) => b.path.split('/').length - a.path.split('/').length);

    for (const route of ordered) {
        const handler = defineCoreHandler(async (event) => respond(event, await route.handler(toRouteRequest(event, ctx, route), routeCtx)));
        // a prefix route is one route for its path and everything below: one metric label
        const path = route.prefix ? `${route.path}${REST_ROUTE_SUFFIX}` : route.path;

        switch (route.method) {
            case 'GET':
                app.get(path, handler);

                break;
            case 'PUT':
                app.put(path, handler);

                break;
            case 'PATCH':
                app.patch(path, handler);

                break;
            case 'DELETE':
                app.delete(path, handler);

                break;
            default:
                app.post(path, handler);
        }
    }
}

/**
 * The route result as routup's answer: headers on the event's response; a
 * byte or stream body as a Response built from those headers (so CORS and RateLimit-*
 * survive), like the artifact route.
 */
function respond(event: IAppEvent, result: HttpRouteResult): unknown {
    event.response.status = result.status;

    if (isObject(result.headers)) {
        for (const [name, value] of Object.entries(result.headers)) {
            event.response.headers.set(name, value);
        }
    }

    if (result.body instanceof Uint8Array || result.body instanceof ReadableStream) {
        const headers = new Headers(event.response.headers);

        if (!headers.has('content-type')) {
            headers.set('content-type', 'application/octet-stream');
        }

        return new Response(result.body instanceof Uint8Array ? toBody(result.body) : result.body, { status: result.status, headers });
    }

    return result.body === undefined ? null : result.body;
}
