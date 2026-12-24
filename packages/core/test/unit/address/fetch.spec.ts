/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { 
    describe, 
    expect, 
    it, 
    vi, 
} from 'vitest';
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
