/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { permissionNames } from '@chamvi/access';
import { McpServer, createMcpHandler } from '@modelcontextprotocol/server';
import type { McpHttpHandler } from '@modelcontextprotocol/server';
import { UnauthorizedError } from '@chamvi/errors';
import { defineCoreHandler } from 'routup';
import type { App } from 'routup';
import { refuseWhenClosed } from '../app/helpers/index.ts';
import type { HttpContext, McpOptions } from '../app/types.ts';
import { authenticate } from '../auth/helpers/index.ts';
import { assertContentLength, readBodyBytes } from '../request/helpers/index.ts';
import {
    DEFAULT_MCP_MAX_WAIT_SECONDS,
    DEFAULT_MCP_NAME,
    DEFAULT_MCP_VERSION,
    MCP_PATH,
} from './constants.ts';
import { RunEvents } from './events/index.ts';
import { readRequestExtra, toSdkLogger } from './helpers/index.ts';
import { createRunTasks } from './tasks/index.ts';
import { createRunToolSource, registerTools } from './tools.ts';
import type { McpEndpointOptions, McpRequestExtra, McpServices } from './types.ts';

function withoutTransferEncoding(input: Headers): Headers {
    const headers = new Headers(input);

    headers.delete('transfer-encoding');

    return headers;
}

/**
 * The MCP handler: one McpServer per request, with the tools the request's
 * principal (from `authInfo.extra`) may use; a `run_<agent>` definition is
 * built once per agent object (see `createRunToolSource`). Bodies are bounded
 * by `bodyLimit`, like REST.
 */
export function createMcpEndpoint(ctx: HttpContext, services: McpServices, options: McpEndpointOptions): McpHttpHandler {
    const runTools = createRunToolSource(ctx, options);
    // absent, the SDK's default (console) stays
    const logger = ctx.logger && toSdkLogger(ctx.logger);

    // shared by the requests: it holds the open event streams
    const events = options.events ? new RunEvents(ctx, services.runs) : undefined;

    const handler = createMcpHandler(async ({ authInfo }) => {
        const extra = readRequestExtra(authInfo?.extra);

        // the route always passes them; a request without them cannot reach here
        if (!extra) {
            throw new UnauthorizedError({ message: 'Authentication required.' });
        }

        const tasks = options.tasks ? createRunTasks(ctx, services.runs, extra.principal) : undefined;
        const extensions = [tasks, events?.extension].filter((extension) => extension !== undefined);

        const server = new McpServer({ name: options.name, version: options.version }, {
            openTelemetry: options.openTelemetry,
            ...(logger && { logger }),
            ...(extensions.length > 0 && { extensions }),
        });

        await registerTools(server, ctx, services, runTools(), extra, options, tasks);

        return server;
    }, { maxRequestBodySize: ctx.bodyLimit, ...(logger && { logger }) });

    if (!events) {
        return handler;
    }

    return {
        ...handler,
        fetch: (request, init) => {
            const extra = readRequestExtra(init?.authInfo?.extra);

            return extra ? events.run(extra.principal, () => handler.fetch(request, init)) : handler.fetch(request, init);
        },
    };
}

/** Mounts the MCP endpoint at `/mcp` (authenticated); the app's shutdown hook ends open waits and closes it. */
export function registerMcpRoutes(app: App, ctx: HttpContext, services: McpServices, options: McpOptions = {}): void {
    const handler = createMcpEndpoint(ctx, services, {
        name: options.name ?? DEFAULT_MCP_NAME,
        version: options.version ?? DEFAULT_MCP_VERSION,
        maxWaitSeconds: options.maxWaitSeconds ?? DEFAULT_MCP_MAX_WAIT_SECONDS,
        openTelemetry: options.openTelemetry ?? false,
        tasks: options.tasks ?? false,
        events: options.events ?? false,
    });

    // ends run_<agent> waits on shutdown: the legacy stateless path is not torn down by handler.close()
    const closing = new AbortController();

    app.use(MCP_PATH, defineCoreHandler(async (event) => {
        const principal = await authenticate(event, ctx);
        const refused = refuseWhenClosed(event, ctx);

        if (refused) {
            return refused;
        }

        assertContentLength(event, ctx.bodyLimit);

        // read here, bounded and drained like REST bodies; the SDK gets the bytes
        const request = event.request.method === 'POST' ?
            new Request(event.request.url, {
                method: 'POST',
                headers: withoutTransferEncoding(event.request.headers),
                body: await readBodyBytes(event, ctx.bodyLimit),
                signal: event.request.signal,
            }) :
            event.request;
        // event.request.signal is the only signal that follows the HTTP request
        const extra: McpRequestExtra = { principal, signal: AbortSignal.any([event.request.signal, closing.signal]) };

        return handler.fetch(request, {
            authInfo: {
                token: '',
                clientId: principal.id,
                scopes: permissionNames(principal),
                extra,
            },
        });
    }));

    ctx.closers.add(async () => {
        // a wait answers with the run as stored, so the client keeps the run id
        closing.abort();
        await handler.close();
    });
}
