/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ConflictError, NotFoundError } from '@chamvi/errors';
import type { ActorContext } from '../../../actor/types.ts';
import { assertConnectionAccess, connectionResource } from '../../../permission/connection.ts';
import type { IConnectionConfigStore } from '../../types.ts';
import type { ConnectionConfigServiceContext } from '../types.ts';
import { findConnectionTarget } from './target.ts';
import type { ConnectionTarget } from './types.ts';

const NO_STORE_MESSAGE = 'This app stores no connections: its settings come from the environment or code.';

/**
 * The target `name` the actor may read, or may write with `write`: 403
 * before the 404 (an unknown name is checked without a type), so an actor
 * without the grant cannot probe names; then 404.
 */
export async function requireConnectionTarget(
    ctx: ConnectionConfigServiceContext,
    actor: ActorContext,
    name: string,
    write = false,
): Promise<ConnectionTarget> {
    let target: ConnectionTarget | undefined;
    let failure: { error: unknown } | undefined;

    try {
        target = await findConnectionTarget(ctx, name);
    } catch (error) {
        // a lookup refusing the name answers only an actor the check lets through
        failure = { error };
    }

    await assertConnectionAccess(actor, connectionResource(name, target?.definition.type), write);

    if (failure) {
        throw failure.error;
    }

    if (!target) {
        throw new NotFoundError({ message: `The connection "${name}" has no configuration.` });
    }

    return target;
}

/** The config store a write needs; a ConflictError without one. */
export function requireConnectionConfigs(ctx: ConnectionConfigServiceContext): IConnectionConfigStore {
    if (!ctx.configs) {
        throw new ConflictError({ message: NO_STORE_MESSAGE });
    }

    return ctx.configs;
}
