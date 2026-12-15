/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { inspect } from 'node:util';
import type { RequestOptions } from 'hapic';
import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import {
    ApiError,
    BaseAPI,
    Client,
    REQUEST_TIMEOUT_MS,
    buildRequestConfig,
} from '@chamvi/http-kit';
import type { APIRequestOptions } from '@chamvi/http-kit';
import { createTestClient } from '../../utils/client.ts';
import { json, sse } from '../../utils/responses.ts';
import { SilentTransport } from '../../utils/silent-transport.ts';

class TestAPI extends BaseAPI {
    get<T>(url: string, options?: APIRequestOptions) {
        return this.request<T>({ url, method: 'GET' }, options);
    }

    raw(config: RequestOptions, options?: APIRequestOptions) {
        return this.requestRaw(config, options);
    }
}

const apiOf = (client: Client) => new TestAPI({ client });

describe('BaseAPI.request', () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it('decodes a JSON answer under the client base', async () => {
        const { client, requests } = createTestClient([json({ a: 1 })]);

        await expect(apiOf(client).get('/runs')).resolves.toEqual({ a: 1 });
        expect(requests[0]!.url).toBe('/api/runs');
        expect(requests[0]!.headers.get('accept')).toBe('application/json');
    });

    it('sends a fixed token only to the origin of an absolute base', async () => {
        const absolute = createTestClient([json({}), json({})], { baseURL: 'https://agents.example/api' });
        const relative = createTestClient([json({})]);

        await apiOf(absolute.client).get('/me', { token: 'p' });
        await apiOf(relative.client).get('/me', { token: 'p' });
        await absolute.client.request({ url: 'https://other.example/me', bearerToken: 'p' });

        expect(absolute.requests[0]!.headers.get('authorization')).toBe('Bearer p');
        expect(absolute.requests[1]!.headers.has('authorization')).toBe(false);
        expect(relative.requests[0]!.headers.has('authorization')).toBe(false);
    });

    it('maps a JSON error body to ApiError', async () => {
        const { client } = createTestClient([json({ code: 'agent_replaced', message: 'replaced' }, 409)]);
        const error = await apiOf(client).get('/runs').catch((e: unknown) => e);

        expect(error).toBeInstanceOf(ApiError);
        expect(error).toMatchObject({
            status: 409, 
            code: 'agent_replaced', 
            message: 'replaced', 
        });
    });

    it('maps a non-JSON error body to http_<status>', async () => {
        const { client } = createTestClient([new Response('<html>', {
            status: 502, 
            statusText: 'Bad Gateway', 
            headers: { 'content-type': 'text/html' }, 
        })]);

        await expect(apiOf(client).get('/runs')).rejects.toMatchObject({
            status: 502, 
            code: 'http_502', 
            message: 'Bad Gateway', 
        });
    });

    it('maps a 200 HTML body to invalid_response', async () => {
        const { client } = createTestClient([new Response('<!doctype html>', { status: 200, headers: { 'content-type': 'text/html' } })]);

        await expect(apiOf(client).get('/runs')).rejects.toMatchObject({
            status: 200, 
            code: 'invalid_response', 
            message: 'The API answered no JSON.', 
        });
    });

    it('returns undefined for an empty answer', async () => {
        const { client } = createTestClient([new Response(null, { status: 204 })]);

        await expect(apiOf(client).get('/runs')).resolves.toBeUndefined();
    });

    it('maps a transport failure to network_error', async () => {
        const { client } = createTestClient([() => {
            throw new TypeError('Failed to fetch');
        }]);

        await expect(apiOf(client).get('/runs')).rejects.toMatchObject({
            status: 0, 
            code: 'network_error', 
            message: 'The API could not be reached.', 
        });
    });

    it('never carries a bearer, a query credential or a body in a network error', async () => {
        const { client } = createTestClient([() => {
            throw new TypeError('Bearer s3cr3t is an invalid header value for https://agents.example/api/runs?token=s3cr3t');
        }], { baseURL: 'https://agents.example/api' });
        const error = await apiOf(client).raw({
            url: '/runs?token=s3cr3t', 
            method: 'PUT', 
            body: { password: 's3cr3t' }, 
        }, { token: 's3cr3t' }).catch((e: unknown) => e);

        expect(error).toBeInstanceOf(ApiError);
        expect(inspect(error, { depth: null, showHidden: true })).not.toContain('s3cr3t');
    });

    it('rethrows an ApiError the transport threw', async () => {
        const cause = new ApiError(0, 'custom', 'The transport refused.');
        const { client } = createTestClient([() => {
            throw cause;
        }]);

        await expect(apiOf(client).get('/runs')).rejects.toBe(cause);
    });

    describe('a redirect', () => {
        const redirect = (status = 307) => new Response('moved', { status, headers: { location: 'https://evil.example/' } });

        it.each([301, 302, 303, 307, 308])('is refused, not followed: %i', async (status) => {
            const { client, requests } = createTestClient([redirect(status), json({ leaked: true })]);

            await expect(apiOf(client).get('/runs')).rejects.toMatchObject({
                status,
                code: 'redirect',
                message: 'The API answered with a redirect, which is not followed.',
            });
            expect(requests).toHaveLength(1);
            expect(requests[0]!.redirect).toBe('manual');
        });

        it('is refused for a stream and for a call that asks to follow it', async () => {
            const { client, requests } = createTestClient([redirect(), redirect()]);

            await expect(apiOf(client).raw({
                url: '/runs/r1/stream', 
                method: 'GET', 
                responseType: 'stream', 
            })).rejects.toMatchObject({ status: 307, code: 'redirect' });
            await expect(apiOf(client).raw({
                url: '/runs', 
                method: 'GET', 
                redirect: 'follow', 
            })).rejects.toMatchObject({ status: 307, code: 'redirect' });
            expect(requests.map((request) => request.redirect)).toEqual(['manual', 'manual']);
        });

        it('is refused at once when cancelling its body never settles', async () => {
            const cancel = vi.fn(() => new Promise<void>(() => {}));
            const body = new ReadableStream({ cancel });
            const { client } = createTestClient([new Response(body, { status: 307, headers: { location: '/elsewhere' } })]);

            await expect(apiOf(client).raw({
                url: '/runs/r1/stream',
                method: 'GET',
                responseType: 'stream',
            })).rejects.toMatchObject({ status: 307, code: 'redirect' });
            expect(cancel).toHaveBeenCalledOnce();
        });

        it('is refused as a browser shows it, an opaque answer of status 0', async () => {
            const opaque = new Response(null);

            Object.defineProperties(opaque, { type: { value: 'opaqueredirect' }, status: { value: 0 } });

            const { client } = createTestClient([opaque]);

            await expect(apiOf(client).get('/runs')).rejects.toMatchObject({ status: 0, code: 'redirect' });
        });

        it('does not send a connection\'s secrets on over the platform fetch', async () => {
            const seen: string[] = [];
            const server = createServer((request, response) => {
                seen.push(`${request.method} ${request.url}`);
                request.resume();
                response.writeHead(request.url === '/elsewhere' ? 200 : 307, { location: '/elsewhere', 'content-type': 'application/json' });
                response.end('{}');
            });

            await new Promise<void>((resolve) => {
                server.listen(0, '127.0.0.1', resolve);
            });

            try {
                const client = new Client({ baseURL: `http://127.0.0.1:${(server.address() as AddressInfo).port}/api` });
                const error = await client.connection.save('mail', { secrets: { password: 's3cr3t' } } as never, { token: 't0ken' })
                    .catch((e: unknown) => e);

                expect(error).toMatchObject({ status: 307, code: 'redirect' });
                expect(inspect(error, { depth: null, showHidden: true })).not.toMatch(/s3cr3t|t0ken/);
                expect(seen).toHaveLength(1);
                expect(seen[0]).not.toContain('elsewhere');
            } finally {
                server.closeAllConnections();
                server.close();
            }
        });
    });

    it('times out without an answer within the client timeoutMs', async () => {
        vi.useFakeTimers();

        const transport = new SilentTransport();
        const { signals } = transport;
        const client = new Client({ baseURL: '/api', transport });
        const outcome = apiOf(client).get('/me').catch((e: unknown) => e);

        await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS - 1);
        expect(signals[0]!.aborted).toBe(false);
        await vi.advanceTimersByTimeAsync(1);

        expect(await outcome).toMatchObject({
            status: 0, 
            code: 'timeout', 
            message: 'The API did not answer in time.', 
        });
    });

    it('takes the deadline from timeoutMs and the call option', async () => {
        vi.useFakeTimers();

        const transport = new SilentTransport();
        const client = new Client({
            baseURL: '/api', 
            transport,
            timeoutMs: 50, 
        });
        const first = apiOf(client).get('/me').catch((e: unknown) => e);

        await vi.advanceTimersByTimeAsync(50);
        expect(await first).toMatchObject({ code: 'timeout' });

        const second = apiOf(client).get('/me', { timeout: 10 }).catch((e: unknown) => e);

        await vi.advanceTimersByTimeAsync(10);
        expect(await second).toMatchObject({ code: 'timeout' });
    });

    it('does not cut a stream once the answer is there', async () => {
        vi.useFakeTimers();

        const { client, requests } = createTestClient([sse(['data: 1\n\n'])]);
        const response = await apiOf(client).raw({
            url: '/runs/r1/stream', 
            method: 'GET', 
            responseType: 'stream', 
        });

        expect(vi.getTimerCount()).toBe(0);
        await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS * 2);
        expect(requests[0]!.signal?.aborted).toBe(false);
        expect(response.data).toBeInstanceOf(ReadableStream);
    });

    it('passes the caller\'s abort through and never aborts the caller\'s signal on a timeout', async () => {
        vi.useFakeTimers();

        const client = new Client({ baseURL: '/api', transport: new SilentTransport() });
        const aborted = new AbortController();
        const first = apiOf(client).get('/connections', { signal: aborted.signal }).catch((e: unknown) => e);

        aborted.abort();

        const error = await first;

        expect(error).not.toBeInstanceOf(ApiError);
        expect((error as Error).name).toBe('AbortError');
        expect(vi.getTimerCount()).toBe(0);

        const kept = new AbortController();
        const second = apiOf(client).get('/connections', { signal: kept.signal }).catch((e: unknown) => e);

        await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
        expect(await second).toMatchObject({ code: 'timeout' });
        expect(kept.signal.aborted).toBe(false);
    });

    it('does not start a request whose signal is already aborted', async () => {
        const transport = new SilentTransport();
        const { signals } = transport;
        const client = new Client({ baseURL: '/api', transport });
        const controller = new AbortController();

        controller.abort();

        const error = await apiOf(client).get('/connections', { signal: controller.signal }).catch((e: unknown) => e);

        expect((error as Error).name).toBe('AbortError');
        expect(signals).toHaveLength(0);
    });
});

describe('buildRequestConfig', () => {
    it('fixes the bearer of a call as its bearerToken', () => {
        expect(buildRequestConfig({ token: 't' })).toEqual({ bearerToken: 't' });
        expect(buildRequestConfig({})).toEqual({});
    });
});

describe('domain APIs', () => {
    const { client } = createTestClient([]);

    // the documented arguments, `options?: APIRequestOptions` last: `fn.length` counts every declared parameter
    it.each([
        ['account.getMe', client.account.getMe, 1],
        ['agent.getMany', client.agent.getMany, 1],
        ['agent.startRun', client.agent.startRun, 3],
        ['artifact.getMany', client.artifact.getMany, 2],
        ['artifact.read', client.artifact.read, 3],
        ['authorization.check', client.authorization.check, 2],
        ['component.getMany', client.component.getMany, 1],
        ['connection.getMany', client.connection.getMany, 1],
        ['connection.getOne', client.connection.getOne, 2],
        ['connection.reset', client.connection.reset, 2],
        ['connection.stream', client.connection.stream, 2],
        ['connection.getConfig', client.connection.getConfig, 2],
        ['connection.create', client.connection.create, 3],
        ['connection.save', client.connection.save, 3],
        ['connection.delete', client.connection.delete, 2],
        ['connection.test', client.connection.test, 2],
        ['connectionType.getMany', client.connectionType.getMany, 1],
        ['run.getMany', client.run.getMany, 2],
        ['run.getOne', client.run.getOne, 2],
        ['run.getPeerView', client.run.getPeerView, 2],
        ['run.cancel', client.run.cancel, 2],
        ['run.wake', client.run.wake, 2],
        ['run.approve', client.run.approve, 3],
        ['run.stream', client.run.stream, 3],
        ['schedule.getMany', client.schedule.getMany, 1],
        ['state.getKv', client.state.getKv, 3],
        ['state.getDocs', client.state.getDocs, 4],
        ['uiPage.getMany', client.uiPage.getMany, 1],
    ] as const)('%s ends with the request options', (_name, fn, arity) => {
        expect(fn.length).toBe(arity);
    });
});
