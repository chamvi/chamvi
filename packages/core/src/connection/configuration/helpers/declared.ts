/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { Connection, ConnectionFieldSource } from '@chamvi/core-kit';
import type { ConnectionConfigView, ConnectionField, DeclaredConnection } from '../../types.ts';
import type { ConnectionConfigServiceContext } from '../types.ts';
import type { ConnectionTarget } from './types.ts';

/**
 * Whether a deletable declaration's row is gone, or was created again under
 * its name. A provider's list is the state of the last start: a stored
 * account deleted since has no row and is not declared, and neither is a row
 * created under its name after that start (another generation), which must
 * not inherit the env and code values the start resolved for the account it
 * loaded (#197). Connections with no row by nature (env, module) are not
 * deletable, so a missing row says nothing.
 */
export function isDeclaredConnectionDeleted(
    declared: DeclaredConnection,
    row: Pick<Connection, 'id'> | undefined,
    hasStore: boolean,
): boolean {
    if (!hasStore || !declared.deletable) {
        return false;
    }

    const { loadedGeneration } = declared;

    return !row || (loadedGeneration !== undefined && row.id !== loadedGeneration);
}

/** Whether the process applies a stored change of `target` by itself: the connection, or a provider of its type, has a reload hook. */
function isConnectionReloadable(ctx: ConnectionConfigServiceContext, target: ConnectionTarget): boolean {
    return target.declared?.reload !== undefined ||
        ctx.types().some((provider) => provider.definition.type === target.definition.type && provider.reload !== undefined);
}

/**
 * Whether a hook still applies the stored state of `target` (`stored`; undefined without a row): it has one, and the
 * hooks' caller did not give this state up. Else only a restart applies it.
 */
export function isConnectionReloadAwaited(
    ctx: ConnectionConfigServiceContext,
    target: ConnectionTarget,
    stored: ConnectionConfigView | undefined,
): boolean {
    return isConnectionReloadable(ctx, target) && !ctx.isReloadAbandoned?.({
        name: target.name,
        type: target.definition.type,
        ...(stored && { revision: stored.revision, generation: stored.generation }),
    });
}

/** The env or code source of a field: never written through the store. */
export function connectionFieldLock(declared: DeclaredConnection | undefined, field: ConnectionField): ConnectionFieldSource | undefined {
    const source = declared?.resolved.sources[field.key];

    return source?.kind === 'env' || source?.kind === 'code' ? source : undefined;
}

export function isConnectionFieldStored(field: ConnectionField, stored: ConnectionConfigView | undefined): boolean {
    if (!stored) {
        return false;
    }

    return field.kind === 'secret' ? stored.secretsSet.includes(field.key) : Object.hasOwn(stored.settings, field.key);
}

export function connectionFieldSource(
    declared: DeclaredConnection | undefined,
    field: ConnectionField,
    stored: ConnectionConfigView | undefined,
): ConnectionFieldSource {
    return connectionFieldLock(declared, field) ?? (isConnectionFieldStored(field, stored) ? { kind: 'store' } : { kind: 'unset' });
}
