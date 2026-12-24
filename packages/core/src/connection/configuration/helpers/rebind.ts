/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ConflictError } from '@chamvi/errors';
import { IssueCode, defineIssueItem } from '@ebec/core';
import type { Issue } from '@ebec/core';
import { ValidupError } from 'validup';
import { connectionFieldLock, isConnectionFieldStored } from '../../declared.ts';
import type { ConnectionConfigUpdate, ConnectionConfigView } from '../../types.ts';
import type { ConnectionTarget } from '../types.ts';

/**
 * A save moving a field that decides where secrets go must bring every secret
 * again: otherwise whoever may edit settings could send the stored ones to a
 * host of their choice. An env or code secret cannot be re-entered, so such a
 * change is refused (409, naming the field and the secret's origin only).
 */
export function assertConnectionSecretsRebound(
    target: ConnectionTarget,
    stored: ConnectionConfigView | undefined,
    update: ConnectionConfigUpdate,
): void {
    if (!update.settings) {
        return;
    }

    const { fields } = target.definition;
    const moved = fields.filter((field) => field.bindsSecrets &&
        !connectionFieldLock(target.declared, field) &&
        JSON.stringify(update.settings?.[field.key]) !== JSON.stringify(stored?.settings[field.key]));
    const [first] = moved;

    if (first === undefined) {
        return;
    }

    const issues: Issue[] = [];

    for (const field of fields) {
        if (field.kind !== 'secret') {
            continue;
        }

        const lock = connectionFieldLock(target.declared, field);

        if (lock) {
            const origin = lock.kind === 'env' ? `${field.label} is set from ${lock.variable}` : `${field.label} is set in code`;

            throw new ConflictError({ message: `${first.label} cannot change here: ${origin}, and it decides where that secret is sent.` });
        }

        const carried = update.secrets?.set?.[field.key] !== undefined || update.secrets?.clear?.includes(field.key) === true;

        if (!carried && isConnectionFieldStored(field, stored)) {
            issues.push(defineIssueItem({
                code: IssueCode.VALUE_INVALID,
                path: ['secrets', 'set', field.key],
                message: `must be entered again: ${first.label} changes where it is sent`,
            }));
        }
    }

    if (issues.length > 0) {
        throw new ValidupError(issues);
    }
}
