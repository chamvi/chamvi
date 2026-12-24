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
import type { IncomingMessage, RequestListener } from 'node:http';
import { Socket, createServer as createSocketServer } from 'node:net';
import type { AddressInfo, LookupFunction, Server } from 'node:net';
import { gzipSync } from 'node:zlib';
import type { IDestinationGuard } from '@chamvi/core';
import {
    DESTINATION_MAX_REDIRECTS,
    DestinationRefusedError,
    createDestinationGuard,
    createGuardedFetch,
} from '@chamvi/core';

type Call = {
    url: string;
    method: string;
    headers: Headers;
    body: unknown;
    redirect: RequestRedirect | undefined;
};

const PUBLIC = { address: '93.184.216.34', family: 4 };

function redirectTo(location: string, status = 302): Response {
    return new Response('moved', { status, headers: { location } });
}

/** A guarded fetch over scripted answers (the last one repeats), with what the inner fetch and the guard saw. */
function world(...answers: Response[]) {
    const calls: Call[] = [];
    const guard = createDestinationGuard({ lookup: async () => [PUBLIC] });
    const assertUrl = vi.spyOn(guard, 'assertUrl');
    const inner = vi.fn<typeof fetch>(async (input, init) => {
        calls.push({
            url: input instanceof Request ? input.url : String(input),
            method: init?.method ?? 'GET',
            headers: new Headers(init?.headers),
            body: init?.body,
            redirect: init?.redirect,
        });

        return answers[Math.min(calls.length, answers.length) - 1]!;
    });

    return {
        calls,
        assertUrl,
        inner,
        guarded: createGuardedFetch(inner, guard),
    };
}

const ok = () => new Response('ok');

describe('createGuardedFetch', () => {
    it('checks the URL before the request and sends nothing when refused', async () => {
        const { guarded, inner } = world(ok());

        await expect(guarded('http://127.0.0.1/')).rejects.toBeInstanceOf(DestinationRefusedError);
        expect(inner).not.toHaveBeenCalled();
    });

    it('follows a 302 by hand, checking each hop', async () => {
        const cancel = vi.fn();
        const first = new Response(new ReadableStream({ cancel }), { status: 302, headers: { location: '/next' } });
        const {
            guarded,
            calls,
            assertUrl,
        } = world(first, ok());
        const response = await guarded('https://a.example/start');

        expect(await response.text()).toBe('ok');
        expect(calls.map(({ url, redirect }) => [url, redirect])).toEqual([
            ['https://a.example/start', 'manual'],
            ['https://a.example/next', 'manual'],
        ]);
        expect(assertUrl).toHaveBeenCalledTimes(2);
        expect(cancel).toHaveBeenCalledTimes(1);
    });

    it('refuses a redirect to a private address after the first hop', async () => {
        const { guarded, calls } = world(redirectTo('http://169.254.169.254/latest'), ok());

        await expect(guarded('https://a.example/')).rejects.toMatchObject({ reason: 'private' });
        expect(calls).toHaveLength(1);
    });

    it.each(['ftp://a.example/', 'https://user:pass@a.example/', 'http://'])('refuses a redirect to %s', async (location) => {
        const { guarded, calls } = world(redirectTo(location), ok());

        await expect(guarded('https://a.example/')).rejects.toMatchObject({ reason: 'redirect' });
        expect(calls).toHaveLength(1);
    });

    it('drops authorization and cookie when a redirect changes the origin, keeps them on the same origin', async () => {
        const { guarded, calls } = world(
            redirectTo('/same'),
            redirectTo('https://b.example/'),
            redirectTo('https://a.example/back'),
            ok(),
        );

        await guarded('https://a.example/', {
            headers: {
                Authorization: 'Basic x',
                Cookie: 'a=b',
                'Proxy-Authorization': 'Basic y',
                Accept: 'text/xml',
            },
        });

        // dropped once, they do not come back with the first origin
        expect(calls.map(({ headers }) => headers.get('authorization'))).toEqual(['Basic x', 'Basic x', null, null]);
        expect(calls.map(({ headers }) => headers.get('cookie'))).toEqual(['a=b', 'a=b', null, null]);
        expect(calls.map(({ headers }) => headers.get('proxy-authorization'))).toEqual(['Basic y', 'Basic y', null, null]);
        expect(calls.map(({ headers }) => headers.get('accept'))).toEqual(Array.from({ length: 4 }, () => 'text/xml'));
    });

    it.each([
        [303, 'PUT', 'GET'],
        [303, 'HEAD', 'HEAD'],
        [301, 'POST', 'GET'],
        [302, 'POST', 'GET'],
        [302, 'PROPFIND', 'PROPFIND'],
        [307, 'POST', 'POST'],
        [308, 'PUT', 'PUT'],
    ])('a %i of a %s is followed with %s', async (status, method, expected) => {
        const { guarded, calls } = world(redirectTo('/next', status), ok());
        const body = method === 'HEAD' ? undefined : 'payload';

        await guarded('https://a.example/', {
            method,
            headers: { 'content-type': 'text/plain' },
            ...(body && { body }),
        });

        const isKept = expected === method;

        expect(calls[1]).toMatchObject({ method: expected, body: isKept ? body : undefined });
        expect(calls[1]?.headers.get('content-type')).toBe(isKept ? 'text/plain' : null);
    });

    it('stops after DESTINATION_MAX_REDIRECTS hops with reason redirect', async () => {
        const { guarded, calls } = world(redirectTo('/again'));

        await expect(guarded('https://a.example/')).rejects.toMatchObject({ reason: 'redirect' });
        expect(DESTINATION_MAX_REDIRECTS).toBe(5);
        expect(calls).toHaveLength(DESTINATION_MAX_REDIRECTS + 1);
    });

    it.each(['manual', 'error'] as const)('passes a caller redirect mode of %s through unchanged after checking the URL', async (redirect) => {
        const answer = redirectTo('http://10.0.0.5/');
        const {
            guarded,
            inner,
            assertUrl,
        } = world(answer);
        const init = { redirect };

        expect(await guarded('https://a.example/', init)).toBe(answer);
        expect(inner).toHaveBeenCalledExactlyOnceWith('https://a.example/', init);
        expect(assertUrl).toHaveBeenCalledTimes(1);
    });

    it('returns a redirect status without a location and a 304 as they are', async () => {
        for (const answer of [new Response(null, { status: 302 }), new Response(null, { status: 304, headers: { location: '/x' } })]) {
            const { guarded, calls } = world(answer);

            expect(await guarded('https://a.example/')).toBe(answer);
            expect(calls).toHaveLength(1);
        }
    });

    it('takes a Request with its method, headers and body over a redirect', async () => {
        const { guarded, calls } = world(redirectTo('/next', 307), ok());

        await guarded(new Request('https://a.example/', {
            method: 'POST',
            headers: { authorization: 'Basic x' },
            body: 'payload',
        }));

        expect(calls.map(({ url }) => url)).toEqual(['https://a.example/', 'https://a.example/next']);

        for (const call of calls) {
            expect(call.method).toBe('POST');
            expect(call.headers.get('authorization')).toBe('Basic x');
            expect(new TextDecoder().decode(call.body as ArrayBuffer)).toBe('payload');
        }
    });

    it('checks with the caller\'s signal', async () => {
        const { guarded, inner } = world(ok());
        const reason = new Error('stopped');

        await expect(guarded('https://a.example/', { signal: AbortSignal.abort(reason) })).rejects.toBe(reason);
        expect(inner).not.toHaveBeenCalled();
    });
});

const servers: Server[] = [];

afterEach(async () => {
    vi.restoreAllMocks();

    for (const server of servers.splice(0)) {
        const closed = Promise.withResolvers<void>();

        server.close(() => closed.resolve());
        await closed.promise;
    }
});

async function listen(server: Server): Promise<number> {
    const ready = Promise.withResolvers<void>();

    servers.push(server);
    server.listen(0, '127.0.0.1', ready.resolve);
    await ready.promise;

    return (server.address() as AddressInfo).port;
}

/** A guard that judged every host public and found it at `address`: the local listener stands in for a public server. */
function guardAt(address = '127.0.0.1'): IDestinationGuard {
    return {
        assertHost: async () => [address],
        assertUrl: async () => [address],
    };
}

/** A local http server with the guarded real fetch; `.invalid` names resolve nowhere, so only a pinned connect reaches it. */
async function realWorld(listener: RequestListener) {
    const requests: IncomingMessage[] = [];
    const port = await listen(createServer((request, response) => {
        requests.push(request);
        listener(request, response);
    }));

    return {
        requests,
        origin: `http://pinned.invalid:${port}`,
        guarded: createGuardedFetch(fetch, guardAt()),
    };
}

describe('createGuardedFetch over the global fetch', () => {
    it('never connects to the address a name answers after the check', async () => {
        const listener = vi.fn<RequestListener>((_request, response) => {
            response.end('internal');
        });
        const port = await listen(createServer(listener));
        const lookup = vi.fn()
            .mockResolvedValueOnce([PUBLIC])
            .mockResolvedValue([{ address: '127.0.0.1', family: 4 }]);
        const connected: string[] = [];

        // records where the socket would go instead of leaving the machine
        vi.spyOn(Socket.prototype, 'connect').mockImplementation(function connect(this: Socket, ...args: unknown[]) {
            const [options] = args.flat() as { host: string; lookup: LookupFunction }[];

            options!.lookup(options!.host, { all: true }, (_error, addresses) => {
                connected.push(...(addresses as { address: string }[]).map((entry) => entry.address));
            });
            this.destroy(new Error('not connected in a test'));

            return this;
        });

        await expect(createGuardedFetch(fetch, createDestinationGuard({ lookup }))(`http://rebind.invalid:${port}/`)).rejects.toThrow('fetch failed');
        expect(connected).toEqual([PUBLIC.address]);
        expect(lookup).toHaveBeenCalledTimes(1);
        expect(listener).not.toHaveBeenCalled();
    });

    it('checks and pins every redirect hop', async () => {
        const { origin, requests } = await realWorld((_request, response) => {
            response.writeHead(302, { location: '/next' }).end();
        });
        const guard = guardAt();
        const assertUrl = vi.spyOn(guard, 'assertUrl')
            .mockResolvedValueOnce(['127.0.0.1'])
            .mockRejectedValueOnce(new DestinationRefusedError('private'));

        await expect(createGuardedFetch(fetch, guard)(origin)).rejects.toMatchObject({ reason: 'private' });
        expect(assertUrl).toHaveBeenCalledTimes(2);
        expect(requests).toHaveLength(1);
    });

    it('connects to the checked address under the original host name', async () => {
        const {
            guarded,
            origin,
            requests,
        } = await realWorld((_request, response) => {
            response.writeHead(201, { 'x-answer': 'yes', 'set-cookie': ['a=1', 'b=2'] }).end('hello');
        });
        const response = await guarded(`${origin}/a?b=c#hash`, { headers: { 'x-ask': 'please', host: 'other.example' } });

        expect(response.status).toBe(201);
        expect(response.url).toBe(`${origin}/a?b=c`);
        expect(response.headers.get('x-answer')).toBe('yes');
        expect(response.headers.getSetCookie()).toEqual(['a=1', 'b=2']);
        expect(await response.text()).toBe('hello');
        expect(requests[0]?.url).toBe('/a?b=c');
        expect(requests[0]?.headers).toMatchObject({ host: new URL(origin).host, 'x-ask': 'please' });
    });

    it('asks TLS for the original host name', async () => {
        const hello = Promise.withResolvers<Buffer>();
        const port = await listen(createSocketServer((socket) => {
            socket.on('error', () => undefined);
            socket.once('data', (data) => {
                hello.resolve(Buffer.from(data));
                socket.destroy();
            });
        }));

        await expect(createGuardedFetch(fetch, guardAt())(`https://pinned.invalid:${port}/`)).rejects.toThrow('fetch failed');
        // the server name of a ClientHello is not encrypted
        expect((await hello.promise).toString('latin1')).toContain('pinned.invalid');
    });

    it('sends the method and body, and follows a redirect with them', async () => {
        const bodies: string[] = [];
        const {
            guarded,
            origin,
            requests,
        } = await realWorld(async (request, response) => {
            bodies.push(Buffer.concat(await request.toArray()).toString());
            response.writeHead(request.url === '/' ? 307 : 200, { location: '/next' }).end();
        });

        expect((await guarded(`${origin}/`, { method: 'PROPFIND', body: '<a/>' })).status).toBe(200);
        expect(requests.map(({ method, url }) => [method, url])).toEqual([['PROPFIND', '/'], ['PROPFIND', '/next']]);
        expect(requests[0]?.headers['content-length']).toBe('4');
        expect(bodies).toEqual(['<a/>', '<a/>']);
    });

    it('returns a redirect for manual and rejects it for error', async () => {
        const { guarded, origin } = await realWorld((_request, response) => {
            response.writeHead(302, { location: '/next' }).end();
        });
        const response = await guarded(origin, { redirect: 'manual' });

        expect([response.status, response.headers.get('location')]).toEqual([302, '/next']);
        await expect(guarded(origin, { redirect: 'error' })).rejects.toThrow('fetch failed');
    });

    it('decodes a gzip body and answers a bodiless status', async () => {
        const { guarded, origin } = await realWorld((request, response) => {
            if (request.url === '/none') {
                response.writeHead(204).end();

                return;
            }

            response.writeHead(200, { 'content-encoding': 'gzip' }).end(gzipSync('unpacked'));
        });

        expect(await (await guarded(origin)).text()).toBe('unpacked');
        expect((await guarded(`${origin}/none`)).body).toBeNull();
    });

    it('ends with the abort reason before the answer and while the body is read', async () => {
        const { guarded, origin } = await realWorld((request, response) => {
            if (request.url === '/body') {
                response.writeHead(200).write('first');
            }
        });
        const reason = new Error('stopped');
        const waiting = new AbortController();
        const pending = guarded(origin, { signal: waiting.signal });

        setTimeout(() => waiting.abort(reason), 20);
        await expect(pending).rejects.toBe(reason);

        const reading = new AbortController();
        const response = await guarded(`${origin}/body`, { signal: reading.signal });
        const text = response.text();

        reading.abort(reason);
        await expect(text).rejects.toBe(reason);
    });

    it('goes through a proxy of proxyEnv, which connects itself', async () => {
        const seen: string[] = [];
        const port = await listen(createServer((request, response) => {
            seen.push(request.url!);
            response.end('proxied');
        }));
        const guarded = createGuardedFetch(fetch, guardAt('93.184.216.34'), { proxyEnv: { HTTP_PROXY: `http://127.0.0.1:${port}` } });

        expect(await (await guarded('http://pinned.invalid/a')).text()).toBe('proxied');
        expect(seen).toEqual(['http://pinned.invalid/a']);
    });

    it('refuses to connect when a guard names no address', async () => {
        const guard = { ...guardAt(), assertUrl: async () => [] };

        await expect(createGuardedFetch(fetch, guard)('http://pinned.invalid/')).rejects.toMatchObject({ reason: 'unresolved' });
    });
});
