/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { randomUUID } from 'node:crypto';
import { APPROVAL_TIMEOUT_MAX_MS, InvalidAgentDefinitionError, toolCallKey } from '@chamvi/core';
import type { ToolContext } from '@chamvi/core';
import { RunStatus } from '@chamvi/core-kit';
import type { Usage } from '@chamvi/core-kit';
import type { HttpRoute, HttpRouteRequest, HttpRouteResult } from '@chamvi/http';
import { GATEWAY_PATHS } from '../rules/constants.ts';
import { checkRequest, toClientHeaders, toUpstreamHeaders } from '../rules/index.ts';
import type { CheckedRequest } from '../rules/index.ts';
import { openRunToken, sealRunToken } from '../token/index.ts';
import type { RunTokenClaims } from '../token/index.ts';
import { UsageReader, meterStream } from '../usage/index.ts';
import {
    BODY_REFUSED,
    BYTES_PER_TOKEN,
    CLOSED_SCOPE,
    GATEWAY_BODY_LIMIT,
    KEY_REFUSED,
    MODEL_GATEWAY_PATH,
    REQUEST_MAX,
    REQUEST_WINDOW_MS,
    TOKENS_USED,
    TOKEN_REFUSED,
    UPSTREAM_FAILED,
    WEIGHT_MAX,
} from './constants.ts';
import {
    errorResult,
    refuse,
    sha256,
    usageScopes,
} from './helpers.ts';
import type {
    IModelGateway,
    ModelGatewayOptions,
    RunTokenHandle,
    RunTokenOptions,
} from './types.ts';

/** A route path no provider type has. */
const NOT_FOUND = errorResult(404, 'Not found.');

/**
 * Lets a sandbox call a configured provider with a run token in place of its
 * key: the token names one provider, its models and a token cap, and is good
 * only while its run executes. Reads nothing but the keyring, the runs and
 * the counted uses, so an app without agents on the same database and
 * keyring can serve the route too.
 */
export class ModelGateway implements IModelGateway {
    readonly route: HttpRoute;

    protected options: ModelGatewayOptions;

    constructor(options: ModelGatewayOptions) {
        this.options = options;
        this.route = {
            method: 'POST',
            path: MODEL_GATEWAY_PATH,
            prefix: true,
            // by token instead: all sandboxes of a node can share one address
            rateLimit: false,
            bodyLimit: GATEWAY_BODY_LIMIT,
            handler: (request) => this.handle(request),
        };
    }

    async issue(ctx: Pick<ToolContext, 'run'>, options: RunTokenOptions): Promise<RunTokenHandle> {
        const {
            keyring,
            limitService,
            clock,
            url,
        } = this.options;
        const {
            provider,
            models,
            maxTokens,
            ttlMs,
        } = options;
        // the same after a replay of the call, and so is what it may still use
        const id = sha256(toolCallKey(ctx));

        if (url === undefined) {
            throw new InvalidAgentDefinitionError('The model gateway needs MODEL_GATEWAY_URL or PUBLIC_URL, the address a sandbox reaches the app at.');
        }

        if (models.length === 0 || !Number.isSafeInteger(maxTokens) || maxTokens < 1 || !Number.isSafeInteger(ttlMs) || ttlMs < 1) {
            throw new InvalidAgentDefinitionError('A run token needs a model, and maxTokens and ttlMs as positive integers.');
        }

        const { type } = await this.options.upstream(provider);

        if (!Object.hasOwn(GATEWAY_PATHS, type)) {
            throw new InvalidAgentDefinitionError(`The model gateway serves providers of type ${Object.keys(GATEWAY_PATHS).join(', ')}; "${provider}" is of type "${type}".`);
        }

        const before = await this.used(id);
        const token = sealRunToken(keyring, {
            id,
            runId: ctx.run.runId,
            provider,
            models,
            maxTokens,
            expiresAt: clock.now() + ttlMs,
        });

        return {
            token,
            url: `${url}${MODEL_GATEWAY_PATH}/${encodeURIComponent(provider)}`,
            usage: async () => {
                const now = await this.used(id);

                return { inputTokens: now.inputTokens - before.inputTokens, outputTokens: now.outputTokens - before.outputTokens };
            },
            close: () => limitService.record(CLOSED_SCOPE, sha256(token), 1),
        };
    }

    protected async used(id: string): Promise<Usage> {
        const { input, output } = usageScopes(id);
        const { limitService } = this.options;
        const [inputTokens, outputTokens] = await Promise.all([
            limitService.used(input, APPROVAL_TIMEOUT_MAX_MS),
            limitService.used(output, APPROVAL_TIMEOUT_MAX_MS),
        ]);

        return { inputTokens, outputTokens };
    }

    protected async handle(request: HttpRouteRequest): Promise<HttpRouteResult> {
        const [, provider = '', path = ''] = /^\/([^/]+)(\/.*)$/.exec(request.subpath) ?? [];
        const isPath = Object.values(GATEWAY_PATHS).some((paths) => paths.includes(path));

        if (!isPath) {
            return NOT_FOUND;
        }

        const claims = await this.authenticate(request.request.headers.get('x-api-key'), provider);

        if (!claims) {
            return refuse(TOKEN_REFUSED);
        }

        const retryAfter = await this.retryAfter(claims.id);

        if (retryAfter !== undefined) {
            return errorResult(429, 'Too many requests with this run token.', { 'retry-after': String(retryAfter) });
        }

        let bytes: Uint8Array;

        try {
            bytes = await request.readBody();
        } catch {
            return refuse(BODY_REFUSED);
        }

        const checked = checkRequest(path, bytes, claims.models);

        if ('problem' in checked) {
            return refuse(checked.problem);
        }

        const { inputTokens, outputTokens } = await this.used(claims.id);

        if (inputTokens + outputTokens >= claims.maxTokens) {
            return refuse(TOKENS_USED);
        }

        return this.forward(request.request, path, claims, checked);
    }

    /** The claims of a token that is good now, for the provider the path names. */
    protected async authenticate(token: string | null, provider: string): Promise<RunTokenClaims | undefined> {
        const {
            keyring,
            limitService,
            runService,
            clock,
        } = this.options;
        const claims = token === null ? undefined : openRunToken(keyring, token);

        if (
            !token ||
            !claims ||
            clock.now() >= claims.expiresAt ||
            await limitService.has(CLOSED_SCOPE, sha256(token)) ||
            encodeURIComponent(claims.provider) !== provider
        ) {
            return undefined;
        }

        const run = await runService.findOne(claims.runId);

        return run?.status === RunStatus.RUNNING && !run.cancelRequested ? claims : undefined;
    }

    /** Counts the request; the seconds to wait when the token sent too many. */
    protected async retryAfter(id: string): Promise<number | undefined> {
        const { limitService } = this.options;
        const { requests } = usageScopes(id);

        if (await limitService.used(requests, REQUEST_WINDOW_MS) >= REQUEST_MAX) {
            return REQUEST_WINDOW_MS / 1_000;
        }

        await limitService.record(requests, randomUUID(), 1);

        return undefined;
    }

    protected async forward(
        client: Request,
        path: string,
        claims: RunTokenClaims,
        { body, maxTokens }: CheckedRequest,
    ): Promise<HttpRouteResult> {
        const { signal } = client;
        const usage = new UsageReader();
        let settled: Promise<void> | undefined;
        const settle = () => {
            // a count generates nothing and costs nothing
            settled ??= maxTokens === 0 ?
                Promise.resolve() :
                this.record(claims.id, usage.usage(Math.ceil(Buffer.byteLength(body) / BYTES_PER_TOKEN), maxTokens));

            return settled;
        };
        let response: Response;

        try {
            const upstream = await this.options.upstream(claims.provider);

            // the base URL of a provider ends with the version
            response = await upstream.send(path.replace(/^\/v1/, ''), {
                method: 'POST',
                headers: toUpstreamHeaders(client.headers),
                body,
                signal,
            });
            // gone meanwhile: nobody reads the answer, and no abort event follows
            signal.throwIfAborted();
        } catch (error) {
            return this.fail(error, signal, settle);
        }

        const headers = toClientHeaders(response.headers);

        if (response.status === 401 || response.status === 403) {
            await response.body?.cancel();
            this.options.onError?.(new Error(`The model provider "${claims.provider}" answered ${response.status}.`));

            return refuse(KEY_REFUSED);
        }

        // a redirect is not followed, and its target is the operator's business
        if (response.status >= 300 && response.status < 400) {
            await response.body?.cancel();

            return errorResult(502, UPSTREAM_FAILED);
        }

        if (response.ok && response.body && headers['content-type']?.startsWith('text/event-stream')) {
            // a client that went away reads no more: nothing else would settle the call
            signal.addEventListener('abort', () => {
                settle().catch((error: unknown) => this.options.onError?.(error));
            }, { once: true });

            return {
                status: response.status,
                headers,
                body: meterStream(response.body, usage, settle),
            };
        }

        let bytes: Uint8Array;

        try {
            bytes = new Uint8Array(await response.arrayBuffer());
        } catch (error) {
            return this.fail(error, signal, settle);
        }

        if (response.ok) {
            usage.readMessage(bytes);
            await settle();
        }

        return {
            status: response.status,
            headers,
            body: bytes,
        };
    }

    /** The answer to a failed upstream call: one the client gave up on is paid, since the provider may have generated. */
    protected async fail(error: unknown, signal: AbortSignal, settle: () => Promise<void>): Promise<HttpRouteResult> {
        if (signal.aborted) {
            await settle();
        } else {
            this.options.onError?.(error);
        }

        return errorResult(502, UPSTREAM_FAILED);
    }

    protected async record(id: string, { inputTokens, outputTokens }: Usage): Promise<void> {
        const { input, output } = usageScopes(id);
        const key = randomUUID();

        for (const [scope, tokens] of [[input, inputTokens], [output, outputTokens]] as const) {
            if (tokens > 0) {
                await this.options.limitService.record(scope, key, Math.min(tokens, WEIGHT_MAX));
            }
        }
    }
}
