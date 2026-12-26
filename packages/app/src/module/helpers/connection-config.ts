/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ConnectionConfigService, createConnectionConfigStore } from '@chamvi/core';
import type { IConnectionConfigService, IConnectionConfigStore } from '@chamvi/core';
import type { IContainer } from 'eldin';
import { CONNECTIONS_WATCHER } from '../../modules/connections/constants.ts';
import { AppToken, CONNECTION_CONFIG_READER, CONNECTION_CONFIG_SERVICE } from '../constants.ts';

/**
 * The service and the reader over one config store, which stays in here:
 * whoever holds it could save past the service's rules. Without a connection
 * service there is none, so nothing can be saved or read.
 */
function registerConnectionConfig(container: IContainer): void {
    const clock = container.resolve(AppToken.CLOCK);
    const connectionService = container.has(AppToken.CONNECTION_SERVICE) ? container.resolve(AppToken.CONNECTION_SERVICE) : undefined;
    const configs = connectionService && createConnectionConfigStore({
        connectionService,
        lockService: container.resolve(AppToken.LOCK_SERVICE),
        // resolved only when a secret is touched, so plain settings are read without ENCRYPTION_KEYS
        keyring: () => container.resolve(AppToken.KEYRING),
        clock,
    });

    container.register(CONNECTION_CONFIG_SERVICE, {
        useValue: new ConnectionConfigService({
            // per call: a module's setup reads its rows before every module contributed its types
            types: () => container.resolveAll(AppToken.CONNECTION_TYPES),
            ...(connectionService && { connectionService, configs }),
            clock,
            // registered in start mode outside a check only: a view of a stored change the watcher gave up asks for a restart
            isReloadAbandoned: (connection) => container.has(CONNECTIONS_WATCHER) &&
                container.resolve(CONNECTIONS_WATCHER).isReloadAbandoned(connection),
        }),
    });
    container.register(CONNECTION_CONFIG_READER, {
        useValue: {
            describe: async (name) => configs?.describe(name),
            read: async (name) => configs?.read(name),
        },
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
        registerConnectionConfig(container);
    }

    return container.resolve(CONNECTION_CONFIG_SERVICE);
}

/** The reads of the account loader and the watcher, over the same config store; same timing. */
export function resolveConnectionConfigReader(container: IContainer): Pick<IConnectionConfigStore, 'describe' | 'read'> {
    if (!container.has(CONNECTION_CONFIG_READER)) {
        registerConnectionConfig(container);
    }

    return container.resolve(CONNECTION_CONFIG_READER);
}
