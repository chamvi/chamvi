/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { AgentSettingName } from '@chamvi/core-kit';
import { TranslatorTranslationAgentSettingKey, TranslatorTranslationNamespace } from '@chamvi/i18n';
import type { TranslateInput } from '@chamvi/ui-kit';

/** The code of a save refused because somebody changed a setting since it was read. */
export const SETTING_CHANGED = 'agent_setting_changed';

/** The code of a save refused for its value; of the settings only a model is checked beyond its form. */
export const BAD_REQUEST = 'bad_request';

export const MINUTE_MS = 60_000;

/** The shortest timeout the form takes: a second, in minutes. */
export const TIMEOUT_MIN_MINUTES = 0.017;

/** The settings whose empty field means no limit; every other one needs a value. */
export const UNLIMITED_SETTINGS: readonly string[] = [AgentSettingName.MAX_TOKENS, AgentSettingName.CONCURRENCY_MAX_RUNS];

const text = (key: TranslatorTranslationAgentSettingKey): TranslateInput => ({ namespace: TranslatorTranslationNamespace.AGENT_SETTING, key });

export const SETTING_TEXTS: Partial<Record<AgentSettingName, { label: TranslateInput; hint: TranslateInput }>> = {
    [AgentSettingName.MODEL]: {
        label: text(TranslatorTranslationAgentSettingKey.MODEL),
        hint: text(TranslatorTranslationAgentSettingKey.MODEL_HINT),
    },
    [AgentSettingName.MAX_STEPS]: {
        label: text(TranslatorTranslationAgentSettingKey.MAX_STEPS),
        hint: text(TranslatorTranslationAgentSettingKey.MAX_STEPS_HINT),
    },
    [AgentSettingName.MAX_TOKENS]: {
        label: text(TranslatorTranslationAgentSettingKey.MAX_TOKENS),
        hint: text(TranslatorTranslationAgentSettingKey.MAX_TOKENS_HINT),
    },
    [AgentSettingName.TIMEOUT_MS]: {
        label: text(TranslatorTranslationAgentSettingKey.TIMEOUT_MS),
        hint: text(TranslatorTranslationAgentSettingKey.TIMEOUT_MS_HINT),
    },
    [AgentSettingName.CONCURRENCY_MAX_RUNS]: {
        label: text(TranslatorTranslationAgentSettingKey.CONCURRENCY_MAX_RUNS),
        hint: text(TranslatorTranslationAgentSettingKey.CONCURRENCY_MAX_RUNS_HINT),
    },
};
