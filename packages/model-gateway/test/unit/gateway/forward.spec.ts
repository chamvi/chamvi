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
import {
    DELTA,
    END,
    START,
    startAnthropic,
} from '../../utils/anthropic.ts';
import type { FakeAnthropic } from '../../utils/anthropic.ts';
import {
    KEY,
    REQUEST,
    call,
    startGatewayApp,
} from '../../utils/app.ts';
import type { GatewayApp } from '../../utils/app.ts';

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

/** The answer as text, without a trace of the upstream. */
async function readClean(response: Response): Promise<string> {
    const text = await response.text();
    const all = `${JSON.stringify([...response.headers])}${text}`;

    expect(all).not.toContain(KEY);
    expect(all).not.toContain(new URL(fake.url).host);

    return text;
}

describe('forwarding', () => {
    it('sends the request with the key of the provider and streams the answer through', async () => {
        await app.inRun(async (handle) => {
            const response = await call(handle, {
                headers: {
                    'anthropic-version': '2023-06-01',
                    'anthropic-beta': 'effort-2025-11-24, files-api-2025-04-14',
                    'x-stainless-os': 'Linux',
                    'authorization': 'Bearer of-the-sandbox',
                },
            });

            expect(response.status).toBe(200);
            expect(response.headers.get('request-id')).toBe('req_1');
            expect(response.headers.has('x-internal')).toBe(false);
            expect(await readClean(response)).toBe(START + DELTA + END);
            expect(await handle.usage()).toEqual({ inputTokens: 60, outputTokens: 7 });
        });

        const [{
            path, 
            headers, 
            body, 
        }] = fake.requests as [FakeAnthropic['requests'][number]];

        expect(path).toBe('/v1/messages');
        expect(body).toEqual(REQUEST);
        expect(headers).toMatchObject({
            'x-api-key': KEY, 
            'anthropic-beta': 'effort-2025-11-24', 
            'content-type': 'application/json', 
        });
        expect(headers).not.toHaveProperty('x-stainless-os');
        expect(headers).not.toHaveProperty('authorization');
    });

    it('passes the stream on while the provider still writes', async () => {
        const rest = Promise.withResolvers<void>();

        fake.answer = async (response) => {
            response.writeHead(200, { 'content-type': 'text/event-stream' }).write(START);
            await rest.promise;
            response.end(END);
        };

        await app.inRun(async (handle) => {
            const reader = (await call(handle)).body!.getReader();

            expect(new TextDecoder().decode((await reader.read()).value)).toBe(START);
            rest.resolve();
            expect(new TextDecoder().decode((await reader.read()).value)).toBe(END);
        });
    });

    it('counts a JSON answer, and a token count for nothing', async () => {
        await app.inRun(async (handle) => {
            expect(await (await call(handle, { path: '/v1/messages/count_tokens' })).json()).toEqual({ input_tokens: 5 });
            expect(await handle.usage()).toEqual({ inputTokens: 0, outputTokens: 0 });
            expect(await (await call(handle, { body: { ...REQUEST, stream: false } })).json()).toMatchObject({ role: 'assistant' });
            expect(await handle.usage()).toEqual({ inputTokens: 60, outputTokens: 7 });
        });
        expect(fake.requests.map(({ path }) => path)).toEqual(['/v1/messages/count_tokens', '/v1/messages']);
    });

    it('sends the body as it was read, of a duplicate key the value it checked', async () => {
        await app.inRun(async (handle) => {
            const text = JSON.stringify(REQUEST).replace('{', '{"model":"claude-expensive",');

            expect((await call(handle, { body: text })).status).toBe(200);
        });
        expect(fake.requests[0]!.body.model).toBe('claude-x');
    });

    it('aborts the provider call of a client that went away, which still pays for it', async () => {
        fake.answer = (response) => {
            response.writeHead(200, { 'content-type': 'text/event-stream' }).write(START);
        };

        await app.inRun(async (handle) => {
            const controller = new AbortController();
            const response = await call(handle, { signal: controller.signal });

            await response.body!.getReader().read();
            controller.abort();
            await fake.requests[0]!.closed;
            await vi.waitFor(async () => expect(await handle.usage()).toEqual({ inputTokens: 60, outputTokens: 1_000 }));
        });
    });

    it('also before the provider answered at all, by the size of the request', async () => {
        fake.answer = () => undefined;

        await app.inRun(async (handle) => {
            const controller = new AbortController();
            const response = call(handle, { signal: controller.signal });

            response.catch(() => undefined);
            await vi.waitFor(() => expect(fake.requests).toHaveLength(1));
            controller.abort();
            await fake.requests[0]!.closed;
            await vi.waitFor(async () => expect(await handle.usage()).toEqual({
                inputTokens: Math.ceil(JSON.stringify(REQUEST).length / 4),
                outputTokens: 1_000,
            }));
        });
    });

    it('charges an answer that breaks off for all it could generate', async () => {
        fake.answer = (response) => {
            response.writeHead(200, { 'content-type': 'text/event-stream' });
            response.write(START, () => response.destroy());
        };

        await app.inRun(async (handle) => {
            await expect((await call(handle)).text()).rejects.toThrow();
            expect(await handle.usage()).toEqual({ inputTokens: 60, outputTokens: 1_000 });
        });
    });

    it('passes a 429 of the provider on with its Retry-After, and counts nothing', async () => {
        fake.answer = (response) => {
            response.writeHead(429, {
                'content-type': 'application/json', 
                'retry-after': '17', 
                'x-org': 'acme', 
            })
                .end(JSON.stringify({ type: 'error', error: { type: 'rate_limit_error', message: `slow down ${KEY}` } }));
        };

        await app.inRun(async (handle) => {
            const response = await call(handle);

            expect(response.status).toBe(429);
            expect(response.headers.get('retry-after')).toBe('17');
            expect(response.headers.has('x-org')).toBe(false);
            expect(await readClean(response)).toContain('slow down [redacted]');
            expect(await handle.usage()).toEqual({ inputTokens: 0, outputTokens: 0 });
        });
    });

    it.each([401, 403])('answers a %i of the provider with a 403 of its own', async (status) => {
        fake.answer = (response) => {
            response.writeHead(status, { 'content-type': 'application/json' }).end(`{"key":"${KEY}"}`);
        };

        await app.inRun(async (handle) => {
            const response = await call(handle);

            expect(response.status).toBe(403);
            expect(JSON.parse(await readClean(response))).toMatchObject({ error: { message: 'The model provider refused the configured key.' } });
        });
        expect(app.lines.some((line) => line.includes(`answered ${status}`))).toBe(true);
    });

    it.each([
        ['redirects', (response: Parameters<FakeAnthropic['answer']>[0]) => {
            response.writeHead(307, { location: `${fake.url}/elsewhere` }).end();
        }],
        ['is unreachable', (response: Parameters<FakeAnthropic['answer']>[0]) => {
            response.destroy();
        }],
    ])('names nothing of a provider that %s', async (_, answer) => {
        fake.answer = answer;

        await app.inRun(async (handle) => {
            const response = await call(handle);

            expect(response.status).toBe(502);
            expect(JSON.parse(await readClean(response))).toMatchObject({ error: { message: 'The model provider cannot be reached.' } });
            expect(await handle.usage()).toEqual({ inputTokens: 0, outputTokens: 0 });
        });
        expect(fake.requests).toHaveLength(1);
    });

    it.each([
        '/v1/models',
        '/v1/files',
        '/v1/messages/batches',
        '/v1/messages/',
        '/v1/%6Dessages',
        '/v1/messages/../models',
        '',
    ])('has no path %s', async (path) => {
        await app.inRun(async (handle) => {
            expect((await call(handle, { path })).status).toBe(404);
        });
        expect(fake.requests).toHaveLength(0);
    });
});
