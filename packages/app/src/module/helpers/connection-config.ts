/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ConnectionConfigService, createConnectionConfigStore } from '@chamvi/core';
import type { IConnectionConfigService } from '@chamvi/core';
import type { IContainer } from 'eldin';
import { CONNECTIONS_WATCHER } from '../../modules/connections/constants.ts';
import { AppToken, CONNECTION_CONFIG_SERVICE } from '../constants.ts';

/** The service over what the container holds: without a connection service it has no config store, so nothing can be saved. */
function createAppConnectionConfigService(container: IContainer): IConnectionConfigService {
    const clock = container.resolve(AppToken.CLOCK);
    const connectionService = container.has(AppToken.CONNECTION_SERVICE) ? container.resolve(AppToken.CONNECTION_SERVICE) : undefined;

    return new ConnectionConfigService({
        // per call: a module's setup reads its rows before every module contributed its types
        types: () => container.resolveAll(AppToken.CONNECTION_TYPES),
        ...(connectionService && {
            connectionService,
            // the store stays in here: whoever holds it could save past the service's rules
            configs: createConnectionConfigStore({
                connectionService,
                lockService: container.resolve(AppToken.LOCK_SERVICE),
                // resolved only when a secret is touched, so plain settings are read without ENCRYPTION_KEYS
                keyring: () => container.resolve(AppToken.KEYRING),
                clock,
            }),
        }),
        clock,
        // registered in start mode outside a check only: a view of a stored change the watcher gave up asks for a restart
        isReloadAbandoned: (connection) => container.has(CONNECTIONS_WATCHER) &&
            container.resolve(CONNECTIONS_WATCHER).isReloadAbandoned(connection),
    });
}

/**
 * The app's one connection configuration service, built on first use (a
 * module's `setup` reads stored connections before the engine exists, so
 * call it only once the store module ran); the engine module hands it to the
 * engine, where everything outside this package takes it from
 * (`engine.connectionConfigService`).
 */
export function resolveConnectionConfigService(container: IContainer): IConnectionConfigService {
    if (!container.has(CONNECTION_CONFIG_SERVICE)) {
        container.register(CONNECTION_CONFIG_SERVICE, { useValue: createAppConnectionConfigService(container) });
    }

    return container.resolve(CONNECTION_CONFIG_SERVICE);
}
