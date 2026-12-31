/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { isConnectionFieldRequired, parseConnectionNumberDraft } from '@chamvi/core-kit';
import type { ConnectionSettingsWire, ConnectionTypeWire } from '@chamvi/http-kit';
import type { ConnectionFormField, ConnectionFormValues } from './types.ts';

/** A field as the form shows it for `view` and the text of its controls. */
export function toFormField(
    field: ConnectionTypeWire['fields'][number],
    view: ConnectionSettingsWire | undefined,
    values: ConnectionFormValues,
): ConnectionFormField {
    const current = view?.fields.find((entry) => entry.key === field.key);
    const source = current?.source;

    return {
        ...field,
        // as the form shows it now: another field may decide
        required: isConnectionFieldRequired(field, values),
        ...((source?.kind === 'env' || source?.kind === 'code') && { lock: source }),
        secretSet: current?.set === true,
    };
}

/** The text a control shows for a stored value. */
export function toDraft(value: unknown): string {
    if (Array.isArray(value)) {
        return value.join(', ');
    }

    return value === undefined || value === null ? '' : String(value);
}

/** The API's typed value of a text input; empty is unset (the server's rule); the container refused any other non-number. */
export function toSetting(field: ConnectionFormField, draft: string): unknown {
    switch (field.kind) {
        case 'number':
            return parseConnectionNumberDraft(draft) ?? draft.trim();
        case 'boolean':
            return draft === '' ? '' : draft === 'true';
        case 'list': {
            const items = draft.split(',').map((item) => item.trim()).filter((item) => item.length > 0);

            return items.length > 0 ? items : '';
        }
        default:
            return draft;
    }
}

/**
 * Where the form's secrets would go as it shows it now: the account (its row)
 * and every field that decides on the destination, one that env or code sets
 * by its source. A secret was typed for one of these and is never moved to
 * another.
 */
export function secretDestinationOf(
    fields: readonly ConnectionFormField[],
    values: ConnectionFormValues,
    view: ConnectionSettingsWire | undefined,
): string {
    return JSON.stringify([
        view?.generation,
        ...fields.filter((field) => field.bindsSecrets).map((field) => [field.key, field.lock ?? values[field.key] ?? '']),
    ]);
}
