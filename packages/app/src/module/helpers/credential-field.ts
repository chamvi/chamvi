/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { storedConnectionAccount } from '@chamvi/core';
import type { ConnectionField } from '@chamvi/core';
import type { CredentialFieldInput } from '../types.ts';

/**
 * A field of a multi-instance connection type an account's variable sets
 * (`variable(<account id>)`). A connection name that names no account of
 * `type` has none.
 */
export function credentialField(input: CredentialFieldInput): ConnectionField {
    const {
        type,
        variable,
        kind = 'string',
        ...field
    } = input;

    return {
        ...field,
        kind,
        env: (connection) => {
            const id = storedConnectionAccount(type, connection);

            return id === undefined ? undefined : variable(id);
        },
    };
}
