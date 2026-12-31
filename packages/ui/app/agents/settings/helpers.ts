/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { TranslateSyncFn } from '@ilingo/vue';
import { defineIssueItem } from '@ebec/core';
import type { IssueItem } from '@ebec/core';
import { AgentSettingName } from '@chamvi/core-kit';
import { TranslatorTranslationAgentSettingKey, TranslatorTranslationNamespace } from '@chamvi/i18n';
import { asApiError } from '@chamvi/http-kit';
import { trimModel } from '../../models/helpers.ts';
import { formatBudgetTime } from '../helpers/index.ts';
import {
    BAD_REQUEST,
    MINUTE_MS,
    SETTING_CHANGED,
    SETTING_TEXTS,
} from './constants.ts';
import type { SettingWire } from './types.ts';

export function isSettingConflict(error: unknown): boolean {
    return asApiError(error).code === SETTING_CHANGED;
}

/** The server's refusal of a model as an issue at its field; undefined for any other error. */
export function modelIssueOf(error: unknown): IssueItem | undefined {
    const { code, message } = asApiError(error);

    // no code of the validation catalog: the server's message shows as it is
    return code === BAD_REQUEST ? defineIssueItem({
        code: BAD_REQUEST, 
        message, 
        path: [AgentSettingName.MODEL], 
    }) : undefined;
}

/** The text of a setting's field: empty for no limit and for a model object, a timeout in minutes to the second. */
export function settingDraft({
    name, 
    value, 
    object, 
}: SettingWire): string {
    if (value === undefined || value === false || object) {
        return '';
    }

    return String(name === AgentSettingName.TIMEOUT_MS ? Number((Number(value) / MINUTE_MS).toFixed(3)) : value);
}

/** What was typed, as it is compared and saved. */
export function trimDraft(name: string, draft: string): string {
    return name === AgentSettingName.MODEL ? trimModel(draft) : draft.trim();
}

/** A setting's value in words. */
export function settingText(name: string, value: SettingWire['value'], translate: TranslateSyncFn): string {
    if (value === undefined || value === false) {
        return translate({ namespace: TranslatorTranslationNamespace.AGENT_SETTING, key: TranslatorTranslationAgentSettingKey.NO_LIMIT });
    }

    return name === AgentSettingName.TIMEOUT_MS ? formatBudgetTime(Number(value), translate) : String(value);
}

/** The words of a setting; one that another version of the app stored shows by its name. */
export function settingLabel(name: string, translate: TranslateSyncFn): string {
    const texts = SETTING_TEXTS[name as AgentSettingName];

    return texts ? translate(texts.label) : name;
}
