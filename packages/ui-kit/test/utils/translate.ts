/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { CATALOGS, DEFAULT_LOCALE } from '@chamvi/i18n';
import { Ilingo, MemoryStore } from 'ilingo';
import { createTranslate } from '../../src/core/translator/translate.ts';

/** The kit's catalogs in English, for a pure helper that takes `translate`. */
export const translate = createTranslate(new Ilingo({ store: new MemoryStore({ data: CATALOGS }) }), DEFAULT_LOCALE);
