/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { TypedToken } from 'eldin';
import type { IConnectionsWatcher } from './types.ts';

/** The polls of the stored connections among the app's components. */
export const CONNECTIONS_WATCHER_COMPONENT_NAME = 'connections-watcher';

/** How long one reload hook may take on the app clock before its signal aborts, and one store read of a pass before it counts as failed. */
export const CONNECTION_RELOAD_TIMEOUT_MS = 60_000;

/** After this many failures of a hook in a row the settings view asks for a restart; the watcher keeps trying. */
export const CONNECTION_RELOAD_FAILURES_MAX = 5;

/** The watcher the connections module contributes; the connection configuration service asks it what it gave up (internal, not exported). */
export const CONNECTIONS_WATCHER = new TypedToken<IConnectionsWatcher>('chamvi.connections-watcher');
