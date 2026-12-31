/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { TranslatorTranslationAgentSettingKey } from '../../constants/index.ts';
import type { NamespaceTranslations } from '../../types.ts';

export const TranslatorTranslationAgentSettingEnglish : NamespaceTranslations<`${TranslatorTranslationAgentSettingKey}`> = {
    [TranslatorTranslationAgentSettingKey.APPLIES]: 'Applies to new runs; runs that started keep their settings. The limit on runs at once applies immediately.',
    [TranslatorTranslationAgentSettingKey.ASSIGNED]: 'assigned',
    [TranslatorTranslationAgentSettingKey.BACK]: 'agents / {{name}} / settings',
    [TranslatorTranslationAgentSettingKey.CHANGE_ACTION]: 'Changing the settings',
    [TranslatorTranslationAgentSettingKey.CONCURRENCY_MAX_RUNS]: 'Runs at once',
    [TranslatorTranslationAgentSettingKey.CONCURRENCY_MAX_RUNS_HINT]: 'Across every channel',
    [TranslatorTranslationAgentSettingKey.CONFLICT]: 'Somebody else changed these settings meanwhile. What you typed is still here, next to the value stored now; save again to replace it.',
    [TranslatorTranslationAgentSettingKey.DEFAULT]: 'default',
    [TranslatorTranslationAgentSettingKey.EMPTY]: 'No setting of {{name}} is stored.',
    [TranslatorTranslationAgentSettingKey.FROM_CODE]: 'from code',
    [TranslatorTranslationAgentSettingKey.IGNORED]: 'not used',
    [TranslatorTranslationAgentSettingKey.INSTEAD_OF]: 'instead of {{value}}',
    [TranslatorTranslationAgentSettingKey.LEDE]: 'Values here win over the code. Instructions, tools, permissions and channels stay in code.',
    [TranslatorTranslationAgentSettingKey.MAX_STEPS]: 'Max steps',
    [TranslatorTranslationAgentSettingKey.MAX_STEPS_HINT]: 'Model calls per run',
    [TranslatorTranslationAgentSettingKey.MAX_TOKENS]: 'Max tokens',
    [TranslatorTranslationAgentSettingKey.MAX_TOKENS_HINT]: 'Per run, all calls together',
    [TranslatorTranslationAgentSettingKey.MINUTES]: 'min',
    [TranslatorTranslationAgentSettingKey.MODEL]: 'Model',
    [TranslatorTranslationAgentSettingKey.MODEL_HINT]: 'Provider and model id',
    [TranslatorTranslationAgentSettingKey.NOT_FOUND]: 'This app registers no agent {{name}}, and no setting of it is stored.',
    [TranslatorTranslationAgentSettingKey.NOW]: 'now {{value}}',
    [TranslatorTranslationAgentSettingKey.NO_LIMIT]: 'no limit',
    [TranslatorTranslationAgentSettingKey.OVERRIDDEN]: 'overridden',
    [TranslatorTranslationAgentSettingKey.RESET_PENDING]: 'reset on save',
    [TranslatorTranslationAgentSettingKey.SAVED]: 'Settings of {{name}} saved',
    [TranslatorTranslationAgentSettingKey.TIMEOUT_MS]: 'Timeout',
    [TranslatorTranslationAgentSettingKey.TIMEOUT_MS_HINT]: 'Per execution',
    [TranslatorTranslationAgentSettingKey.TITLE]: 'Settings of {{name}}',
    [TranslatorTranslationAgentSettingKey.UNREGISTERED]: 'This app does not register {{name}}. Its stored settings can only be reset.',
};
