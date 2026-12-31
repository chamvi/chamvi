/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type {
    Agent,
    IAgentRegistry,
    IChannel,
    IClock,
    IConnectionHandle,
    IConnectionTypeProvider,
    IEngine,
    ILogger,
} from '@chamvi/core';
import type { Options as CorsPluginOptions } from '@routup/cors';
import type { Options as PrometheusPluginOptions } from '@routup/prometheus';
import type { Options as RateLimitPluginOptions } from '@routup/rate-limit';
import type { AppOptionsInput } from 'routup';
import type { AgentIssue, UiPage } from '@chamvi/core-kit';
import type { Authenticator, Principal } from '../auth/types.ts';
import type { HttpComponent } from '../components/types.ts';
import type { HttpModels } from '../models/types.ts';
import type { OpenApiOptions } from '../openapi/types.ts';
import type { IShutdown } from '../shutdown/types.ts';

// #region options
export type CorsOptions = CorsPluginOptions;

/** Without the library's `trustProxy`: chamvi keys by `getRequestIP()`, so `HttpAppOptions.trustProxy` is the one proxy setting. */
export type RateLimitOptions = Omit<RateLimitPluginOptions, 'trustProxy'>;

/** A mounted channel's independent per-client HTTP request limit. */
export type ChannelRateLimitOptions = {
    max: number;
    /** Positive timer-safe milliseconds. Default: 60,000. */
    windowMs?: number;
};

export type PrometheusOptions = PrometheusPluginOptions;

/** routup's trust-proxy input: a predicate, CIDRs, `'loopback'`, a hop count or a boolean. */
export type TrustProxyInput = NonNullable<AppOptionsInput['trustProxy']>;

export type McpOptions = {
    name?: string;
    version?: string;
    maxWaitSeconds?: number;
    /**
     * Records a span and a duration histogram per MCP operation
     * (`tools/list`, `tools/call run_<agent>`, ...) through the global
     * OpenTelemetry API; nothing until the app registers an OpenTelemetry
     * SDK. Tool arguments and results are never recorded, error messages
     * are. Leave it off when another instrumentation covers the MCP SDK.
     * Default: false.
     */
    openTelemetry?: boolean;
    /**
     * Answers a `run_<agent>` call of a client that declares the MCP Tasks
     * extension (protocol 2026-07-28) with a task handle whose id is the run
     * id, followed with `tasks/get` and `tasks/cancel`; every other client
     * keeps the ordinary result. The extension is experimental in the MCP
     * SDK. Default: false.
     */
    tasks?: boolean;
    /**
     * Serves `run.updated` and `run.step` as events of the MCP Events
     * extension (protocol 2026-07-28), by poll and push, for the runs the
     * principal may read. A push stream takes a `stream.maxOpen` slot. The
     * extension is experimental in the MCP SDK. Default: false.
     */
    events?: boolean;
};

export type HttpAppOptions = {
    /**
     * Its services (`runService`, `stepService`, `artifactService`, `stateService`, `connectionConfigService`),
     * agents and `clock` serve every route.
     */
    engine: IEngine;
    /**
     * Names of the engine's agents the REST routes, the MCP endpoint and the
     * extra routes serve, checked at construction; the others, also agents
     * registered later, are unknown to them. A named agent removed from the
     * engine answers 404. The `channels` follow their subscriptions, not this
     * list: an agent outside it that subscribes to a mounted channel is still
     * started through `/channels/<name>`, behind the channel's own checks
     * (the webhook channel's authenticators and `chamvi_agent_run`).
     * Default: every agent the engine holds, at request time.
     */
    agents?: string[];
    /**
     * Agents that failed to load (e.g. from an agents folder), read per
     * `GET /agents` and listed as its `issues`. Default: none.
     */
    agentIssues?: () => readonly AgentIssue[];
    /** One authenticator or a chain; the first principal wins. */
    auth: Authenticator | Authenticator[];
    /** Prefix of every route, e.g. `/api`. Default: none. */
    basePath?: string;
    /** Which proxies `getRequestIP` trusts (and so the rate-limit key). Default: none. */
    trustProxy?: TrustProxyInput;
    /**
     * Adds an `auth` metric (the authenticator chain) to the `Server-Timing`
     * response header. Default: false, as timings tell a client how long
     * authentication took.
     */
    serverTiming?: boolean;
    /** Fails `/readyz` once shutting down; the app ends its streams on shutdown. */
    shutdown?: IShutdown;
    /** Bytes a request body may have. Default: 1 MiB. */
    bodyLimit?: number;
    stream?: {
        /** How often a stream polls the store for runs executing elsewhere. Default: 2 s. */
        pollMs?: number;
        /**
         * Open SSE run streams, waiting MCP `run_<agent>` calls and MCP event streams, per app
         * (a positive integer). Over it a stream answers 503 with
         * `Retry-After`, an MCP call answers without waiting. Default: 1000.
         */
        maxOpen?: number;
    };
    mcp?: false | McpOptions;
    /**
     * The OpenAPI document of the REST API at `GET <basePath>/openapi.json`
     * and a Swagger UI over it at `<basePath>/docs` (`ui: false` serves the
     * document only), both unauthenticated; false serves neither. A missing
     * or unreadable document (a build without its last step) mounts neither
     * and is reported once to `onError`. Default: both.
     */
    openapi?: false | OpenApiOptions;
    /** CORS is off unless given. */
    cors?: false | CorsOptions;
    rateLimit?: false | Partial<RateLimitOptions>;
    /**
     * Policies for mounted POST /channels/<name> paths (including subpaths).
     * An omitted name shares the general limit; false exempts the channel;
     * an explicit policy replaces it with a separate per-channel/client bucket,
     * also when rateLimit is false. Authentication and body limits are unchanged.
     */
    channelRateLimits?: Record<string, false | ChannelRateLimitOptions>;
    metrics?: false | Partial<PrometheusOptions>;
    /** How long `/readyz` waits for the store. Default: 2 s. */
    readyTimeoutMs?: number;
    /** Receives 5xx causes and background failures. Default: `console.error`. */
    onError?: (error: unknown) => void;
    /** Receives the diagnostics of the MCP SDK (warnings, debug lines). Default: `console`. */
    logger?: ILogger;
    /** Extra routes other packages contribute (e.g. the dashboard), served under `basePath`. */
    routes?: HttpRoute[];
    /**
     * Controller instances an app contributes: objects whose class carries
     * `@DController` of `@routup/decorators`, mounted after the built-in
     * controllers and served under `basePath`. Each base path must be a
     * static path outside the built-in routes and the metrics path, listed
     * once per controller, with no extra route at or under it and not at or
     * under an extra prefix route (any method), and each method path one
     * routup parses; a breach throws InvalidAgentDefinitionError at
     * construction. A repeated route is answered by the first. A method is not
     * authenticated unless it uses `ForceLoggedInMiddleware` (or a body
     * middleware) or its service authorizes. Default: none.
     */
    controllers?: object[];
    /**
     * Channels to serve at `POST /channels/<name>` and below (e.g. the
     * webhook and GitHub channels), unauthenticated: each checks its own
     * credentials. Each needs an `in` and must be the object the engine holds
     * under its name, else InvalidAgentDefinitionError. Default: none.
     */
    channels?: IChannel[];
    /**
     * The connection handles to serve at `/connections` (status, the
     * widgets such as a pairing QR, live events, reset), read per request.
     * Default: none, the list is empty.
     */
    connections?: () => readonly IConnectionHandle[];
    /**
     * The configurable connection types `/connection-types` lists, read per
     * request: the ones `engine.connectionConfigService` was built over. It
     * holds the declared connections and saves them; an engine without it is
     * an InvalidAgentDefinitionError. Default: none.
     */
    connectionTypes?: () => readonly IConnectionTypeProvider[];
    /** The separately built pages `GET /ui-pages` lists, read per request. Default: none. */
    uiPages?: () => readonly UiPage[];
    /**
     * The background jobs `GET /components` lists before the engine's
     * channels with a `status()`, read per request. Default: none.
     */
    components?: () => readonly HttpComponent[];
    /**
     * The model configuration `/models` shows next to the settings operators
     * stored. Default: no providers and no configured default.
     */
    models?: HttpModels;
};

// #endregion options

// #region routes
export type HttpRouteMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export type HttpRouteRequest = {
    /** URL, method, headers and signal; without the body, which only readBody() reads. */
    request: Request;
    /**
     * Runs the app's authenticators over the request, once per request (every
     * call, and a built-in route's check, shares the result): 401 with
     * `WWW-Authenticate: Bearer` without a principal, 403 when `permission`
     * is given and not granted: for the resource `attributes` when given,
     * else for some resource (a binding whose policies need the missing
     * attributes passes). A route that never calls it stays unauthenticated.
     */
    authorize(permission?: string, attributes?: Record<string, unknown>): Promise<Principal>;
    /**
     * The raw body, at most `bodyLimit` bytes (the route's, else the app's): 413 above it (content-length
     * refused unread, else drained like readJsonBody); with a non-empty body,
     * 415 for a missing or non-JSON media type and 400 for a malformed one;
     * an empty body is a 0-length array.
     * Memoized: every call answers the same bytes (or the same error).
     */
    readBody(): Promise<Uint8Array>;
    /**
     * The path below the route's `path`: `''` for `path` itself, else the raw
     * (still percent-encoded, case kept) rest starting with `/`, e.g.
     * `/assets/app-1a2b.js`; never the query. Only a `prefix` route sees more than `''`.
     */
    subpath: string;
};

export type HttpRouteResult = {
    status: number;
    /** Set on the response; a `content-type` here wins over the body's default. */
    headers?: Record<string, string>;
    /**
     * A `Uint8Array` is sent as is (`application/octet-stream` unless
     * `headers` names a `content-type`); objects, arrays, numbers and booleans
     * as JSON, a string as `text/plain`; `undefined` or `null` answer an empty body.
     * A `ReadableStream` of bytes is sent as it is read (default type as for
     * a `Uint8Array`) and cancelled when the client goes away.
     */
    body?: unknown;
};

export type HttpRouteContext = {
    engine: IEngine;
    /** The agents the app serves, read from the engine on every access. */
    agents: readonly Agent[];
    clock: IClock;
    onError: (error: unknown) => void;
    /** The app's `basePath` (`''` by default), e.g. to build absolute links. */
    basePath: string;
};

export type HttpRoute = {
    method: HttpRouteMethod;
    /** Static path under basePath (no ':' '*' '{'), e.g. '/ui'; also its metrics label. */
    path: string;
    /** false: skipped by the app's rate limiter (callers that never retry, e.g. webhook senders). Default: limited. */
    rateLimit?: false;
    /**
     * true: the route also serves every path below `path/` (same method),
     * handing the rest as `request.subpath`; labelled `<path>/*` in metrics.
     */
    prefix?: true;
    /** Bytes `readBody()` accepts on this route; default the app's `bodyLimit`. */
    bodyLimit?: number;
    /**
     * Not authenticated by the app's authenticators unless the handler calls
     * `request.authorize()`. Thrown chamvi and @ebec/http errors render like any route's.
     */
    handler: (request: HttpRouteRequest, ctx: HttpRouteContext) => Promise<HttpRouteResult>;
};

// #endregion routes

/** The app's live view of the engine's agents (filtered by `HttpAppOptions.agents`); internal. */
export type HttpAgents = IAgentRegistry & {
    /** In registration order, a new array. */
    list(): Agent[];
};

/** Shared by every route module; internal. */
export type HttpContext = {
    engine: IEngine;
    /** The engine's run service. */
    runService: IEngine['runService'];
    /** The engine's step service. */
    stepService: IEngine['stepService'];
    /** The engine's artifact service. */
    artifactService: IEngine['artifactService'];
    /** The engine's state service. */
    stateService: IEngine['stateService'];
    agents: HttpAgents;
    /** Agents that failed to load, as `GET /agents` lists them. */
    agentIssues: () => AgentIssue[];
    authenticators: Authenticator[];
    /** Time the authenticator chain in `Server-Timing` (`auth`). */
    serverTiming: boolean;
    basePath: string;
    bodyLimit: number;
    streamPollMs: number;
    /** Cap on `openStreams`. */
    maxOpenStreams: number;
    /** Open SSE run streams, waiting MCP `run_<agent>` calls and MCP event streams. */
    openStreams: number;
    readyTimeoutMs: number;
    clock: IClock;
    shutdown?: IShutdown;
    /** Ends open streams and closes handlers on shutdown. */
    closers: Set<() => void | Promise<void>>;
    /** Set once the shutdown callback runs the closers: no new streams or MCP requests. */
    closed: boolean;
    /** Extra routes, validated in `buildContext`. */
    routes: HttpRoute[];
    /** Contributed controller instances, validated in `buildContext`. */
    controllers: object[];
    /** Mounted channels, validated in `buildContext`. */
    channels: IChannel[];
    /** The connection handles, read per request. */
    connections: () => readonly IConnectionHandle[];
    connectionTypes: () => readonly IConnectionTypeProvider[];
    /** The engine's connection configuration service, when it has one. */
    connectionConfigService: IEngine['connectionConfigService'];
    uiPages: () => readonly UiPage[];
    /** The background jobs of `GET /components`, read per request. */
    components: () => readonly HttpComponent[];
    /** The model configuration of `/models`. */
    models: HttpModels;
    onError: (error: unknown) => void;
    /** The `logger` option; absent, the MCP SDK writes to `console`. */
    logger?: ILogger;
};
