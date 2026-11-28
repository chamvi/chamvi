/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { describe, expect, it } from 'vitest';
import {
    DEFAULT_LOCALE,
    LOCALES,
    LOCALE_CODES,
    isLocale,
    matchLocale,
} from '@chamvi/i18n';

describe('the locale registry', () => {
    it('ships English only, as the default', () => {
        expect(LOCALES).toEqual([{ code: 'en', nativeName: 'English' }]);
        expect(LOCALE_CODES).toEqual(['en']);
        expect(DEFAULT_LOCALE).toBe('en');
    });

    it('recognises a supported code only', () => {
        expect(isLocale('en')).toBe(true);
        expect(isLocale('de')).toBe(false);
        expect(isLocale('en-US')).toBe(false);
        expect(isLocale(1)).toBe(false);
    });

    it('narrows a BCP-47 tag onto a supported locale', () => {
        expect(matchLocale('en-US')).toBe('en');
        expect(matchLocale('EN-gb')).toBe('en');
        expect(matchLocale('en')).toBe('en');
    });

    it('matches no unauthored language', () => {
        expect(matchLocale('de-DE')).toBeUndefined();
        expect(matchLocale('')).toBeUndefined();
        expect(matchLocale(null)).toBeUndefined();
        expect(matchLocale()).toBeUndefined();
    });
});
