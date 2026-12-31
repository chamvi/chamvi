/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { describe, expect, it } from 'vitest';
import * as i18n from '@chamvi/i18n';

const EXPORTS = [
    'CATALOGS',
    'DEFAULT_LOCALE',
    'LOCALES',
    'LOCALE_CODES',
    'TranslatorTranslationActionEnglish',
    'TranslatorTranslationActionKey',
    'TranslatorTranslationAgentEnglish',
    'TranslatorTranslationAgentKey',
    'TranslatorTranslationAgentSettingEnglish',
    'TranslatorTranslationAgentSettingKey',
    'TranslatorTranslationAppEnglish',
    'TranslatorTranslationAppKey',
    'TranslatorTranslationApprovalEnglish',
    'TranslatorTranslationApprovalKey',
    'TranslatorTranslationCommonEnglish',
    'TranslatorTranslationCommonKey',
    'TranslatorTranslationComponentEnglish',
    'TranslatorTranslationComponentKey',
    'TranslatorTranslationConnectionEnglish',
    'TranslatorTranslationConnectionKey',
    'TranslatorTranslationEntityEnglish',
    'TranslatorTranslationEntityKey',
    'TranslatorTranslationFieldEnglish',
    'TranslatorTranslationFieldKey',
    'TranslatorTranslationModelEnglish',
    'TranslatorTranslationModelKey',
    'TranslatorTranslationNamespace',
    'TranslatorTranslationRunEnglish',
    'TranslatorTranslationRunKey',
    'TranslatorTranslationScheduleEnglish',
    'TranslatorTranslationScheduleKey',
    'TranslatorTranslationStateEnglish',
    'TranslatorTranslationStateKey',
    'isLocale',
    'matchLocale',
];

describe('public api', () => {
    it('exports exactly the documented names', () => {
        expect(Object.keys(i18n).sort()).toEqual([...EXPORTS].sort());
    });
});
