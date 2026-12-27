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
} from 'vitest';
import { createApp } from 'vue';
import { createAuthupAdapter } from '../../../../src/core/auth/authup.ts';
import { AUTHUP_STORAGE_PREFIX } from '../../../../src/core/auth/constants.ts';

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
