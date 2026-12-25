/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ConnectionConfigUpdate, ConnectionConfigView, ConnectionField } from '../../types.ts';
import { connectionFieldLock, isConnectionFieldStored } from './declared.ts';
import type { ConnectionTarget } from './types.ts';

/**
 * What a save of a row whose data key does not open lacks to replace it as a
 * whole: the stored secrets the update neither sets nor clears, then the
 * required secret fields it does not set. A field env or code sets is never
 * among them: the form cannot set it, and its stored value is not used.
 */
export function missingRepairFields(
    target: ConnectionTarget,
    stored: ConnectionConfigView,
    update: ConnectionConfigUpdate,
): ConnectionField[] {
    const unset = target.definition.fields.filter((field) => field.kind === 'secret' &&
        !connectionFieldLock(target.declared, field) &&
        update.secrets?.set?.[field.key] === undefined);
    const lost = unset.filter((field) => isConnectionFieldStored(field, stored) && !update.secrets?.clear?.includes(field.key));

    return [...lost, ...unset.filter((field) => field.required && !lost.includes(field))];
}
