/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type {
    IClock,
    IKeyring,
    ILimitService,
    IRunService,
    ModelUpstreamResolver,
    ToolContext,
} from '@chamvi/core';
import type { Usage } from '@chamvi/core-kit';
import type { HttpRoute } from '@chamvi/http';

export type ModelGatewayOptions = {
    keyring: IKeyring;
    upstream: ModelUpstreamResolver;
    limitService: ILimitService;
    runService: Pick<IRunService, 'findOne'>;
    clock: IClock;
    /**
     * Where a sandbox reaches the app, its `basePath` included.
     * Without it no token is issued, the route still serves.
     */
    url?: string;
    /** Failures behind an answer (the upstream, the count of an aborted call); never holds a token or a key. */
    onError?(error: unknown): void;
};

export type RunTokenOptions = {
    /** The name of a provider of type `anthropic`. */
    provider: string;
    /** The model ids a request may name. */
    models: string[];
    /** Input and output tokens together; what calls in flight generate comes on top. */
    maxTokens: number;
    ttlMs: number;
};

export type RunTokenHandle = {
    token: string;
    /** The base URL of the provider's API behind the gateway, without `/v1`. */
    url: string;
    /** What was used since this token was issued. */
    usage(): Promise<Usage>;
    /** Refuses the token from now on, on every replica. */
    close(): Promise<void>;
};

export interface IModelGateway {
    /** The route to serve (`createHttpApp({ routes })`). */
    readonly route: HttpRoute;
    /** See issueRunToken(). */
    issue(ctx: Pick<ToolContext, 'run'>, options: RunTokenOptions): Promise<RunTokenHandle>;
}
