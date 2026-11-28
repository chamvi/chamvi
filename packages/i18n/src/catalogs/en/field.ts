/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { TranslatorTranslationFieldKey } from '../../constants/index.ts';
import type { NamespaceTranslations } from '../../types.ts';

export const TranslatorTranslationFieldEnglish : NamespaceTranslations<`${TranslatorTranslationFieldKey}`> = {
    [TranslatorTranslationFieldKey.ACCOUNT_ID]: 'Account id',
    [TranslatorTranslationFieldKey.CREATED_FROM]: 'Created from',
    [TranslatorTranslationFieldKey.CREATED_IN]: 'Created in',
    [TranslatorTranslationFieldKey.CREATED_UNTIL]: 'Created until',
    [TranslatorTranslationFieldKey.STATUS]: 'Status',
    [TranslatorTranslationFieldKey.STATUS_FILTER]: 'Status filter',
    [TranslatorTranslationFieldKey.TYPE]: 'type',
};
