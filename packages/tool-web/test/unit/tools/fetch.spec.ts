/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { createServer } from 'node:http';
import type { RequestListener, Server } from 'node:http';
import { Socket } from 'node:net';
import type { AddressInfo, LookupFunction } from 'node:net';
import { Readable } from 'node:stream';
import { deflateSync } from 'node:zlib';
import type { Tool } from 'ai';
import type { ChamviError } from '@chamvi/errors';
import type { ToolTrust } from '@chamvi/core';
import { ValidationError } from '@chamvi/errors';
import { ControllableClock } from '@chamvi/test-kit';
import {
    WEB_FETCH_MAX_CHARS,
    WEB_MAX_REDIRECTS,
    WEB_REQUEST_ERROR_CODE,
    webTools,
} from '@chamvi/tool-web';
import type { WebFetchResult, WebToolsOptions } from '@chamvi/tool-web';
import { callTool, toolContext } from '../../utils/context.ts';
import {
    createFakeWeb,
    hang,
    html,
    redirect,
    text,
} from '../../utils/web.ts';

function setup(options: WebToolsOptions = {}) {
    const web = createFakeWeb();
    const clock = new ControllableClock();
    const tools = webTools({
        client: web.client,
        lookup: web.lookup,
        clock,
        ...options,
    });
    const ctx = toolContext('run-1');
    const fetchPage = (input: unknown) => callTool<WebFetchResult>(tools, 'web_fetch', input, ctx);

    return {
        web,
        clock,
        fetchPage,
    };
}

function codeOf(error: unknown): string | undefined {
    return (error as ChamviError).code;
}

const PAGE = '<html><head><title>Changelog</title></head><body><main><h2>1.2.0</h2><p>Fixed <a href="/i/1">#1</a>.</p></main></body></html>';

describe('web_fetch', () => {
    it('classifies page contents as untrusted and leaves request URLs ungated', () => {
        const tool = webTools().web_fetch as Tool & { trust: ToolTrust };

        expect(tool.trust).toEqual({ taint: true });
    });

    it('returns a page as markdown with its title', async () => {
        const { web, fetchPage } = setup();

        web.routes.set('https://example.com/changelog', html(PAGE));

        expect(await fetchPage({ url: 'https://example.com/changelog' })).toEqual({
            url: 'https://example.com/changelog',
            status: 200,
            contentType: 'text/html; charset=utf-8',
            format: 'markdown',
            title: 'Changelog',
            content: '## 1.2.0\n\nFixed [#1](https://example.com/i/1).',
            offset: 0,
            totalChars: 46,
            truncated: false,
        });
    });

    it('returns plain text and the raw body on request', async () => {
        const { web, fetchPage } = setup();

        web.routes.set('https://example.com/changelog', html(PAGE));

        const text = await fetchPage({ url: 'https://example.com/changelog', format: 'text' });

        expect(text.content).toBe('1.2.0\n\nFixed #1.');
        expect(text.format).toBe('text');

        const raw = await fetchPage({ url: 'https://example.com/changelog', format: 'raw' });

        expect(raw.content).toBe(PAGE);
        expect(raw.title).toBeUndefined();
    });

    it('passes text formats through unconverted', async () => {
        const { web, fetchPage } = setup();

        web.routes.set('https://example.com/CHANGELOG.md', html('# 1.0.0\n\n- <b>bold</b>', 'text/markdown'));
        web.routes.set('https://example.com/data.json', html('{"a":1}', 'application/json'));

        expect((await fetchPage({ url: 'https://example.com/CHANGELOG.md' })).content).toBe('# 1.0.0\n\n- <b>bold</b>');
        expect((await fetchPage({ url: 'https://example.com/data.json' })).content).toBe('{"a":1}');
    });

    it('pages through a long document by offset', async () => {
        const { web, fetchPage } = setup();
        const long = 'a'.repeat(WEB_FETCH_MAX_CHARS + 10);

        web.routes.set('https://example.com/long.txt', html(long, 'text/plain'));

        const first = await fetchPage({ url: 'https://example.com/long.txt' });

        expect(first.content).toHaveLength(WEB_FETCH_MAX_CHARS);
        expect(first.totalChars).toBe(WEB_FETCH_MAX_CHARS + 10);
        expect(first.nextOffset).toBe(WEB_FETCH_MAX_CHARS);

        const second = await fetchPage({ url: 'https://example.com/long.txt', offset: first.nextOffset });

        expect(second.content).toBe('a'.repeat(10));
        expect(second.offset).toBe(WEB_FETCH_MAX_CHARS);
        expect(second.nextOffset).toBeUndefined();
    });

    it('never cuts a surrogate pair', async () => {
        const { web, fetchPage } = setup();

        web.routes.set('https://example.com/emoji.txt', html(`${'a'.repeat(WEB_FETCH_MAX_CHARS - 1)}😀b`, 'text/plain'));

        const first = await fetchPage({ url: 'https://example.com/emoji.txt' });

        expect(first.content).toHaveLength(WEB_FETCH_MAX_CHARS - 1);
        expect(first.nextOffset).toBe(WEB_FETCH_MAX_CHARS - 1);
    });

    it('refuses an offset past the end', async () => {
        const { web, fetchPage } = setup();

        web.routes.set('https://example.com/short.txt', html('short', 'text/plain'));

        await expect(fetchPage({ url: 'https://example.com/short.txt', offset: 6 })).rejects.toThrow(ValidationError);
    });

    it('reports a body cut at maxBytes', async () => {
        const { web, fetchPage } = setup({ maxBytes: 4 });

        web.routes.set('https://example.com/short.txt', html('longer', 'text/plain'));

        const result = await fetchPage({ url: 'https://example.com/short.txt' });

        expect(result.content).toBe('long');
        expect(result.truncated).toBe(true);
    });

    it('refuses a binary response', async () => {
        const { web, fetchPage } = setup();

        web.routes.set('https://example.com/logo.png', html('PNG', 'image/png'));

        const error = await fetchPage({ url: 'https://example.com/logo.png' }).catch((e: unknown) => e);

        expect((error as ChamviError).code).toBe('web_request');
        expect((error as Error).message).toMatch(/image\/png/);
    });

    it('refuses private addresses unless allowUrl allows them', async () => {
        const { web, fetchPage } = setup();

        web.dns.set('localhost', [{ address: '127.0.0.1', family: 4 }]);

        await expect(fetchPage({ url: 'http://localhost/' })).rejects.toThrow(ValidationError);
        expect(web.calls).toEqual([]);

        const open = setup({ allowUrl: () => true });

        open.web.dns.set('localhost', [{ address: '127.0.0.1', family: 4 }]);
        open.web.routes.set('http://localhost/', html('<p>local</p>'));
        expect((await open.fetchPage({ url: 'http://localhost/' })).content).toBe('local');
    });

    it('follows redirects, checking every target', async () => {
        const { web, fetchPage } = setup();

        web.routes.set('https://example.com/a', redirect('/b', 301));
        web.routes.set('https://example.com/b', redirect('https://other.example/c'));
        web.routes.set('https://other.example/c', text('done'));

        expect(await fetchPage({ url: 'https://example.com/a' })).toMatchObject({ url: 'https://other.example/c', content: 'done' });
        expect(web.lookups).toEqual(['example.com', 'example.com', 'other.example']);
    });

    it('follows a redirect from https to http: the request carries no credentials and no body', async () => {
        const { web, fetchPage } = setup();

        web.routes.set('https://example.com/a', redirect('http://example.com/b'));
        web.routes.set('http://example.com/b', text('done'));

        expect(await fetchPage({ url: 'https://example.com/a' })).toMatchObject({ url: 'http://example.com/b', content: 'done' });
    });

    it('answers a malformed redirect target as a web_request tool error', async () => {
        const { web, fetchPage } = setup();

        web.routes.set('https://example.com/a', redirect('http://['));

        const error = await fetchPage({ url: 'https://example.com/a' }).catch((e: unknown) => e);

        expect(codeOf(error)).toBe(WEB_REQUEST_ERROR_CODE);
        expect((error as Error).message).toMatch(/redirect/i);
    });

    it('refuses a redirect to a private address before requesting it', async () => {
        const { web, fetchPage } = setup();

        web.dns.set('metadata.internal', [{ address: '169.254.169.254', family: 4 }]);
        web.routes.set('https://example.com/a', redirect('http://metadata.internal/latest'));

        await expect(fetchPage({ url: 'https://example.com/a' })).rejects.toThrow(ValidationError);
        expect(web.calls).toEqual(['https://example.com/a']);
    });

    it(`stops after ${WEB_MAX_REDIRECTS} redirects`, async () => {
        const { web, fetchPage } = setup();

        web.routes.set('https://example.com/loop', redirect('/loop'));

        const error = await fetchPage({ url: 'https://example.com/loop' }).catch((e: unknown) => e);

        expect(codeOf(error)).toBe(WEB_REQUEST_ERROR_CODE);
        expect(web.calls).toHaveLength(WEB_MAX_REDIRECTS + 1);
    });

    it('answers an error status and a failed request as a web_request tool error', async () => {
        const { web, fetchPage } = setup();

        web.routes.set('https://example.com/gone', text('gone', 410));
        web.routes.set('https://example.com/down', () => {
            throw new TypeError('fetch failed');
        });

        const gone = await fetchPage({ url: 'https://example.com/gone' }).catch((e: unknown) => e);

        expect(codeOf(gone)).toBe(WEB_REQUEST_ERROR_CODE);
        expect((gone as Error).message).toMatch(/410/);

        const down = await fetchPage({ url: 'https://example.com/down' }).catch((e: unknown) => e);

        expect(codeOf(down)).toBe(WEB_REQUEST_ERROR_CODE);
        expect((down as Error).message).toMatch(/fetch failed/);
    });

    it('gives up after timeoutMs on the clock', async () => {
        const {
            web,
            clock,
            fetchPage,
        } = setup({ timeoutMs: 5_000 });

        web.routes.set('https://example.com/slow', hang);

        const pending = fetchPage({ url: 'https://example.com/slow' }).catch((e: unknown) => e);

        await vi.waitFor(() => expect(web.calls).toHaveLength(1));
        clock.advance(5_000);

        const error = await pending;

        expect(codeOf(error)).toBe(WEB_REQUEST_ERROR_CODE);
        expect((error as Error).message).toMatch(/5000ms/);
    });

    it('checks its input', async () => {
        const { fetchPage } = setup();

        await expect(fetchPage({})).rejects.toThrow(ValidationError);
        await expect(fetchPage({ url: 'https://example.com', format: 'pdf' })).rejects.toThrow(ValidationError);
        await expect(fetchPage({ url: 'https://example.com', offset: -1 })).rejects.toThrow(ValidationError);
        await expect(fetchPage('https://example.com')).rejects.toThrow(ValidationError);
    });
});

describe('the default client', () => {
    const PUBLIC_ADDRESS = '93.184.215.14';

    it('connects to a checked address, never to what the name answers later', async () => {
        const answers = [PUBLIC_ADDRESS, PUBLIC_ADDRESS, '127.0.0.1'];
        const lookup = vi.fn(async () => [{ address: answers.shift() ?? '127.0.0.1', family: 4 }]);
        const connected: string[] = [];
        const connect = vi.spyOn(Socket.prototype, 'connect').mockImplementation(function record(this: Socket, ...args: unknown[]) {
            const [options] = args.flat() as { host: string; lookup: LookupFunction }[];

            options!.lookup(options!.host, { all: true }, (_error, addresses) => {
                connected.push(...(addresses as { address: string }[]).map((entry) => entry.address));
            });
            this.destroy(new Error('not connected in a test'));

            return this;
        });

        try {
            const { fetchPage } = setup({ client: undefined, lookup });
            const first = await fetchPage({ url: 'http://rebind.invalid/' }).catch((error: unknown) => error);

            expect(codeOf(first)).toBe(WEB_REQUEST_ERROR_CODE);
            expect(connected).toEqual([PUBLIC_ADDRESS]);

            // public to checkUrl(), private to the client's own check
            answers.splice(0, answers.length, PUBLIC_ADDRESS);

            const second = await fetchPage({ url: 'http://rebind.invalid/' }).catch((error: unknown) => error);

            expect(codeOf(second)).toBe(WEB_REQUEST_ERROR_CODE);
            expect(connected).toEqual([PUBLIC_ADDRESS]);
        } finally {
            connect.mockRestore();
        }
    });

    it('reaches a private address allowUrl allows', async () => {
        const server = createServer((_request, response) => {
            response.writeHead(200, { 'content-type': 'text/plain' }).end('intranet');
        });

        await new Promise<void>((resolve) => {
            server.listen(0, '127.0.0.1', resolve);
        });

        try {
            const { port } = server.address() as AddressInfo;
            const { fetchPage } = setup({ client: undefined, allowUrl: () => true });

            expect((await fetchPage({ url: `http://127.0.0.1:${port}/` })).content).toBe('intranet');
        } finally {
            server.close();
        }
    });

    describe('behind a proxy of the environment', () => {
        const PROXY_VARIABLES = ['http_proxy', 'https_proxy', 'no_proxy', 'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY'];
        const proxies: Server[] = [];

        afterEach(() => {
            vi.unstubAllEnvs();

            for (const proxy of proxies.splice(0)) {
                proxy.close();
            }
        });

        /** Only `env` of the proxy variables is set. */
        function stubProxyEnv(env: Record<string, string>) {
            for (const name of PROXY_VARIABLES) {
                vi.stubEnv(name, env[name]);
            }
        }

        /** A proxy that answers http requests with `listener` and refuses tunnels, with what it was asked for. */
        async function startProxy(listener: RequestListener = (_request, response) => {
            response.writeHead(200, { 'content-type': 'text/plain' }).end('proxied');
        }) {
            const asked: string[] = [];
            const proxy = createServer((request, response) => {
                asked.push(`${request.method} ${request.url}`);
                listener(request, response);
            });

            proxy.on('connect', (request, socket) => {
                asked.push(`CONNECT ${request.url}`);
                socket.end('HTTP/1.1 502 Bad Gateway\r\n\r\n');
            });
            proxies.push(proxy);
            await new Promise<void>((resolve) => {
                proxy.listen(0, '127.0.0.1', resolve);
            });

            return { asked, url: `http://127.0.0.1:${(proxy.address() as AddressInfo).port}` };
        }

        /** Where sockets would go, none of them opened. */
        function recordConnects(): string[] {
            const hosts: string[] = [];

            vi.spyOn(Socket.prototype, 'connect').mockImplementation(function record(this: Socket, ...args: unknown[]) {
                hosts.push((args.flat() as { host: string }[])[0]!.host);
                this.destroy(new Error('not connected in a test'));

                return this;
            });

            return hosts;
        }

        const fetchDefault = (url: string) => setup({ client: undefined }).fetchPage({ url });

        it('sends an https page through a proxy only HTTP_PROXY names', async () => {
            const proxy = await startProxy();

            stubProxyEnv({ HTTP_PROXY: proxy.url });

            await expect(fetchDefault('https://page.invalid/')).rejects.toMatchObject({ code: WEB_REQUEST_ERROR_CODE });
            expect(proxy.asked).toEqual(['CONNECT page.invalid:443']);
        });

        it('sends an http page through a proxy only HTTPS_PROXY names', async () => {
            const proxy = await startProxy();

            stubProxyEnv({ HTTPS_PROXY: proxy.url });

            expect((await fetchDefault('http://page.invalid/a')).content).toBe('proxied');
            expect(proxy.asked).toEqual(['GET http://page.invalid/a']);
        });

        it('prefers https_proxy, http_proxy, HTTPS_PROXY, HTTP_PROXY in this order for either scheme', async () => {
            const [first, other] = [await startProxy(), await startProxy()];

            stubProxyEnv({
                http_proxy: first.url,
                HTTPS_PROXY: other.url,
                HTTP_PROXY: other.url,
            });
            await fetchDefault('http://page.invalid/');
            stubProxyEnv({ https_proxy: first.url, http_proxy: other.url });
            await fetchDefault('http://page.invalid/');

            expect(first.asked).toHaveLength(2);
            expect(other.asked).toEqual([]);
        });

        it.each([
            [{}],
            [{ HTTP_PROXY: 'http://proxy.invalid', NO_PROXY: 'other.invalid,page.invalid' }],
            [{ HTTP_PROXY: 'http://proxy.invalid', NO_PROXY: '.invalid' }],
        ])('connects directly with %j', async (env) => {
            stubProxyEnv(env);

            const hosts = recordConnects();

            try {
                await expect(fetchDefault('http://page.invalid/')).rejects.toMatchObject({ code: WEB_REQUEST_ERROR_CODE });
                await expect(fetchDefault('https://page.invalid/')).rejects.toMatchObject({ code: WEB_REQUEST_ERROR_CODE });
                expect(hosts).toEqual(['page.invalid', 'page.invalid']);
            } finally {
                vi.restoreAllMocks();
            }
        });

        it('sends a URL allowUrl allows through the proxy, without resolving it', async () => {
            const proxy = await startProxy();
            const lookup = vi.fn(async () => []);

            stubProxyEnv({ HTTPS_PROXY: proxy.url });

            const { fetchPage } = setup({
                client: undefined, 
                lookup, 
                allowUrl: () => true, 
            });

            expect((await fetchPage({ url: 'http://wiki.invalid/a' })).content).toBe('proxied');
            await expect(fetchPage({ url: 'https://wiki.invalid/' })).rejects.toMatchObject({ code: WEB_REQUEST_ERROR_CODE });
            expect(proxy.asked).toEqual(['GET http://wiki.invalid/a', 'CONNECT wiki.invalid:443']);
            expect(lookup).not.toHaveBeenCalled();
        });

        it('reaches a URL allowUrl allows directly when NO_PROXY lists its host', async () => {
            const proxy = await startProxy();
            // answers as a plain server here: the path it is asked for is no absolute URL
            const wiki = await startProxy();

            stubProxyEnv({ HTTP_PROXY: proxy.url, NO_PROXY: '127.0.0.1' });

            const { fetchPage } = setup({ client: undefined, allowUrl: () => true });

            await fetchPage({ url: `${wiki.url}/a` });
            expect(wiki.asked).toEqual(['GET /a']);
            expect(proxy.asked).toEqual([]);
        });

        it('refuses a proxy it cannot use instead of connecting directly, without quoting it', async () => {
            stubProxyEnv({ HTTP_PROXY: 'socks5://user:secret@proxy.invalid' });

            const error = await fetchDefault('http://page.invalid/').catch((e: unknown) => e) as ChamviError;

            expect(error.code).toBe(WEB_REQUEST_ERROR_CODE);
            expect(error.message).toMatch(/Invalid URL protocol/);
            expect(error.message).not.toContain('secret');
        });

        it('reports a status outside the range of a Response with the page', async () => {
            const proxy = await startProxy((_request, response) => {
                response.writeHead(999, { 'content-type': 'text/plain' }).end('blocked');
            });

            stubProxyEnv({ HTTP_PROXY: proxy.url });

            expect(await fetchDefault('http://page.invalid/')).toMatchObject({ status: 999, content: 'blocked' });
        });

        it.each([
            ['deflate', (body: Buffer) => deflateSync(body)],
            ['deflate, deflate', (body: Buffer) => deflateSync(deflateSync(body))],
        ])('stops decoding a compression bomb (%s) soon after maxBytes', async (encoding, compress) => {
            const bomb = compress(Buffer.alloc(64 * 1_048_576, 'a'));
            const proxy = await startProxy((_request, response) => {
                response.writeHead(200, { 'content-type': 'text/plain', 'content-encoding': encoding }).end(bomb);
            });

            stubProxyEnv({ HTTP_PROXY: proxy.url });

            const { push } = Readable.prototype;
            let decoded = 0;

            // what the streams of node:zlib hand out, over every stage
            vi.spyOn(Readable.prototype, 'push').mockImplementation(function count(this: Readable, ...args: Parameters<typeof push>) {
                if ('bytesWritten' in this && '_handle' in this && !(this instanceof Socket)) {
                    decoded += (args[0] as Buffer | null)?.byteLength ?? 0;
                }

                return push.apply(this, args);
            });

            try {
                const { fetchPage } = setup({ client: undefined, maxBytes: 65_536 });

                expect(await fetchPage({ url: 'http://page.invalid/' })).toMatchObject({ truncated: true, totalChars: 65_536 });
                expect(decoded).toBeGreaterThanOrEqual(65_536);
                expect(decoded).toBeLessThan(1_048_576);
            } finally {
                vi.restoreAllMocks();
            }
        });

        it('returns a body in an encoding nothing decodes as it came', async () => {
            const proxy = await startProxy((_request, response) => {
                response.writeHead(200, { 'content-type': 'text/plain', 'content-encoding': 'utf-8' }).end('plain');
            });

            stubProxyEnv({ HTTP_PROXY: proxy.url });

            expect((await fetchDefault('http://page.invalid/')).content).toBe('plain');
        });
    });
});
