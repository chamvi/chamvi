/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { HolderPermissionEvaluator } from '@chamvi/access';
import type { PermissionHolder } from '@chamvi/access';
import type { IClock } from '../clock/types.ts';
import type { ActorContext } from './types.ts';

/**
 * An actor that decides for `holder` (a principal, a stored invoker) at the
 * clock's time, read at each check. It carries no identity.
 */
export function createHolderActor(holder: PermissionHolder, clock: IClock): ActorContext<unknown> {
    return { permissionEvaluator: new HolderPermissionEvaluator(holder, { now: () => new Date(clock.now()) }) };
}
