/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { TranslatorTranslationStateKey } from '../../constants/index.ts';
import type { NamespaceTranslations } from '../../types.ts';

export const TranslatorTranslationStateEnglish : NamespaceTranslations<`${TranslatorTranslationStateKey}`> = {
    [TranslatorTranslationStateKey.COLLECTIONS]: 'Collections',
    [TranslatorTranslationStateKey.COLLECTIONS_EMPTY_TEXT]: '{{name}} declares no state collections in defineModelAgent({ state }).',
    [TranslatorTranslationStateKey.COLLECTIONS_EMPTY_TITLE]: 'No collections',
    [TranslatorTranslationStateKey.DOCS_EMPTY_TEXT]: '{{name}} holds no documents yet.',
    [TranslatorTranslationStateKey.DOCS_EMPTY_TITLE]: 'No documents',
    [TranslatorTranslationStateKey.DOCS_FIRST]: 'Showing the first {{count}} documents.',
    [TranslatorTranslationStateKey.FORBIDDEN]: 'Reading agent state needs {permission}.',
    [TranslatorTranslationStateKey.FORBIDDEN_PRIVATE]: 'Reading agent state needs {permission} and, for this private agent, {agentPermission}.',
    [TranslatorTranslationStateKey.KEY]: 'Key',
    [TranslatorTranslationStateKey.KEYS_EMPTY_TEXT]: '{{name}} has not written anything with state.set(). Keys appear here after its first run that does.',
    [TranslatorTranslationStateKey.KEYS_EMPTY_TITLE]: 'No keys yet',
    [TranslatorTranslationStateKey.KEY_VALUE]: 'Key-value',
    [TranslatorTranslationStateKey.KINDS]: 'State kinds',
    [TranslatorTranslationStateKey.LEDE]: 'What {{name}} remembers between runs. Read-only for now.',
    [TranslatorTranslationStateKey.READ_ONLY]: 'read-only',
    [TranslatorTranslationStateKey.SHOWN]: '{{count}} shown',
    [TranslatorTranslationStateKey.TITLE]: 'State',
    [TranslatorTranslationStateKey.VALUE]: 'Value',
    [TranslatorTranslationStateKey.VALUE_JSON]: 'Value (JSON)',
};
