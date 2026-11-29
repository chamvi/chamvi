/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { TranslatorTranslationActionKey } from '../../constants.ts';
import type { NamespaceTranslations } from '../../types.ts';

export const TranslatorTranslationActionEnglish : NamespaceTranslations<`${TranslatorTranslationActionKey}`> = {
    [TranslatorTranslationActionKey.CANCEL]: 'Cancel',
    [TranslatorTranslationActionKey.CLEAR]: 'Clear',
    [TranslatorTranslationActionKey.CLEAR_FILTER]: 'Clear filter',
    [TranslatorTranslationActionKey.CLEAR_FILTERS]: 'Clear filters',
    [TranslatorTranslationActionKey.CLEAR_SECRET]: 'Clear secret',
    [TranslatorTranslationActionKey.DELETE]: 'Delete',
    [TranslatorTranslationActionKey.DELETE_ACCOUNT]: 'Delete account',
    [TranslatorTranslationActionKey.KEEP_ACCOUNT]: 'Keep account',
    [TranslatorTranslationActionKey.KEEP_CURRENT]: 'Keep current',
    [TranslatorTranslationActionKey.KEEP_SECRET]: 'Keep secret',
    [TranslatorTranslationActionKey.KEEP_SESSION]: 'Keep session',
    [TranslatorTranslationActionKey.LOAD_MORE]: 'Load more',
    [TranslatorTranslationActionKey.OPEN_APPROVALS]: 'Open approvals',
    [TranslatorTranslationActionKey.RELOAD_VALUES]: 'Reload values',
    [TranslatorTranslationActionKey.REPLACE]: 'Replace',
    [TranslatorTranslationActionKey.RESET]: 'Reset',
    [TranslatorTranslationActionKey.RESET_SESSION]: 'Reset session',
    [TranslatorTranslationActionKey.SAVE]: 'Save',
    [TranslatorTranslationActionKey.SIGN_OUT]: 'Sign out',
    [TranslatorTranslationActionKey.START_RUN]: 'Start run',
    [TranslatorTranslationActionKey.TEST]: 'Test',
    [TranslatorTranslationActionKey.VIEW_ALL_RUNS]: 'View all runs',
};
