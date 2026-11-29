/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { IssueCode } from '@ebec/core';
import { createValidator } from '@validup/zod';
import { Container } from 'validup';
import { z } from 'zod';
import { reportCode } from '../../helpers/schemas/index.ts';
import { CONNECTION_FORM_ACCOUNT_KEY } from './constants.ts';
import { parseConnectionNumberDraft } from './helpers.ts';
import type { ConnectionFormFieldRule } from './types.ts';

function isBlank(value: unknown): boolean {
    return typeof value !== 'string' || value.trim() === '';
}

/** The account id while adding: required. Its format is the server's to check. */
function accountDraftSchema() {
    return z.unknown().check((ctx) => {
        if (isBlank(ctx.value)) {
            reportCode(ctx, IssueCode.REQUIRED, 'is required');
        }
    });
}

/**
 * One field's draft (the text of its control): required when the form must
 * hold a value, and of its kind when set. Empty is unset, the server's rule.
 * Never echoes the value: a secret goes through here too.
 */
function fieldDraftSchema(rule: ConnectionFormFieldRule) {
    return z.unknown().check((ctx) => {
        if (isBlank(ctx.value)) {
            if (rule.required) {
                reportCode(ctx, IssueCode.REQUIRED, 'is required');
            }

            return;
        }

        const text = String(ctx.value).trim();

        if (rule.kind === 'number' && parseConnectionNumberDraft(text) === undefined) {
            reportCode(ctx, IssueCode.NUMERIC, 'must be a number');
        } else if (rule.kind === 'select' && !(rule.options ?? []).includes(text)) {
            reportCode(ctx, IssueCode.VALUE_INVALID, 'must be one of the options');
        } else if (rule.kind === 'boolean' && text !== 'true' && text !== 'false') {
            reportCode(ctx, IssueCode.VALUE_INVALID, 'must be yes or no');
        }
    });
}

/**
 * The client-side checks of a connection form, one mount per field rule,
 * plus the account id (at `CONNECTION_FORM_ACCOUNT_KEY`) while adding. The
 * drafts pass through unchanged; the server checks the body again.
 */
export function buildConnectionFormValidator(
    rules: readonly ConnectionFormFieldRule[],
    options: { account: boolean },
): Container<Record<string, string>> {
    const container = new Container<Record<string, string>>();

    if (options.account) {
        container.mount(CONNECTION_FORM_ACCOUNT_KEY, createValidator(accountDraftSchema()));
    }

    for (const rule of rules) {
        container.mount(rule.key, createValidator(fieldDraftSchema(rule)));
    }

    return container;
}
