/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { IContainer } from 'eldin';
import type { IModule } from 'orkos';

export {
    APP_ERROR_CODE,
    AUTHENTICATOR_ORDER,
    AppToken,
    ModuleName,
} from './constants.ts';
export {
    connectionDestinationGuard,
    connectionErrorClass,
    connectionErrorFields,
    credentialField,
    loadConnectionAccounts,
    readStoredConnections,
    readUiAuth,
    resolveStoredConnection,
    runHooks,
    throwIfStopped,
} from './helpers/index.ts';
export type * from './types.ts';

/** The container and module contracts a module factory is written against (eldin, orkos). */
export type { IContainer, IModule };

/**
 * The class a feature module creates its container keys with: the container
 * compares keys by `instanceof`, so a token of another eldin copy is never found.
 */
// eslint-disable-next-line @tada5hi/no-reexport-shims -- One eldin class for app's container and every feature module's tokens.
export { TypedToken } from 'eldin';
