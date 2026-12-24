/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { isIP } from 'node:net';
import { createGuardedFetch } from '@chamvi/core';
import { calendarError } from './asserts.ts';
import type { CalendarAccount } from './types.ts';

/** A registry suffix of two labels (`co.uk`, `com.au`): anyone registers below it, so it is nobody's site. */
const REGISTRY_SUFFIX = /^(?:ac|co|com|edu|gov|ne|net|or|org)\.[a-z]{2}$/;

/** The host of `url` as compared here: lower case (by URL parsing), without the root's trailing dot. */
function hostOf(url: URL): string {
    return url.hostname.replace(/\.$/, '');
}

/**
 * The domain whose hosts may get the credentials of an account on `host`:
 * `host` without its first label (`caldav.icloud.com`: `icloud.com`), or
 * `host` itself where that is a top-level domain or a registry suffix.
 */
function siteOf(host: string): string {
    const parent = host.split('.').slice(1).join('.');

    return parent.includes('.') && !REGISTRY_SUFFIX.test(parent) ? parent : host;
}

/**
 * Whether the credentials of an account at `account` may go to `target`: the
 * same origin, or over https a host of the same site, as a provider moves an
 * account to its partition host (`p12-caldav.icloud.com`). An IP address has
 * no site.
 */
export function isCalendarCredentialOrigin(account: URL, target: URL): boolean {
    if (account.origin === target.origin) {
        return true;
    }

    const host = hostOf(account);

    if (account.protocol !== 'https:' || target.protocol !== 'https:' || isIP(host.replace(/^\[|\]$/g, '')) !== 0) {
        return false;
    }

    const site = siteOf(host);
    const targetHost = hostOf(target);

    return targetHost === site || targetHost.endsWith(`.${site}`);
}

/**
 * `inner`, refusing a request that carries `authorization` to an origin
 * outside the account's site (`isCalendarCredentialOrigin()`): discovery and
 * the hrefs a server answers name the next URL, and tsdav sends the
 * credentials to any. A `calendar_request` error before anything is sent.
 * Redirects `inner` follows itself drop the header on another origin.
 */
export function credentialGuardedFetch(inner: typeof fetch, accountUrl: string): typeof fetch {
    const account = new URL(accountUrl);

    return async (input, init) => {
        const request = input instanceof Request ? input : undefined;
        const headers = new Headers(init?.headers ?? request?.headers);

        if (headers.has('authorization') && !isCalendarCredentialOrigin(account, new URL(request?.url ?? String(input)))) {
            throw calendarError('The CalDAV server points to another site, which does not get the credentials.');
        }

        return inner(input, init);
    };
}

/**
 * The fetch of one account below the method guard: with a `destinationGuard`
 * every request and redirect hop is checked (none leaves https), and with `sameSiteCredentials`
 * the credentials stay on the account's site. `inner` goes to the destination
 * guard unwrapped, which pins the connections of the global `fetch` only.
 */
export function calendarAccountFetch(inner: typeof fetch, account: CalendarAccount): typeof fetch {
    const send = account.destinationGuard ?
        createGuardedFetch(inner, account.destinationGuard, { refuseCleartextRedirects: true }) :
        inner;

    return account.sameSiteCredentials ? credentialGuardedFetch(send, account.url) : send;
}
