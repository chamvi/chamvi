/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { createBearerTokenHook } from 'hapic';
import type { IClient as IBaseClient, RequestOptions } from 'hapic';
import { HOOK_SYMBOL, RETRIED_SYMBOL } from './constants.ts';
import type { ClientAuthenticationHookOptions } from './types.ts';

type HookIds = { request: number; error: number };

type AttachedClient = IBaseClient & { [HOOK_SYMBOL]?: HookIds };

/**
 * Adds `Bearer <token()>` to every request of the clients it is attached
 * to that goes to the origin of the client's (absolute) `baseURL`, unless
 * the call fixed its own token (`bearerToken`) or carries an Authorization
 * header. A 401 asks `refresh()` once and retries (the token read again);
 * a 401 that stands (no refresh, a refused one, or a second 401) calls
 * `onUnauthorized()` and rethrows. A `refresh()` that rejects says nothing
 * about the session: the 401 is rethrown alone. A fixed token is never refreshed.
 */
export class ClientAuthenticationHook {
    protected options: ClientAuthenticationHookOptions;

    constructor(options: ClientAuthenticationHookOptions) {
        this.options = options;
    }

    isAttached(client: IBaseClient): boolean {
        return (client as AttachedClient)[HOOK_SYMBOL] !== undefined;
    }

    attach(client: IBaseClient): void {
        if (this.isAttached(client)) {
            return;
        }

        const request = client.on('request', createBearerTokenHook({
            options: { token: async () => await this.options.token() ?? '' },
            origins: () => [client.getBaseURL()],
        }));

        const error = client.on('responseError', async (err) => {
            const config = err.request;

            if (err.response?.status !== 401 || config.bearerToken !== undefined) {
                throw err;
            }

            let refreshed: boolean | undefined = false;

            if (!(RETRIED_SYMBOL in config)) {
                refreshed = await this.refresh();
            }

            if (refreshed) {
                return client.request({ ...config, [RETRIED_SYMBOL]: true } as RequestOptions);
            }

            if (refreshed === false) {
                this.options.onUnauthorized?.();
            }

            throw err;
        });

        (client as AttachedClient)[HOOK_SYMBOL] = { request, error };
    }

    detach(client: IBaseClient): void {
        const ids = (client as AttachedClient)[HOOK_SYMBOL];

        if (!ids) {
            return;
        }

        client.off('request', ids.request);
        client.off('responseError', ids.error);
        delete (client as AttachedClient)[HOOK_SYMBOL];
    }

    /** `undefined` when the refresh rejected: whether the session still stands is unknown. */
    protected async refresh(): Promise<boolean | undefined> {
        if (!this.options.refresh) {
            return false;
        }

        try {
            return await this.options.refresh();
        } catch {
            return undefined;
        }
    }
}
