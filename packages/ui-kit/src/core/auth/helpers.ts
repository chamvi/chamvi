/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { STORAGE_PREFIX } from './constants.ts';
import type { SessionCookies } from './types.ts';

function isSafePageSegment(segment: string): boolean {
    try {
        const decoded = decodeURIComponent(segment);

        return decoded !== '.' && decoded !== '..' && !decoded.includes('/') && !decoded.includes('\\');
    } catch {
        return false;
    }
}

/**
 * `path` is a `*-ui` page below `<uiBase>/ext/`, which only a full navigation
 * reaches (the dashboard's router does not hold it). Whatever would let the
 * browser resolve it elsewhere is refused: a dot segment (encoded too), an
 * encoded separator, a backslash, a control character or a space (browsers
 * strip tabs and newlines before parsing).
 */
export function isPagePath(path: string, uiBase: string): boolean {
    const prefix = `${uiBase}/ext/`;

    const unsafe = [...path].some((char) => char <= ' ' || char === '\x7f' || char === '\\');

    if (!path.startsWith(prefix) || unsafe) {
        return false;
    }

    const segments = path.slice(prefix.length).split(/[?#]/u)[0]!.split('/');

    // one trailing slash is fine, an empty segment elsewhere is not
    if (segments.at(-1) === '' && segments.length > 1) {
        segments.pop();
    }

    return segments.every((segment) => segment !== '' && isSafePageSegment(segment));
}

/**
 * `path` when it is a path of this app (`/...`, never `//host` or a URL),
 * else `fallback`. With `uiBase`, a path below `<uiBase>/ext/` must also be
 * a page (`isPagePath`); any other path stays the router's, inside the SPA.
 */
export function safeReturnPath(path: unknown, fallback = '/', uiBase?: string): string {
    if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//') || path.includes('\\')) {
        return fallback;
    }

    if (uiBase !== undefined && path.startsWith(`${uiBase}/ext/`) && !isPagePath(path, uiBase)) {
        return fallback;
    }

    return path;
}

/** Removes every key of `prefix`, by default every `chamvi.` key (the token, the return path, the authup session). */
export function clearStorage(storage: Storage, prefix = STORAGE_PREFIX): void {
    const keys: string[] = [];

    for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i);

        if (key?.startsWith(prefix)) {
            keys.push(key);
        }
    }

    for (const key of keys) {
        storage.removeItem(key);
    }
}

/**
 * Cookie functions for `@authup/client-web-kit` over the tab's storage
 * (JSON like the kit's cookie library), under the names the kit passes, its
 * `cookiePrefix` included: the tokens
 * never reach `document.cookie`, so no other tab, no browser restart and
 * no request to the server sees them, and sign-out's `clearStorage`
 * removes them. A `null` or `undefined` value unsets.
 *
 * Storage has no cookie paths, so an unset aimed at a path other than
 * `cookiePath` is ignored: a kit that drops the cookies shadowing its
 * pinned path on install (each prefix of the page's path) must not remove
 * the tab's own tokens. `cookiePath` must be given in the kit's normalized
 * form (leading `/`, no trailing `/`), the path its own unsets carry.
 */
export function createSessionCookies(storage: Storage, cookiePath?: string): SessionCookies {
    return {
        cookieGet(key) {
            const raw = storage.getItem(key);

            if (raw === null) {
                return undefined;
            }

            try {
                return JSON.parse(raw);
            } catch {
                return undefined;
            }
        },
        cookieSet(key, value) {
            if (value === null || value === undefined) {
                storage.removeItem(key);
            } else {
                storage.setItem(key, JSON.stringify(value));
            }
        },
        cookieUnset(key, options) {
            if (options?.path !== undefined && options.path !== cookiePath) {
                return;
            }

            storage.removeItem(key);
        },
    };
}
