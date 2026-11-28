/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { GetContextReactive } from '@ilingo/vue';
import type { GetContext } from 'ilingo';

export type TranslatorInstallOptions = {
    locale?: string,
};

/**
 * One entry of a `useTranslations` batch: `namespace` and `key`, plus an
 * optional `count` for the plural form and `data` for interpolation, each
 * may be a ref. The output map is keyed by `key`, so one batch lists a key
 * once.
 */
export type TranslationsInput = GetContextReactive;

/** A synchronous lookup in the current locale. */
export type TranslateInput = Omit<GetContext, 'locale'>;

/** Resolves a lookup now, or `<namespace>.<key>` for a missing key. */
export type Translate = (input: TranslateInput) => string;
