/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { buildConnectionFormValidator } from '@chamvi/core-kit';
import type { Container } from 'validup';
import type { ConnectionFormField, ConnectionFormValues } from './types.ts';

/** Whether the form must hold a value for the field: a secret with a stored value keeps it when left empty. */
export function isRequiredField(field: ConnectionFormField): boolean {
    return field.required === true && !field.lock && !(field.kind === 'secret' && field.secretSet);
}

/**
 * The client-side checks of a connection form, built from the field
 * definitions of `GET /connection-types`: one mount per field the form
 * writes (locked fields are not in the form), plus the account id while
 * adding. The server checks again; its issues come back per field.
 */
export function buildConnectionContainer(fields: readonly ConnectionFormField[], adding: boolean): Container<ConnectionFormValues> {
    const rules = fields
        .filter((field) => !field.lock)
        .map((field) => ({
            key: field.key,
            kind: field.kind,
            options: field.options,
            required: isRequiredField(field),
        }));

    return buildConnectionFormValidator(rules, { account: adding });
}
