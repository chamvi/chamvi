/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { InvalidAgentDefinitionError } from '../../../errors/index.ts';
import type { ConnectionConfigUpdate, ConnectionField } from '../../types.ts';
import type { ConnectionConfigServiceContext } from '../types.ts';
import { connectionFieldLock } from './declared.ts';
import type { ConnectionTarget } from './types.ts';

/**
 * What a save lacks to replace the stored secrets that do not open
 * (`unreadable`): the fields it does not set, an optional one also counting
 * as replaced when it is cleared. A field env or code sets is never among
 * them: the form cannot set it, and its stored value is not used.
 */
export function missingRepairFields(
    target: ConnectionTarget,
    unreadable: readonly string[],
    update: ConnectionConfigUpdate,
): ConnectionField[] {
    return target.definition.fields.filter((field) => unreadable.includes(field.key) &&
        !connectionFieldLock(target.declared, field) &&
        update.secrets?.set?.[field.key] === undefined &&
        (field.required || !update.secrets?.clear?.includes(field.key)));
}

/** Whether a reset of `name` has something to discard and a keyring to do it with. */
export async function isConnectionResettable(ctx: ConnectionConfigServiceContext, name: string): Promise<boolean> {
    try {
        const unreadable = await ctx.configs?.findUnreadableSecrets(name) ?? [];

        return unreadable.length > 0;
    } catch (error) {
        // no usable keyring: the reset would be refused, naming the variable
        if (error instanceof InvalidAgentDefinitionError) {
            return false;
        }

        throw error;
    }
}
