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
import { createApp } from 'vue';
import { AUTHUP_STORAGE_PREFIX } from '../../../../src/core/auth/constants.ts';
import { clearStorage, createSessionCookies } from '../../../../src/core/auth/helpers.ts';
import { MemoryStorage } from '../../../utils/storage.ts';

// the kit needs a browser and an authup server: only its install options
// and the store's token are observed here
const kit = vi.hoisted(() => ({
    installed: [] as Record<string, unknown>[],
    authorized: [] as Record<string, unknown>[],
    store: {
        accessToken: undefined as string | undefined,
        resolve: async () => {},
        logout: async () => {},
    },
}));

vi.mock('@authup/client-web-kit', () => ({
    install: (_app: unknown, options: Record<string, unknown>) => {
        kit.installed.push(options);
    },
    injectStore: () => kit.store,
    injectStoreDispatcher: () => ({ on: () => {} }),
    buildAuthorizeURL: (input: Record<string, unknown>) => {
        kit.authorized.push(input);

        return 'https://auth.example.com/authorize';
    },
    clearAuthorizationRequest: () => {},
    createPKCE: async () => ({
        code_verifier: 'v',
        code_challenge: 'c',
        code_challenge_method: 'S256',
    }),
    createState: () => 'state',
    loadAuthorizationRequest: () => undefined,
    saveAuthorizationRequest: () => {},
}));

const CONFIG = { url: 'https://auth.example.com', clientId: 'chamvi' };

const ROOT = { render: () => null };

describe('createSessionCookies', () => {
    it('keeps values as JSON under the given names and clearStorage removes those of a prefix', () => {
        const storage = new MemoryStorage();
        const cookies = createSessionCookies(storage);
        const name = (key: string) => `${AUTHUP_STORAGE_PREFIX}${key}`;
        const expires = new Date('2026-10-21T12:00:00.000Z');

        cookies.cookieSet(name('access_token'), 'at');
        cookies.cookieSet(name('access_token_expire_date'), expires);
        cookies.cookieSet(name('realm_management'), { id: 'r1', name: 'master' });
        expect(storage.getItem(`${AUTHUP_STORAGE_PREFIX}access_token`)).toBe('"at"');
        expect(cookies.cookieGet(name('access_token'))).toBe('at');
        expect(new Date(cookies.cookieGet(name('access_token_expire_date')) as string)).toEqual(expires);
        expect(cookies.cookieGet(name('realm_management'))).toEqual({ id: 'r1', name: 'master' });
        expect(cookies.cookieGet(name('missing'))).toBeUndefined();

        cookies.cookieSet(name('access_token'), null);
        expect(cookies.cookieGet(name('access_token'))).toBeUndefined();
        cookies.cookieUnset(name('realm_management'));
        expect(cookies.cookieGet(name('realm_management'))).toBeUndefined();

        storage.setItem(`${AUTHUP_STORAGE_PREFIX}broken`, '{');
        expect(cookies.cookieGet(name('broken'))).toBeUndefined();
        storage.setItem('chamvi.token', 't');
        storage.setItem('other', 'o');
        clearStorage(storage, AUTHUP_STORAGE_PREFIX);
        expect(storage.length).toBe(2);
        clearStorage(storage);
        expect(storage.length).toBe(1);
        expect(storage.getItem('other')).toBe('o');
    });

    it('ignores an unset aimed at another cookie path, so a reload keeps the tokens', () => {
        const storage = new MemoryStorage();
        const cookies = createSessionCookies(storage, '/ui');

        cookies.cookieSet('access_token', 'at');

        // the kit drops cookies shadowing the pinned path on install, for
        // each prefix of the page's path other than the pinned one
        cookies.cookieUnset('access_token', { path: '/' });
        cookies.cookieUnset('access_token', { path: '/ui/runs' });
        expect(cookies.cookieGet('access_token')).toBe('at');

        cookies.cookieUnset('access_token', { path: '/ui' });
        expect(cookies.cookieGet('access_token')).toBeUndefined();
    });
});

describe('createAuthupAdapter', () => {
    beforeEach(() => {
        kit.installed.length = 0;
        kit.store.accessToken = undefined;
        kit.store.resolve = async () => {};
        vi.stubGlobal('window', { location: { protocol: 'http:', origin: 'http://localhost' } });
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('hands the kit storage-backed cookie functions, never document.cookie', async () => {
        const { createAuthupAdapter } = await import('../../../../src/core/auth/authup.ts');
        const storage = new MemoryStorage();

        createAuthupAdapter(createApp(ROOT), CONFIG, '/ui', storage);

        const options = kit.installed[0]!;

        expect(typeof options.cookieGet).toBe('function');
        expect(typeof options.cookieSet).toBe('function');
        expect(typeof options.cookieUnset).toBe('function');
        (options.cookieSet as (key: string, value: unknown, opts: unknown) => void)(`${AUTHUP_STORAGE_PREFIX}refresh_token`, 'rt', { path: '/ui' });
        expect(options.cookiePrefix).toBe(AUTHUP_STORAGE_PREFIX);
        expect(storage.getItem(`${AUTHUP_STORAGE_PREFIX}refresh_token`)).toBe('"rt"');

        const unset = options.cookieUnset as (key: string, opts: unknown) => void;

        // the kit's normalized form, the path its own unsets carry
        expect(options.cookiePath).toBe('/ui');
        unset(`${AUTHUP_STORAGE_PREFIX}refresh_token`, { path: '/ui/runs' });
        expect(storage.getItem(`${AUTHUP_STORAGE_PREFIX}refresh_token`)).toBe('"rt"');
        unset(`${AUTHUP_STORAGE_PREFIX}refresh_token`, { path: '/ui' });
        expect(storage.getItem(`${AUTHUP_STORAGE_PREFIX}refresh_token`)).toBeNull();
    });

    it('refresh is true while a token is in place, also when another call already rotated it', async () => {
        const { createAuthupAdapter } = await import('../../../../src/core/auth/authup.ts');
        const adapter = createAuthupAdapter(createApp(ROOT), CONFIG, '/ui', new MemoryStorage());

        kit.store.accessToken = 'rotated-by-another-request';
        expect(await adapter.refresh()).toBe(true);

        kit.store.accessToken = undefined;
        expect(await adapter.refresh()).toBe(false);

        kit.store.accessToken = 'x';
        kit.store.resolve = async () => {
            throw new Error('refresh token revoked');
        };
        expect(await adapter.refresh()).toBe(false);
    });

    it('refresh rejects while authup is unreachable, which says nothing about the session', async () => {
        const { createAuthupAdapter } = await import('../../../../src/core/auth/authup.ts');
        const adapter = createAuthupAdapter(createApp(ROOT), CONFIG, '/ui', new MemoryStorage());
        const { createClient } = await import('hapic');
        const outage = await createClient({ fetch: async () => new Response('{}', { status: 503, headers: { 'content-type': 'application/json' } }) } as never).get('https://auth.example.com/token').catch((error: unknown) => error);

        kit.store.accessToken = 'x';
        kit.store.resolve = async () => {
            throw outage;
        };
        await expect(adapter.refresh()).rejects.toBe(outage);
    });

    it('asks authup to offer the account, so a sign-out is not undone by its lingering session', async () => {
        const { createAuthupAdapter } = await import('../../../../src/core/auth/authup.ts');

        await createAuthupAdapter(createApp(ROOT), CONFIG, '/ui', new MemoryStorage()).start();
        expect(kit.authorized.at(-1)).toMatchObject({ prompt: 'select_account' });
    });
});
