/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
    AppToken,
    configModule,
    createLogger,
    engineModule,
    httpModule,
    staticTokensModule,
} from '@chamvi/app';
import type { Env } from '@chamvi/app';
import { createModuleHarness, memoryStoreModule } from '@chamvi/app/testing';
import type { ModuleHarness } from '@chamvi/app/testing';
import { createKeyring, defineSimpleAgent } from '@chamvi/core';
import type { IKeyring, ToolContext } from '@chamvi/core';
import { MemoryRegistry } from '@chamvi/store-memory';
import { ControllableClock } from '@chamvi/test-kit';
import { issueRunToken } from '@chamvi/model-gateway';
import type { RunTokenHandle, RunTokenOptions } from '@chamvi/model-gateway';
import { modelGatewayModule } from '@chamvi/model-gateway/module';
import type { FakeAnthropic } from './anthropic.ts';

export const KEY = 'sk-ant-real-provider-key';

export const REQUEST = {
    model: 'claude-x',
    max_tokens: 1_000,
    stream: true,
    messages: [{ role: 'user', content: 'hi' }],
};

/** A loopback port free right now (the OS picks it, then it is released). */
function freePort(): Promise<number> {
    return new Promise((resolve, reject) => {
        const server = createServer();

        server.once('error', reject);
        server.listen(0, '127.0.0.1', () => {
            const { port } = server.address() as AddressInfo;

            server.close(() => resolve(port));
        });
    });
}

export type GatewayAppOptions = {
    fake: FakeAnthropic;
    env?: Env;
    /** Shared with a second app: another replica. */
    registry?: MemoryRegistry;
    keyring?: IKeyring;
    /** `false`: the app only serves the gateway. */
    agent?: false;
};

/** What a run of the `coder` agent does with its token; the run ends when it settles. */
export type Work = (handle: RunTokenHandle, ctx: ToolContext) => Promise<void>;

/** A real app (engine, http server, model settings) with the gateway, in front of a fake provider. */
export async function startGatewayApp(options: GatewayAppOptions) {
    const {
        fake,
        env = {},
        registry = new MemoryRegistry(),
        keyring = createKeyring([{ id: 'k1', key: randomBytes(32) }]),
    } = options;
    const clock = new ControllableClock(new Date('2026-12-31T10:00:00Z'));
    const lines: string[] = [];
    const port = await freePort();
    const base = `http://127.0.0.1:${port}`;
    const works: { work: Work; options: Partial<RunTokenOptions> }[] = [];
    const harness: ModuleHarness = await createModuleHarness({
        env: {
            PORT: String(port),
            HOST: '127.0.0.1',
            PUBLIC_URL: base,
            ...env,
        },
        clock,
        keyring,
        providers: {
            claude: {
                type: 'anthropic',
                apiKey: KEY,
                baseURL: fake.url,
            },
            other: {
                type: 'anthropic',
                apiKey: KEY,
                baseURL: fake.url,
            },
            gpt: { type: 'openai-compatible', baseURL: fake.url },
        },
        agents: options.agent === false ? [] : [defineSimpleAgent({
            name: 'coder',
            budget: { timeoutMs: 24 * 3_600_000 },
            run: async (_, ctx) => {
                const { work, options: given } = works.shift()!;
                const handle = await issueRunToken(ctx, {
                    provider: 'claude',
                    models: ['claude-x'],
                    maxTokens: 10_000,
                    ttlMs: 3_600_000,
                    ...given,
                });

                await work(handle, ctx);
            },
        })],
        modules: [
            configModule({
                clock,
                logger: createLogger({
                    level: 'debug',
                    clock,
                    write: (line) => void lines.push(line),
                }),
            }),
            memoryStoreModule({ registry }),
            staticTokensModule({
                tokens: [{
                    value: 'operator-token-0123456789',
                    id: 'ops',
                    permissions: '*',
                }],
            }),
            engineModule(),
            modelGatewayModule({ env }),
            httpModule(),
        ],
    });
    const engine = harness.container.resolve(AppToken.ENGINE);

    /** What the next execution of a run does here. */
    const next = (work: Work, given: Partial<RunTokenOptions> = {}) => {
        works.push({ work, options: given });
    };
    /** Runs `work` with a token inside a run; resolves the run. */
    const run = async (work: Work, given?: Partial<RunTokenOptions>) => {
        next(work, given);

        const { runId } = await engine.dispatch({
            agent: 'coder',
            trigger: 'test',
            channel: 'test',
            payload: {},
        });

        await engine.idle();

        return engine.runService.findOneOrFail(runId);
    };

    return {
        base,
        clock,
        engine,
        keyring,
        registry,
        lines,
        stop: () => harness.stop(),
        next,
        run,
        /** As `run()`, but throws what `work` threw: a failed expectation must not end as a failed run. */
        inRun: async (work: Work, given?: Partial<RunTokenOptions>) => {
            let failure: { error: unknown } | undefined;
            const settled = await run(async (...args) => {
                try {
                    await work(...args);
                } catch (error) {
                    failure = { error };
                }
            }, given);

            if (failure) {
                throw failure.error;
            }

            if (settled.error) {
                throw new Error(settled.error.message);
            }

            return settled;
        },
    };
}

export type GatewayApp = Awaited<ReturnType<typeof startGatewayApp>>;

export type CallOptions = {
    path?: string;
    body?: unknown;
    headers?: Record<string, string>;
    signal?: AbortSignal;
};

/** One request as Claude Code sends it. */
export function call({ url, token }: Pick<RunTokenHandle, 'url' | 'token'>, options: CallOptions = {}): Promise<Response> {
    const {
        path = '/v1/messages?beta=true',
        body = REQUEST,
        headers,
        signal,
    } = options;

    return fetch(`${url}${path}`, {
        method: 'POST',
        headers: {
            'content-type': 'application/json',
            'x-api-key': token,
            ...headers,
        },
        body: typeof body === 'string' ? body : JSON.stringify(body),
        ...(signal && { signal }),
    });
}
