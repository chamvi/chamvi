/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { TranslatorTranslationModelKey } from '../../constants/index.ts';
import type { NamespaceTranslations } from '../../types.ts';

export const TranslatorTranslationModelEnglish : NamespaceTranslations<`${TranslatorTranslationModelKey}`> = {
    [TranslatorTranslationModelKey.ADD_PROVIDER]: 'Add provider',
    [TranslatorTranslationModelKey.AGENTS_EMPTY]: 'No agent of this app uses a model.',
    [TranslatorTranslationModelKey.AGENTS_FORBIDDEN]: 'The agents are not listed: that needs {{permission}}.',
    [TranslatorTranslationModelKey.APPLIES_AGENT]: 'Applies to new runs. Runs that started keep their model.',
    [TranslatorTranslationModelKey.APPLIES_DEFAULT]: 'Applies to new runs. Agents with their own model are not affected.',
    [TranslatorTranslationModelKey.BACK]: 'models',
    [TranslatorTranslationModelKey.CHANGE_ACTION]: 'Changing the model',
    [TranslatorTranslationModelKey.CONFLICT]: 'Somebody else changed the model meanwhile. It is {{model}} now; save again to replace it.',
    [TranslatorTranslationModelKey.CONFLICT_RESET]: 'Somebody else changed the model meanwhile. It is {{model}} now; nothing was reset.',
    [TranslatorTranslationModelKey.DEFAULT]: 'Default model',
    [TranslatorTranslationModelKey.DEFAULT_TARGET]: 'every agent',
    [TranslatorTranslationModelKey.DIALOG_TITLE]: 'Model of {{name}}',
    [TranslatorTranslationModelKey.ID]: 'Model id',
    [TranslatorTranslationModelKey.INSTEAD_OF]: 'instead of {{model}}',
    [TranslatorTranslationModelKey.INVALID]: 'A model is written <provider>/<model id>, with at most {{max}} characters',
    [TranslatorTranslationModelKey.LEDE]: 'Which model each agent uses. A change applies to new runs, without a restart.',
    [TranslatorTranslationModelKey.MODEL_FOR_NEW_RUNS]: 'Model for new runs',
    [TranslatorTranslationModelKey.NAME]: 'Name',
    [TranslatorTranslationModelKey.NONE]: 'no model',
    [TranslatorTranslationModelKey.NOT_REGISTERED]: 'not registered',
    [TranslatorTranslationModelKey.OBJECT]: 'Set in code as an object: {{model}}',
    [TranslatorTranslationModelKey.PROVIDER]: 'Provider',
    [TranslatorTranslationModelKey.PROVIDERS]: 'Providers',
    [TranslatorTranslationModelKey.PROVIDERS_EMPTY]: 'No providers yet.',
    [TranslatorTranslationModelKey.PROVIDER_ADDED]: 'Provider {{name}} added',
    [TranslatorTranslationModelKey.PROVIDER_DELETED]: 'Provider {{name}} deleted',
    [TranslatorTranslationModelKey.PROVIDER_IN_USE]: 'Used by {{users}}: new runs fail until another model is set.',
    [TranslatorTranslationModelKey.PROVIDER_IN_USE_DEFAULT]: 'the default model',
    [TranslatorTranslationModelKey.PROVIDER_IN_USE_UNKNOWN]: 'Could not check who uses this provider. New runs with a model of it fail.',
    [TranslatorTranslationModelKey.PROVIDER_MISSING]: 'There is no provider {{name}}.',
    [TranslatorTranslationModelKey.PROVIDER_PROBLEM]: 'Provider {{name}}: {{problem}}',
    [TranslatorTranslationModelKey.READ_ACTION]: 'This page',
    [TranslatorTranslationModelKey.REMOVE_DESCRIPTION]: 'This app does not register {{name}}. If it comes back, it starts with the values of its code.',
    [TranslatorTranslationModelKey.REMOVE_QUESTION]: 'Reset every setting of {{name}}?',
    [TranslatorTranslationModelKey.SAVED]: 'The model of {{name}} is {{model}}',
    [TranslatorTranslationModelKey.SAVED_DEFAULT]: 'The default model is {{model}}',
    [TranslatorTranslationModelKey.SET_BY]: 'Set by',
    [TranslatorTranslationModelKey.SOURCE_CODE]: 'code',
    [TranslatorTranslationModelKey.SOURCE_ENV]: 'the environment',
    [TranslatorTranslationModelKey.SOURCE_FILE]: 'the config file',
    [TranslatorTranslationModelKey.SOURCE_STORE]: 'stored here',
    [TranslatorTranslationModelKey.STATUS_CONFIGURED]: 'configured',
    [TranslatorTranslationModelKey.STATUS_PROBLEM]: 'not usable',
    [TranslatorTranslationModelKey.USE_AGAIN]: 'Use {{model}} again',
    [TranslatorTranslationModelKey.USE_NONE]: 'Remove this model',
};
