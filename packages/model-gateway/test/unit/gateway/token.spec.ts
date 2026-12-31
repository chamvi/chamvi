/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { issueRunToken } from '@chamvi/model-gateway';
import type { RunTokenHandle } from '@chamvi/model-gateway';
import { startAnthropic } from '../../utils/anthropic.ts';
import type { FakeAnthropic } from '../../utils/anthropic.ts';
import {
    KEY,
    REQUEST,
    call,
    startGatewayApp,
} from '../../utils/app.ts';
import type { GatewayApp } from '../../utils/app.ts';

const REFUSED = {
    type: 'error',
    error: { type: 'permission_error', message: 'The run token is not valid for this request.' },
};

let fake: FakeAnthropic;
let app: GatewayApp;

beforeEach(async () => {
    fake = await startAnthropic();
    app = await startGatewayApp({ fake });
});

afterEach(async () => {
    await app.stop();
    await fake.close();
    expect(app.lines.filter((line) => line.includes(KEY) || line.includes('chamvi_run_'))).toEqual([]);
});

/** Every refusal of a token: a 403 (Claude Code repeats a 401 until its timeout), one text, nothing sent on. */
async function expectRefused(response: Response, message = REFUSED.error.message) {
    const sent = fake.requests.length;

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ ...REFUSED, error: { ...REFUSED.error, message } });
    expect(fake.requests).toHaveLength(sent);
}

describe('run token', () => {
    it('is good while its run executes, and refused once it is closed', async () => {
        const run = await app.inRun(async (handle) => {
            expect((await call(handle)).status).toBe(200);
            await handle.close();
            await expectRefused(await call(handle));
        });

        expect(run.status).toBe('completed');
        expect(fake.requests).toHaveLength(1);
    });

    it('is refused when it is missing, tampered or sealed for something else', async () => {
        await app.inRun(async (handle) => {
            const [head, wrapped, payload] = handle.token.split('.');
            const flipped = `${payload!.slice(0, -2)}${payload!.endsWith('AA') ? 'BB' : 'AA'}`;

            for (const token of ['', 'nonsense', `${head}.${wrapped}`, `${head}.${wrapped}.${flipped}`, `${handle.token}.x`, `chamvi_run_k9.${wrapped}.${payload}`]) {
                await expectRefused(await call({ ...handle, token }));
            }
        });
        expect(fake.requests).toHaveLength(0);
    });

    it('is refused at its expiry', async () => {
        await app.inRun(async (handle) => {
            app.clock.advance(59_999);
            expect((await call(handle)).status).toBe(200);
            app.clock.advance(1);
            await expectRefused(await call(handle));
        }, { ttlMs: 60_000 });
    });

    it('is refused once its run settled', async () => {
        let kept: RunTokenHandle;

        await app.inRun(async (handle) => {
            kept = handle;
        });
        await expectRefused(await call(kept!));

        // another run of the same agent makes it no better
        await app.inRun(async () => expectRefused(await call(kept)));
    });

    it('is refused once its run is cancelled, also while this replica still executes it', async () => {
        const replica = await startGatewayApp({
            fake,
            registry: app.registry,
            keyring: app.keyring,
        });

        try {
            const run = await app.inRun(async (handle, ctx) => {
                await replica.engine.cancel(ctx.run.runId);
                expect(await app.engine.runService.findOne(ctx.run.runId)).toMatchObject({ status: 'running', cancelRequested: true });
                await expectRefused(await call(handle));
            });

            expect(run.cancelRequested).toBe(true);
        } finally {
            await replica.stop();
        }
    });

    it('opens its own provider and models only', async () => {
        await app.inRun(async (handle) => {
            await expectRefused(await call({ ...handle, url: handle.url.replace(/claude$/, 'other') }));
            await expectRefused(await call(handle, { body: { ...REQUEST, model: 'claude-y' } }), 'The run token does not allow this model.');
        });
        expect(fake.requests).toHaveLength(0);
    });

    it('is refused once its tokens are used, on another replica too', async () => {
        const replica = await startGatewayApp({
            fake,
            registry: app.registry,
            keyring: app.keyring,
        });

        try {
            await app.inRun(async (handle) => {
                // 60 in, 7 out
                await (await call(handle)).text();
                expect(await handle.usage()).toEqual({ inputTokens: 60, outputTokens: 7 });
                await expectRefused(
                    await call({ ...handle, url: handle.url.replace(app.base, replica.base) }),
                    'The run token has used all its tokens.',
                );
            }, { maxTokens: 67 });
        } finally {
            await replica.stop();
        }
    });

    it('shares its limit with the next token of the call, but is closed on its own', async () => {
        await app.inRun(async (first, ctx) => {
            await (await call(first)).text();
            await first.close();

            const second = await issueRunToken(ctx, {
                provider: 'claude',
                models: ['claude-x'],
                maxTokens: 68,
                ttlMs: 60_000,
            });

            expect(await second.usage()).toEqual({ inputTokens: 0, outputTokens: 0 });
            await (await call(second)).text();
            expect(await second.usage()).toEqual({ inputTokens: 60, outputTokens: 7 });
            await expectRefused(await call(second), 'The run token has used all its tokens.');
        });
    });

    it('keeps its limit when the call runs again after its replica stopped', async () => {
        const replica = await startGatewayApp({
            fake,
            registry: app.registry,
            keyring: app.keyring,
        });

        try {
            const again = Promise.withResolvers<void>();

            replica.next(async (handle) => {
                try {
                    await expectRefused(await call(handle), 'The run token has used all its tokens.');
                    again.resolve();
                } catch (error) {
                    again.reject(error);
                }
            }, { maxTokens: 67 });

            let drained: Promise<unknown> | undefined;

            await app.run(async (handle, ctx) => {
                await (await call(handle)).text();

                drained = app.engine.drain({ timeoutMs: 1 });
                await vi.waitFor(() => {
                    app.clock.advance(1);
                    expect(ctx.run.signal.aborted).toBe(true);
                });
            }, { maxTokens: 67 });

            await drained;
            await replica.engine.recover();
            await again.promise;
        } finally {
            await replica.stop();
        }
    });

    it('is no credential of any other route', async () => {
        await app.inRun(async ({ token }) => {
            const credentials: [string, string][] = [['authorization', `Bearer ${token}`], ['x-api-key', token]];

            for (const header of credentials) {
                expect((await fetch(`${app.base}/runs`, { headers: [header] })).status).toBe(401);
            }
        });
    });

    it('is not issued for a provider the gateway cannot serve, or without a limit', async () => {
        const errors: (string | undefined)[] = [];

        for (const given of [{ provider: 'gpt' }, { provider: 'nobody', maxTokens: 0 }, { models: [] }]) {
            errors.push((await app.run(async () => undefined, given)).error?.message);
        }

        expect(errors).toEqual([
            'The model gateway serves providers of type anthropic; "gpt" is of type "openai-compatible".',
            'A run token needs a model, and maxTokens and ttlMs as positive integers.',
            'A run token needs a model, and maxTokens and ttlMs as positive integers.',
        ]);
    });

    it('is slowed down by its own requests, not by the address', async () => {
        await app.inRun(async (handle) => {
            const count = { path: '/v1/messages/count_tokens' };

            for (let index = 0; index < 120; index++) {
                expect((await call(handle, count)).status).toBe(200);
            }

            const response = await call(handle, count);

            expect(response.status).toBe(429);
            expect(response.headers.get('retry-after')).toBe('60');
        });
        await app.inRun(async (handle) => expect((await call(handle)).status).toBe(200));
    });
});
