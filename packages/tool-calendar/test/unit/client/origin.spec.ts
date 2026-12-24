/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { describe, expect, it } from 'vitest';
import { CALENDAR_REQUEST_ERROR_CODE } from '@chamvi/tool-calendar';
import type { CalendarAccount } from '@chamvi/tool-calendar';
import { calendarAccountFetch, credentialGuardedFetch, isCalendarCredentialOrigin } from '../../../src/client/origin.ts';
import { createLookupGuard } from '../../utils/tools.ts';

describe('isCalendarCredentialOrigin', () => {
    it.each([
        ['https://caldav.icloud.com/', 'https://p12-caldav.icloud.com:443/1/principal/', true],
        ['https://dav.example.org/', 'https://dav.example.org/cal/', true],
        ['https://caldav.icloud.com/', 'https://icloud.com/', true],
        ['https://example.org/', 'https://dav.example.org/', true],
        ['http://127.0.0.1:5232/', 'http://127.0.0.1:5232/cal/', true],
        ['https://caldav.icloud.com/', 'https://evil.example/', false],
        ['https://caldav.icloud.com/', 'https://evilicloud.com/', false],
        ['https://caldav.icloud.com/', 'http://p12-caldav.icloud.com/', false],
        ['https://caldav.icloud.com/', 'http://caldav.icloud.com/', false],
        ['https://example.org/', 'https://attacker.org/', false],
        ['https://example.org./', 'https://attacker.org./', false],
        ['https://example.co.uk/', 'https://attacker.co.uk/', false],
        ['https://dav.example.co.uk/', 'https://p1.example.co.uk/', true],
        ['https://10.0.0.5/', 'https://10.0.0.6/', false],
        ['https://10.0.0.5/', 'https://10.0.0.5:8443/', false],
        ['https://[2606:4700::1]/', 'https://[2606:4700::2]/', false],
    ])('%s -> %s is %s', (account, target, expected) => {
        expect(isCalendarCredentialOrigin(new URL(account), new URL(target))).toBe(expected);
    });
});

describe('credentialGuardedFetch', () => {
    function recording() {
        const urls: string[] = [];
        const inner: typeof fetch = async (input) => {
            urls.push(input instanceof Request ? input.url : String(input));

            return new Response('');
        };

        return { urls, fetch: credentialGuardedFetch(inner, 'https://caldav.icloud.com') };
    }

    it('refuses a request carrying authorization to another site with a calendar_request error, sending nothing', async () => {
        const { urls, fetch } = recording();
        const headers = { Authorization: 'Basic c2VjcmV0' };

        await expect(fetch('https://evil.example/', { headers })).rejects.toMatchObject({ code: CALENDAR_REQUEST_ERROR_CODE });
        await expect(fetch(new Request('https://evil.example/', { headers }))).rejects.toMatchObject({ code: CALENDAR_REQUEST_ERROR_CODE });
        expect(urls).toEqual([]);
    });

    it('lets the account\'s site through, and a request without credentials anywhere', async () => {
        const { urls, fetch } = recording();

        await fetch('https://p12-caldav.icloud.com/', { headers: { authorization: 'Basic c2VjcmV0' } });
        await fetch('https://evil.example/');

        expect(urls).toEqual(['https://p12-caldav.icloud.com/', 'https://evil.example/']);
    });
});

describe('calendarAccountFetch', () => {
    const account: CalendarAccount = {
        id: 'me',
        url: 'https://dav.example.org/',
        user: 'me',
        password: 'secret',
    };

    /** A server that moves every https request to http with a 307, which sends the body again. */
    function movingToHttp() {
        const urls: string[] = [];
        const inner: typeof fetch = async (input) => {
            const url = String(input);

            urls.push(url);

            return url.startsWith('https:') ?
                new Response(null, { status: 307, headers: { location: url.replace('https:', 'http:') } }) :
                new Response('');
        };

        return { urls, inner };
    }

    it('refuses a redirect of a guarded account from https to http, before the body goes out in clear', async () => {
        const { urls, inner } = movingToHttp();
        const send = calendarAccountFetch(inner, { ...account, destinationGuard: createLookupGuard() });

        await expect(send(account.url, { method: 'PUT', body: 'BEGIN:VCALENDAR' })).rejects.toMatchObject({ reason: 'cleartext' });
        expect(urls).toEqual(['https://dav.example.org/']);
    });

    it('leaves the fetch of an unguarded account (env, code, the switch) as it is', () => {
        const { inner } = movingToHttp();

        expect(calendarAccountFetch(inner, account)).toBe(inner);
    });
});
