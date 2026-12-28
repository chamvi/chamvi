// @vitest-environment happy-dom
/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { injectStoreDispatcher } from '@authup/client-web-kit';
import {
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { createApp } from 'vue';
import { createAuthupAdapter } from '../../../../src/core/auth/authup.ts';
import { AUTHUP_STORAGE_PREFIX } from '../../../../src/core/auth/constants.ts';

// the kit's client takes the global fetch when it is loaded: replaced before the imports run
const authup = vi.hoisted(() => {
    const state = {
        status: 200, 
        body: {} as object, 
        requests: [] as string[], 
    };

    globalThis.fetch = async (input) => {
        state.requests.push(new URL(input instanceof Request ? input.url : input).pathname);

        return new Response(JSON.stringify(state.body), {
            status: state.status,
            headers: { 'content-type': 'application/json' },
        });
    };

    return state;
});

const CONFIG = { url: 'https://auth.example.com', clientId: 'chamvi' };

/** The kit's own install, so a version that stores elsewhere fails here. */
function install(uiBase: string) {
    const app = createApp({ render: () => null });

    createAuthupAdapter(app, CONFIG, uiBase, window.sessionStorage);

    return injectStoreDispatcher(app);
}

describe('what the authup kit persists', () => {
    beforeEach(() => {
        window.localStorage.clear();
        window.sessionStorage.clear();
    });

    it.each(['/ui', ''])('keeps the session in the tab only (uiBase "%s")', (uiBase) => {
        const dispatcher = install(uiBase);

        dispatcher.emit('accessTokenExpireDateUpdated', new Date(Date.now() + 60_000));
        dispatcher.emit('accessTokenUpdated', 'at');
        dispatcher.emit('refreshTokenUpdated', 'rt');
        dispatcher.emit('idTokenUpdated', 'it');
        dispatcher.emit('userUpdated', {
            id: 'u1',
            name: 'admin',
            displayName: null,
            email: 'admin@example.com',
        });

        expect(Object.keys(window.localStorage)).toEqual([]);
        expect(document.cookie).toBe('');
        expect(window.sessionStorage.getItem(`${AUTHUP_STORAGE_PREFIX}access_token`)).toBe('"at"');
        expect(window.sessionStorage.getItem(`${AUTHUP_STORAGE_PREFIX}refresh_token`)).toBe('"rt"');
    });

    it('removes what an earlier tab left and keeps the entries of others', () => {
        window.localStorage.setItem(`${AUTHUP_STORAGE_PREFIX}authup:/ui.id_token`, 'old');
        window.localStorage.setItem('authup.id_token', 'of the authup console');
        window.localStorage.setItem('chamvi.theme', 'dark');

        install('/ui');

        expect(Object.keys(window.localStorage).sort()).toEqual(['authup.id_token', 'chamvi.theme']);
    });
});

describe('a refresh of a stored session', () => {
    const key = `${AUTHUP_STORAGE_PREFIX}refresh_token`;

    beforeEach(() => {
        window.localStorage.clear();
        window.sessionStorage.clear();
        window.sessionStorage.setItem(key, '"rt"');
        authup.requests.length = 0;
    });

    const refresh = () => createAuthupAdapter(createApp({ render: () => null }), CONFIG, '/ui', window.sessionStorage).refresh();

    it('finds the tokens after a reload of a page below the base', async () => {
        const { pathname } = window.location;

        // the kit clears its cookies on every path of the page when it writes them itself: here it must not
        window.history.replaceState(null, '', '/ui/runs');

        try {
            createAuthupAdapter(createApp({ render: () => null }), CONFIG, '/ui', window.sessionStorage);
            expect(window.location.pathname).toBe('/ui/runs');
            expect(window.sessionStorage.getItem(key)).toBe('"rt"');
        } finally {
            window.history.replaceState(null, '', pathname);
        }
    });

    it.each([
        [403, {}],
        [404, {}],
        [400, {}],
        [503, {}],
    ])('rejects on a %i with %o and keeps the tokens', async (status, body) => {
        Object.assign(authup, { status, body });

        await expect(refresh()).rejects.toMatchObject({ response: { status } });
        expect(authup.requests).toContain('/token');
        expect(window.sessionStorage.getItem(key)).toBe('"rt"');
    });

    it.each([
        [401, {}],
        [400, { error: 'invalid_grant' }],
    ])('ends the session on a %i with %o', async (status, body) => {
        Object.assign(authup, { status, body });

        await expect(refresh()).resolves.toBe(false);
        expect(authup.requests).toContain('/token');
        expect(window.sessionStorage.getItem(key)).toBeNull();
    });
});
