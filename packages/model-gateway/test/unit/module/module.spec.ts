/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { randomBytes } from 'node:crypto';
import {
    AppToken,
    configModule,
    createLogger,
    engineModule,
} from '@chamvi/app';
import type { AppMode, Env } from '@chamvi/app';
import { createModuleHarness, memoryStoreModule } from '@chamvi/app/testing';
import type { ModuleHarness } from '@chamvi/app/testing';
import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';
import { modelGatewayModule } from '@chamvi/model-gateway/module';
import { startAnthropic } from '../../utils/anthropic.ts';
import { call, startGatewayApp } from '../../utils/app.ts';

const KEYS = { ENCRYPTION_KEYS: `k1:${randomBytes(32).toString('base64')}` };

let harnesses: ModuleHarness[] = [];

afterEach(async () => {
    await Promise.all(harnesses.map((harness) => harness.stop()));
    harnesses = [];
});

async function start(env: Env, mode: AppMode = 'start') {
    const lines: string[] = [];
    const harness = await createModuleHarness({
        mode,
        env,
        ...(mode === 'job' && { job: { agent: 'none' } }),
        modules: [
            configModule({ logger: createLogger({ level: 'debug', write: (line) => void lines.push(line) }) }),
            memoryStoreModule(),
            engineModule(),
            modelGatewayModule({ env }),
        ],
    });

    harnesses.push(harness);

    return {
        routes: harness.container.resolveAll(AppToken.HTTP_ROUTES).map(({ path }) => path),
        warnings: lines.filter((line) => line.includes('model gateway URL')),
    };
}

describe('modelGatewayModule', () => {
    it('needs ENCRYPTION_KEYS', async () => {
        await expect(start({})).rejects.toThrow('ENCRYPTION_KEYS');
        expect((await start(KEYS)).routes).toEqual(['/model-gateway']);
    });

    it('serves no route in a job', async () => {
        expect((await start(KEYS, 'job')).routes).toEqual([]);
    });

    it('refuses a malformed MODEL_GATEWAY_URL when called', () => {
        expect(() => modelGatewayModule({ env: { MODEL_GATEWAY_URL: 'app:3000' } })).toThrow('MODEL_GATEWAY_URL must');
        expect(() => modelGatewayModule({ env: {}, url: 'nowhere' })).toThrow('url must be an absolute URL.');
    });

    it.each([
        ['docker', 'http://localhost:3000', 1],
        ['kubernetes', 'http://127.0.0.1:3000', 1],
        ['docker', 'http://[::1]:3000', 1],
        ['docker', 'http://host.docker.internal:3000', 0],
        ['local', 'http://localhost:3000', 0],
        [undefined, 'http://localhost:3000', 0],
    ])('with the sandbox %s at %s warns %i times', async (provider, url, times) => {
        expect((await start({
            ...KEYS, 
            SANDBOX_PROVIDER: provider, 
            PUBLIC_URL: url, 
        })).warnings).toHaveLength(times);
        expect((await start({
            ...KEYS,
            SANDBOX_PROVIDER: provider,
            PUBLIC_URL: 'https://app.example',
            MODEL_GATEWAY_URL: url,
        })).warnings).toHaveLength(times);
    });

    it('issues tokens for MODEL_GATEWAY_URL, else PUBLIC_URL with the base path, else none', async () => {
        const fake = await startAnthropic();
        const urls: string[] = [];

        try {
            for (const env of [{ MODEL_GATEWAY_URL: 'http://app.internal:3000/base/' }, { PUBLIC_URL: 'https://app.example', BASE_PATH: '/api' }]) {
                const app = await startGatewayApp({ fake, env });

                await app.inRun(async ({ url }) => {
                    urls.push(url);
                });
                await app.stop();
            }

            expect(urls).toEqual(['http://app.internal:3000/base/model-gateway/claude', 'https://app.example/api/model-gateway/claude']);

            const app = await startGatewayApp({ fake, env: { PUBLIC_URL: undefined } });

            expect((await app.run(async () => undefined)).error?.message).toContain('needs MODEL_GATEWAY_URL or PUBLIC_URL');
            await app.stop();
        } finally {
            await fake.close();
        }
    });

    it('also serves in an app without agents on the same database and keyring', async () => {
        const fake = await startAnthropic();
        const app = await startGatewayApp({ fake });
        const gateway = await startGatewayApp({
            fake,
            registry: app.registry,
            keyring: app.keyring,
            agent: false,
        });

        try {
            await app.inRun(async (handle) => {
                const response = await call({ ...handle, url: handle.url.replace(app.base, gateway.base) });

                expect(response.status).toBe(200);
                await response.text();
                expect(await handle.usage()).toEqual({ inputTokens: 60, outputTokens: 7 });
            });
        } finally {
            await gateway.stop();
            await app.stop();
            await fake.close();
        }
    });
});
