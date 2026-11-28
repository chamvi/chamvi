/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { definePlural } from 'ilingo';
import { TranslatorTranslationAppKey } from '../../constants.ts';
import type { NamespaceTranslations } from '../../types.ts';

export const TranslatorTranslationAppEnglish : NamespaceTranslations<`${TranslatorTranslationAppKey}`> = {
    [TranslatorTranslationAppKey.BRAND]: 'chamvi',
    [TranslatorTranslationAppKey.DARK_MODE]: 'Dark mode',
    [TranslatorTranslationAppKey.LIGHT_MODE]: 'Light mode',
    [TranslatorTranslationAppKey.NAV_CONNECT]: 'Connect',
    [TranslatorTranslationAppKey.NAV_MAIN]: 'Main',
    [TranslatorTranslationAppKey.NAV_OPERATE]: 'Operate',
    [TranslatorTranslationAppKey.NAV_WAITING]: '{{count}} waiting',
    [TranslatorTranslationAppKey.PRINCIPAL_GRANTS]: definePlural({ one: '{{kind}} · {{count}} permission', other: '{{kind}} · {{count}} permissions' }),
};
