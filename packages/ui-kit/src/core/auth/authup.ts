/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    buildAuthorizeURL,
    clearAuthorizationRequest,
    createPKCE,
    createState,
    injectStore,
    injectStoreDispatcher,
    install,
    loadAuthorizationRequest,
    saveAuthorizationRequest,
} from '@authup/client-web-kit';
import { isClientErrorDueOutage } from '@authup/core-http-kit';
import { createPinia } from 'pinia';
import type { App } from 'vue';
import type { UiAuthupConfig } from '../config/types.ts';
import { AUTHUP_STORAGE_PREFIX } from './constants.ts';
import { clearStorage, createSessionCookies } from './helpers.ts';
import type { IAuthupAdapter } from './types.ts';

function clearPersisted(): void {
    try {
        clearStorage(window.localStorage, AUTHUP_STORAGE_PREFIX);
    } catch {
        // a browser that refuses localStorage: the kit wrote nothing there
    }
}

/**
 * Installs `@authup/client-web-kit` (with its own pinia, before vuecs, as
 * the kit asks) and wraps its code flow with PKCE. The redirect URI is
 * `<origin><uiBase>/login/callback`. The kit keeps its tokens in the
 * tab's `storage` (`createSessionCookies`), never in `document.cookie`.
 * It writes the id token and the last known user to `localStorage`
 * whatever the cookie functions, under `cookiePrefix`: those are removed as
 * soon as they are written, so nothing of a sign-in outlives the tab (an open
 * page of the same origin can still see the write, as it can this storage).
 */
export function createAuthupAdapter(
    app: App,
    config: UiAuthupConfig,
    uiBase: string,
    storage: Storage = window.sessionStorage,
): IAuthupAdapter {
    const pinia = createPinia();
    // no trailing slash: the kit normalizes the path to this form, so its
    // own unsets carry exactly this value before and after authup#3799
    const cookiePath = uiBase || '/';

    app.use(pinia);
    install(app, {
        baseURL: config.url,
        pinia,
        realtime: false,
        cookiePrefix: AUTHUP_STORAGE_PREFIX,
        cookiePath,
        cookieSecure: window.location.protocol === 'https:',
        ...createSessionCookies(storage, cookiePath),
    });

    const store = injectStore(pinia, app);
    const dispatcher = injectStoreDispatcher(app);

    // the kit always writes to local storage and offers no way to turn it off, by decision (authup/authup#4215):
    // a session confined to the tab removes the entries itself
    // registered after the kit's own writers, so each runs right behind them
    dispatcher.on('idTokenUpdated', clearPersisted);
    dispatcher.on('userUpdated', clearPersisted);
    clearPersisted();

    return {
        async start() {
            const pkce = await createPKCE();
            const state = createState();
            const redirectUri = `${window.location.origin}${uiBase}/login/callback`;

            saveAuthorizationRequest({
                state,
                code_verifier: pkce.code_verifier,
                redirect_uri: redirectUri,
                client_id: config.clientId,
                ...(config.realmId ? { realm_id: config.realmId } : {}),
            });

            return buildAuthorizeURL({
                baseURL: config.url,
                clientId: config.clientId,
                realmId: config.realmId,
                redirectUri,
                state,
                codeChallenge: pkce.code_challenge,
                codeChallengeMethod: pkce.code_challenge_method,
                // a lingering authup session offers the account instead of signing it in again after a sign-out
                prompt: 'select_account',
            });
        },
        async complete(code, state) {
            const request = loadAuthorizationRequest();

            clearAuthorizationRequest();

            if (!request || request.state !== state) {
                throw new Error('The sign-in state does not match; start again.');
            }

            await store.exchangeAuthorizationCode(code, {
                code_verifier: request.code_verifier,
                redirect_uri: request.redirect_uri,
                client_id: request.client_id,
                ...(request.realm_id ? { realm_id: request.realm_id } : {}),
            });
        },
        async token() {
            await store.resolve();

            return store.accessToken || undefined;
        },
        // true while a token is in place after resolve(), rotated or not: a
        // 401 that raced another refresh retries once with the current token,
        // and only a 401 on that retry signs out. Rejects while authup is
        // unreachable: the session may still stand
        async refresh() {
            try {
                await store.resolve();
            } catch (error) {
                if (isClientErrorDueOutage(error)) {
                    throw error;
                }

                return false;
            }

            return !!store.accessToken;
        },
        async signOut() {
            await store.logout();
        },
    };
}
