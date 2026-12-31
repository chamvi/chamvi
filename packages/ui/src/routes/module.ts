/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { InvalidAgentDefinitionError } from '@chamvi/core';
import { buildCsp, staticRoutes } from '@chamvi/http';
import type { HttpRoute } from '@chamvi/http';
import type { UiAuthupConfig, UiConfig } from '../config/types.ts';
import { DEFAULT_UI_BASE_PATH, UI_BASE_PATH_PATTERN } from './constants.ts';
import { defaultRoot } from './helpers.ts';
import type { UiRoutesOptions } from './types.ts';

function assertAuthup(authup: UiAuthupConfig): void {
    let url: URL;

    try {
        url = new URL(authup.url);
    } catch {
        throw new InvalidAgentDefinitionError('uiRoutes: auth.authup.url must be an absolute http(s) URL.');
    }

    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
        throw new InvalidAgentDefinitionError('uiRoutes: auth.authup.url must be an absolute http(s) URL.');
    }

    if (typeof authup.clientId !== 'string' || authup.clientId.length === 0) {
        throw new InvalidAgentDefinitionError('uiRoutes: auth.authup.clientId must be a non-empty string.');
    }

    if (authup.realmId !== undefined && (typeof authup.realmId !== 'string' || authup.realmId.length === 0)) {
        throw new InvalidAgentDefinitionError('uiRoutes: auth.authup.realmId must be a non-empty string.');
    }
}

/**
 * The dashboard as one extra route of `createHttpApp({ routes })`: every
 * `GET` below `basePath` answers a file of the build (hashed `assets/`
 * cached for a year, the rest `no-cache`), `index.html` with the config
 * injected for any other path without an extension (client routes), else
 * 404. Unauthenticated (the SPA holds no secret) and not rate limited;
 * every answer carries the CSP and `referrer-policy: no-referrer`.
 */
export function uiRoutes(options: UiRoutesOptions = {}): HttpRoute[] {
    const basePath = options.basePath ?? DEFAULT_UI_BASE_PATH;

    if (typeof basePath !== 'string' || !UI_BASE_PATH_PATTERN.test(basePath)) {
        throw new InvalidAgentDefinitionError('uiRoutes: basePath must be a lower-case path like /ui, without a trailing slash.');
    }

    const tokens = options.auth?.tokens ?? true;
    const authup = options.auth?.authup;

    if (authup) {
        assertAuthup(authup);
    }

    if (!tokens && !authup) {
        throw new InvalidAgentDefinitionError('uiRoutes: auth.tokens false needs auth.authup, else nobody can sign in.');
    }

    if (options.root !== undefined && (typeof options.root !== 'string' || options.root.length === 0)) {
        throw new InvalidAgentDefinitionError('uiRoutes: root must be a non-empty path.');
    }

    const root = options.root ?? defaultRoot();

    return staticRoutes({
        path: basePath,
        root,
        config: (apiBase): UiConfig => ({
            apiBase,
            uiBase: `${apiBase}${basePath}`,
            auth: { tokens, ...(authup ? { authup: { ...authup } } : {}) },
        }),
        csp: (config) => buildCsp(config as UiConfig),
        // `ext/` belongs to the registered pages, whose routes answer first: anything left here is no page
        isReserved: (key) => /^ext(?:\/|$)/iu.test(key),
        missingBuildMessage: `uiRoutes: no dashboard build in ${root}; build @chamvi/ui first.`,
    });
}
