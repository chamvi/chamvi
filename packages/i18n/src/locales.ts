/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { LocaleCode, LocaleDescriptor } from './types.ts';

/**
 * The locales chamvi ships catalogs for, in display order. `nativeName` is
 * the language's name in itself. Adding one is an approved change: the
 * dashboard pins its locale today, so a new catalog is not shown yet.
 */
export const LOCALES = [
    { code: 'en', nativeName: 'English' },
] as const satisfies readonly LocaleDescriptor[];

/** The fallback locale; ilingo narrows `en-US` to `en` itself. */
export const DEFAULT_LOCALE: LocaleCode = 'en';

export const LOCALE_CODES: readonly LocaleCode[] = LOCALES.map((locale) => locale.code);

export function isLocale(input: unknown): input is LocaleCode {
    return typeof input === 'string' && (LOCALE_CODES as readonly string[]).includes(input);
}

/**
 * Narrow a BCP-47 tag (`en-US`, a browser language) onto a supported catalog
 * locale, or `undefined` when its language is not authored.
 */
export function matchLocale(input?: string | null): LocaleCode | undefined {
    if (!input) {
        return undefined;
    }

    const [short] = input.toLowerCase().split('-');

    return isLocale(short) ? short : undefined;
}
