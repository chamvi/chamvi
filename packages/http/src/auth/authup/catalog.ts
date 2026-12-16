/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { AuthorizationCatalogCache } from '@authup/access';
import type { AuthorizationCatalog, IAuthorizationCatalogCache } from '@authup/access';
import type { IClock } from '@chamvi/core';

type CatalogCacheOptions = {
    clock: IClock;
    /** How long a loaded catalog is served before the next login loads again. */
    maxAgeMs: number;
};

/**
 * Upstream's catalog cache (one shared load, one refetch on a stale grant,
 * what that read still lacks remembered per read) with its age measured on
 * the clock: upstream reads `Date.now()`, so it never expires there and is
 * invalidated here.
 */
export function createCatalogCache(
    load: () => Promise<AuthorizationCatalog>,
    options: CatalogCacheOptions,
): Pick<IAuthorizationCatalogCache, 'withCatalog'> {
    // undefined while a load is pending, which never expires
    let loadedAt: number | undefined;

    const cache = new AuthorizationCatalogCache({
        maxAge: Infinity,
        read: async () => {
            loadedAt = undefined;

            const catalog = await load();

            loadedAt = options.clock.now();

            return catalog;
        },
    });

    return {
        withCatalog: (use) => {
            if (loadedAt !== undefined && options.clock.now() - loadedAt >= options.maxAgeMs) {
                cache.invalidate();
            }

            return cache.withCatalog(use);
        },
    };
}
