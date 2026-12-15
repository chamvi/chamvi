/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { TranslatorTranslationCommonKey } from '../../constants/index.ts';
import type { NamespaceTranslations } from '../../types.ts';

export const TranslatorTranslationCommonEnglish : NamespaceTranslations<`${TranslatorTranslationCommonKey}`> = {
    [TranslatorTranslationCommonKey.LAST_RUN]: 'Last run',
    [TranslatorTranslationCommonKey.LOADING]: 'Loading',
    [TranslatorTranslationCommonKey.NO]: 'No',
    [TranslatorTranslationCommonKey.NONE]: 'none',
    [TranslatorTranslationCommonKey.POLLING]: 'polling · {{seconds}} s',
    [TranslatorTranslationCommonKey.REFUSED]: '{{action}} needs {{permission}} for {{target}}.',
    [TranslatorTranslationCommonKey.RESTART_TO_APPLY]: 'Restart the app to apply.',
    [TranslatorTranslationCommonKey.YES]: 'Yes',
};
