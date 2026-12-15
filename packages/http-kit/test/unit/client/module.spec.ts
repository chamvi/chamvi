/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { inspect } from 'node:util';
import { isClientError } from 'hapic';
import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { Client, REQUEST_TIMEOUT_MS, createClient } from '@chamvi/http-kit';
import { json } from '../../utils/responses.ts';
import { FakeTransport } from '../../utils/transport.ts';

describe('createClient', () => {
    it('makes bearer requests under baseURL with the default deadline', async () => {
        const transport = new FakeTransport([json({ id: 'admin', kind: 'token' })]);
        const client = createClient({
            baseURL: 'https://agents.example/api',
            transport,
            token: async () => 't',
        });

        expect(client).toBeInstanceOf(Client);
        expect(client.timeoutMs).toBe(REQUEST_TIMEOUT_MS);
        await client.account.getMe();
        expect(transport.requests[0]!.url).toBe('https://agents.example/api/me');
        expect(transport.requests[0]!.headers.get('authorization')).toBe('Bearer t');
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('calls the global fetch present at request time', async () => {
        const client = createClient({ baseURL: '/api', token: async () => undefined });
        const fetch = vi.fn(async () => json({ id: 'admin', kind: 'token' }));

        vi.stubGlobal('fetch', fetch);
        await client.account.getMe();
        expect(fetch).toHaveBeenCalledTimes(1);
    });

    describe('a failed raw request', () => {
        const SECRET = 's3cr3t';
        const failing = [
            ['an error answer', () => json({ code: 'forbidden', message: 'no' }, 403)],
            ['a network error', () => {
                throw new TypeError(`${SECRET} is an invalid header value`);
            }],
        ] as const;

        it.each(failing)('throws hapic\'s error without its credentials or body: %s', async (_label, answer) => {
            const client = createClient({
                baseURL: 'https://agents.example/api',
                transport: new FakeTransport([answer]),
                token: async () => SECRET,
            });
            const error = await client.put(`/connections/mail?key=${SECRET}`, { secrets: { password: SECRET } }).catch((e: unknown) => e);

            expect(isClientError(error)).toBe(true);
            expect((error as Error).message).toContain('https://agents.example/api/connections/mail');
            expect(inspect(error, { depth: null, showHidden: true })).not.toContain(SECRET);
        });

        it('still refreshes and retries with the whole request', async () => {
            const transport = new FakeTransport([json({}, 401), json({ ok: true })]);
            let token = 'old';
            const client = createClient({
                baseURL: 'https://agents.example/api',
                transport,
                token: async () => token,
                refresh: async () => {
                    token = 'new';

                    return true;
                },
            });

            expect((await client.put('/connections/mail', { a: 1 })).data).toEqual({ ok: true });
            expect(transport.requests.map((request) => request.headers.get('authorization'))).toEqual(['Bearer old', 'Bearer new']);
            expect(transport.requests[1]!.body).toBe('{"a":1}');
        });

        it('passes a given errorTransform instead', async () => {
            const client = new Client({
                baseURL: 'https://agents.example/api',
                transport: new FakeTransport([json({}, 500)]),
                errorTransform: () => new Error('mine'),
            });

            await expect(client.get('/runs')).rejects.toThrow('mine');
        });
    });

    it('keeps a given accept header and timeout', () => {
        const client = new Client({ headers: { accept: 'text/plain' }, timeoutMs: 5 });

        expect(client.getHeader('accept')).toBe('text/plain');
        expect(client.timeoutMs).toBe(5);
    });
});
