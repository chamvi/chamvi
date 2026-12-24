/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { createDestinationGuard } from '@chamvi/core';
import type { IDestinationGuard } from '@chamvi/core';
import type { IContainer } from 'eldin';
import { AppToken } from '../constants.ts';

/**
 * The guard for store-sourced destinations, for a module's `setup` (list
 * `ModuleName.CONFIG` in `dependencies`): `AppToken.DESTINATION_GUARD` when
 * registered, else the default one; undefined when CONNECTIONS_ALLOW_PRIVATE
 * is on. A destination from env or code is the operator's choice and is never
 * checked: apply the guard to the `stored` fields only.
 */
export function connectionDestinationGuard(container: IContainer): IDestinationGuard | undefined {
    if (container.resolve(AppToken.CONFIG).connections.allowPrivate) {
        return undefined;
    }

    return container.has(AppToken.DESTINATION_GUARD) ?
        container.resolve(AppToken.DESTINATION_GUARD) :
        createDestinationGuard();
}
