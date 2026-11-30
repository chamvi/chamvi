/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { GetContext } from 'ilingo';

export type TranslatorInstallOptions = {
    locale?: string,
};

/** A lookup to resolve later in the current locale (a label of a constant table). */
export type TranslateInput = Omit<GetContext, 'locale'>;
