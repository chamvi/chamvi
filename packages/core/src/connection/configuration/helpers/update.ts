/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ConnectionFieldSource } from '@chamvi/core-kit';
import { IssueCode, defineIssueItem } from '@ebec/core';
import type { Issue } from '@ebec/core';
import { ValidupError } from 'validup';
import { connectionFieldLock, isConnectionFieldStored } from './declared.ts';
import type {
    ConnectionConfigUpdate,
    ConnectionConfigView,
    ConnectionField,
    ConnectionTypeDefinition,
    ConnectionValue,
    ConnectionValues,
} from '../../types.ts';
import { requiredConnectionFields } from '../../resolve.ts';
import { normalizeConnectionSetting } from './fields.ts';
import { lockedConnectionValues } from './identity.ts';
import type { ConnectionFormInput, ConnectionTarget } from './types.ts';

/**
 * Turns a form into a store update, or throws a ValidupError with one issue
 * per field. Empty values are unset. Issues name known fields only and never
 * carry a value: a body may hold a secret anywhere.
 */
export function toConnectionConfigUpdate(
    definition: ConnectionTypeDefinition,
    input: ConnectionFormInput,
    target: ConnectionTarget | undefined,
    stored: ConnectionConfigView | undefined,
): ConnectionConfigUpdate {
    const issues: Issue[] = [];
    const fail = (path: string[], message: string) => {
        issues.push(defineIssueItem({
            code: IssueCode.VALUE_INVALID,
            path,
            message,
        }));
    };
    const fields = new Map(definition.fields.map((field) => [field.key, field]));
    const lockMessage = (lock: ConnectionFieldSource) => (lock.kind === 'env' ? `is set from ${lock.variable}` : 'is set in code');
    /** The field of a secret operation, after reporting every reason it cannot be written. */
    const secretField = (key: string, path: string[]): ConnectionField | undefined => {
        const field = fields.get(key);

        if (!field || field.kind !== 'secret') {
            fail(path.slice(0, -1), 'names a field that is no secret of this connection type');

            return undefined;
        }

        const lock = connectionFieldLock(target?.declared, field);

        if (lock) {
            fail(path, lockMessage(lock));

            return undefined;
        }

        return field;
    };
    const settings: [string, ConnectionValue][] = [];

    for (const [key, raw] of Object.entries(input.settings ?? {})) {
        const field = fields.get(key);

        if (!field) {
            fail(['settings'], 'names a field this connection type does not have');

            continue;
        }

        if (field.kind === 'secret') {
            fail(['settings', key], 'is a secret: send it in the secrets');

            continue;
        }

        const value = normalizeConnectionSetting(field, raw);

        if (value === undefined) {
            fail(['settings', key], `must be a valid ${field.kind}`);
        } else if (value !== null) {
            const lock = connectionFieldLock(target?.declared, field);

            if (lock) {
                fail(['settings', key], lockMessage(lock));
            } else {
                settings.push([key, value]);
            }
        }
    }

    const set: [string, string][] = [];

    for (const [key, raw] of Object.entries(input.set ?? {})) {
        // an untouched secret input keeps what is stored
        if (raw === '' || raw === null) {
            continue;
        }

        const path = ['secrets', 'set', key];

        if (secretField(key, path)) {
            if (typeof raw === 'string') {
                set.push([key, raw]);
            } else {
                fail(path, 'must be a string');
            }
        }
    }

    const clear = input.clear ?? [];
    const newSettings = Object.fromEntries(settings);
    const newSecrets = Object.fromEntries(set);

    for (const key of clear) {
        const path = ['secrets', 'clear', key];

        // the store applies a clear after a set: the new value would be dropped without a word
        if (secretField(key, path) && Object.hasOwn(newSecrets, key)) {
            fail(path, 'is also set: either set or clear it');
        }
    }

    // clearing is the one way a required value may go, also when an earlier clear already took another
    const clearOnly = !input.settings && set.length === 0 && clear.length > 0;

    const settingsAfter = input.settings ? newSettings : stored?.settings as ConnectionValues | undefined;
    const required = requiredConnectionFields(definition, {
        ...settingsAfter,
        ...newSecrets,
        ...(target && lockedConnectionValues(target)),
    });

    for (const field of required) {
        if (clearOnly || connectionFieldLock(target?.declared, field)) {
            continue;
        }

        if (field.kind === 'secret') {
            // a cleared one is allowed: the connection reports incomplete
            if (!clear.includes(field.key) && !Object.hasOwn(newSecrets, field.key) && !isConnectionFieldStored(field, stored)) {
                fail(['secrets', 'set', field.key], 'is required');
            }
        } else if (input.settings ? !Object.hasOwn(newSettings, field.key) : !isConnectionFieldStored(field, stored)) {
            fail(['settings', field.key], 'is required');
        }
    }

    if (issues.length > 0) {
        throw new ValidupError(issues);
    }

    const hasSecrets = set.length > 0 || clear.length > 0;

    return {
        ...(input.settings && { settings: newSettings }),
        ...(hasSecrets && {
            secrets: {
                ...(set.length > 0 && { set: newSecrets }),
                ...(clear.length > 0 && { clear: [...clear] }),
            },
        }),
    };
}

/** Whether a save would leave the stored configuration as it is: such a save writes nothing and asks for no restart. */
export function isConnectionConfigUnchanged(update: ConnectionConfigUpdate, stored: ConnectionConfigView | undefined): boolean {
    if (update.secrets) {
        return false;
    }

    if (!update.settings) {
        return true;
    }

    const before = stored?.settings ?? {};
    const keys = Object.keys(update.settings);

    return keys.length === Object.keys(before).length &&
        keys.every((key) => Object.hasOwn(before, key) && JSON.stringify(update.settings?.[key]) === JSON.stringify(before[key]));
}
