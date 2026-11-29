/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

// Upstream: tada5hi/ilingo#1082 (local copy until @ilingo/vue ships a sync translate helper)

import { injectIlingo, injectLocale } from '@ilingo/vue';
import { isSyncUnavailableError } from 'ilingo';
import type { IIlingo } from 'ilingo';
import type { MaybeRef } from 'vue';
import { unref } from 'vue';
import type { Translate } from './types.ts';

/**
 * A synchronous lookup over `ilingo` in the current value of `locale` (read
 * on every call), for pure helpers that return visible text. A missing key,
 * or a store that cannot answer without I/O (`SyncUnavailableError`), gives
 * `<namespace>.<key>`, the placeholder `@ilingo/vue` shows for both. Unlike
 * `@ilingo/vue`'s internal (unexported) `resolveSync`, which swallows every
 * store error with a warning, any other store error is rethrown.
 */
export function createTranslate(ilingo: IIlingo, locale: MaybeRef<string>): Translate {
    return (input) => {
        const fallback = `${input.namespace}.${input.key}`;

        try {
            return ilingo.getSync({ ...input, locale: unref(locale) }) ?? fallback;
        } catch (error) {
            if (!isSyncUnavailableError(error)) {
                throw error;
            }

            return fallback;
        }
    };
}

/** `createTranslate` over the injected ilingo instance and locale; call it in `setup()`. */
export function useTranslate(): Translate {
    return createTranslate(injectIlingo(), injectLocale());
}
