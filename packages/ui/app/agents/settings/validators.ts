/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { IssueCode } from '@ebec/core';
import { AGENT_TIMEOUT_MAX_MS, AgentSettingName, parseConnectionNumberDraft } from '@chamvi/core-kit';
import { createValidupError, defineValidator } from 'validup';
import type { Validator } from 'validup';
import { isModel } from '../../forms/validators.ts';
import { MINUTE_MS, TIMEOUT_MIN_MINUTES, UNLIMITED_SETTINGS } from './constants.ts';

/** Minutes, kept to the second. */
function parseTimeout(draft: string): number {
    const minutes = parseConnectionNumberDraft(draft);

    if (minutes === undefined) {
        throw createValidupError(undefined, IssueCode.NUMERIC, 'must be a number');
    }

    const value = Math.round(minutes * 60) * 1000;

    if (value < 1000) {
        throw createValidupError(undefined, IssueCode.MIN_VALUE, 'is too short', { min: TIMEOUT_MIN_MINUTES });
    }

    if (value > AGENT_TIMEOUT_MAX_MS) {
        throw createValidupError(undefined, IssueCode.MAX_VALUE, 'is too long', { max: Math.floor(AGENT_TIMEOUT_MAX_MS / MINUTE_MS) });
    }

    return value;
}

function parseLimit(draft: string): number {
    const value = parseConnectionNumberDraft(draft);

    if (!Number.isSafeInteger(value)) {
        throw createValidupError(undefined, IssueCode.INTEGER, 'must be an integer');
    }

    if (value! < 1) {
        throw createValidupError(undefined, IssueCode.MIN_VALUE, 'must be at least 1', { min: 1 });
    }

    return value!;
}

/** The text of a setting's field; returns the value to store. `invalidModel` is the translated text of a malformed model. */
/** A limit as the API takes it; throws the issue of a text that is none. */
function parseDraft(name: string, draft: string): number | false {
    if (draft === '') {
        if (UNLIMITED_SETTINGS.includes(name)) {
            return false;
        }

        throw createValidupError(undefined, IssueCode.REQUIRED, 'is required');
    }

    return name === AgentSettingName.TIMEOUT_MS ? parseTimeout(draft) : parseLimit(draft);
}

/** Whether a limit is only written differently (`020`, `15.0`): storing it would cut the agent off from its code. */
export function isSameLimit(name: string, draft: string, value: unknown): boolean {
    if (name === AgentSettingName.MODEL) {
        return false;
    }

    try {
        return parseDraft(name, draft) === value;
    } catch {
        return false;
    }
}

export function isSettingDraft(name: string, invalidModel: string): Validator {
    if (name === AgentSettingName.MODEL) {
        return isModel(invalidModel);
    }

    return defineValidator({ run: ({ value }) => parseDraft(name, typeof value === 'string' ? value.trim() : '') });
}
