/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { IContainer } from 'eldin';
import type { IModule } from 'orkos';
import { AppToken, ModuleName } from '../../module/constants.ts';
import { resolveConnectionConfigService } from '../../module/helpers/index.ts';
import { CONNECTIONS_WATCHER, CONNECTIONS_WATCHER_COMPONENT_NAME } from './constants.ts';
import { createConnectionsWatcher } from './watcher.ts';

/**
 * Contributes the watcher of the stored connections as the component
 * `connections-watcher` (start mode outside a check, with a connection
 * service only): every `CONNECTIONS_POLL_MS` it calls the reload hook of the
 * connections whose stored state is not the loaded one. The components
 * module starts it after the engine and stops it before the drain.
 */
export class ConnectionsModule implements IModule {
    readonly name: string = ModuleName.CONNECTIONS;

    readonly dependencies = [ModuleName.CONFIG, ModuleName.STORE];

    async setup(container: IContainer): Promise<void> {
        const context = container.resolve(AppToken.CONTEXT);

        if (context.mode !== 'start' || context.check || !container.has(AppToken.CONNECTION_SERVICE)) {
            return;
        }

        // the factories run in an onReady (the components', the http module's), after every module contributed its types
        container.register(CONNECTIONS_WATCHER, {
            useFactory: () => createConnectionsWatcher({
                providers: () => container.resolveAll(AppToken.CONNECTION_TYPES),
                connectionService: container.resolve(AppToken.CONNECTION_SERVICE),
                connectionConfigService: resolveConnectionConfigService(container),
                clock: container.resolve(AppToken.CLOCK),
                logger: container.resolve(AppToken.LOGGER),
                pollMs: container.resolve(AppToken.CONFIG).connections.pollMs,
            }),
        });
        container.registerMany(AppToken.COMPONENTS, {
            useFactory: () => ({
                name: CONNECTIONS_WATCHER_COMPONENT_NAME,
                component: container.resolve(CONNECTIONS_WATCHER).component,
            }),
        });
    }
}

export function connectionsModule(): IModule {
    return new ConnectionsModule();
}
