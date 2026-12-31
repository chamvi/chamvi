/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ConflictError } from '@chamvi/errors';
import { InvalidAgentDefinitionError, LeaseLostError } from '../../../errors/index.ts';
import { requiredConnectionFields } from '../../resolve.ts';
import type { ConnectionConfigUpdate, ConnectionConfigView, ConnectionField } from '../../types.ts';
import type { ConnectionConfigServiceContext } from '../types.ts';
import { connectionFieldLock } from './declared.ts';
import { connectionIdentityValues } from './identity.ts';
import type { ConnectionTarget } from './types.ts';

/**
 * What a save lacks to replace the stored secrets that do not open
 * (`unreadable`): the fields it does not set, an optional one also counting
 * as replaced when it is cleared. A field env or code sets is never among
 * them: the form cannot set it, and its stored value is not used.
 */
export function missingRepairFields(
    target: ConnectionTarget,
    stored: Pick<ConnectionConfigView, 'settings'>,
    unreadable: readonly string[],
    update: ConnectionConfigUpdate,
): ConnectionField[] {
    const required = requiredConnectionFields(target.definition, connectionIdentityValues(target, update.settings ?? stored.settings));

    return target.definition.fields.filter((field) => unreadable.includes(field.key) &&
        !connectionFieldLock(target.declared, field) &&
        update.secrets?.set?.[field.key] === undefined &&
        (required.includes(field) || !update.secrets?.clear?.includes(field.key)));
}

/**
 * Runs a write of `name` under its one-shot lease. A lease lost before the
 * write is a refusal the caller may retry, since nothing was written: mapped
 * here, as `lease_lost` is also the engine's internal error of a run.
 */
export async function refuseLostLease<T>(name: string, run: () => Promise<T>): Promise<T> {
    try {
        return await run();
    } catch (error) {
        if (error instanceof LeaseLostError) {
            throw new ConflictError({ message: `The change of the connection "${name}" took too long and was not made: try again.` });
        }

        throw error;
    }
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
