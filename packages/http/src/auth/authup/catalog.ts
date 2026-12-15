/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { IClock } from '@chamvi/core';

type CatalogCacheOptions = {
    clock: IClock;
    /** How long a loaded catalog is served before the next get() loads again. */
    maxAgeMs: number;
};

type CatalogCache = {
    /** The cached catalog while younger than maxAgeMs, or the load in flight; loads otherwise. */
    get(): Promise<object>;
    /**
     * Loads again, sharing a load in flight. With `stale`, the catalog the
     * caller found stale, a newer catalog that already arrived is returned
     * instead of loading once more.
     */
    refresh(stale?: object): Promise<object>;
};

/**
 * Holds authup's catalog in the process for at most `maxAgeMs` (on the
 * clock), so a policy edited in authup reaches chamvi. Concurrent callers
 * share one load; a failed load is forgotten, so the next caller loads again.
 */
export function createCatalogCache(load: () => Promise<object>, options: CatalogCacheOptions): CatalogCache {
    let current: Promise<object> | undefined;
    let pending = false;
    let value: object | undefined;
    let loadedAt = 0;

    const start = (): Promise<object> => {
        const promise = Promise.try(load);

        current = promise;
        pending = true;

        promise.then(
            (result) => {
                if (current !== promise) {
                    return;
                }

                pending = false;
                value = result;
                loadedAt = options.clock.now();
            },
            () => {
                if (current !== promise) {
                    return;
                }

                pending = false;
                current = undefined;
            },
        );

        return promise;
    };

    return {
        get: () => {
            if (current && (pending || options.clock.now() - loadedAt < options.maxAgeMs)) {
                return current;
            }

            return start();
        },
        refresh: (stale?: object) => {
            if (current && (pending || (typeof stale !== 'undefined' && value !== stale))) {
                return current;
            }

            return start();
        },
    };
}
