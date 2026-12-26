/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type {
    IClock,
    IConnectionConfigService,
    IConnectionService,
    IConnectionTypeProvider,
    ILogger,
    StoredConnectionState,
} from '@chamvi/core';
import type { IScheduledComponent } from 'hubwire';

export type ConnectionsWatcherOptions = {
    /** Read on every pass: a reload replaces what a provider declares. */
    providers: () => readonly IConnectionTypeProvider[];
    connectionService: Pick<IConnectionService, 'find'>;
    connectionConfigService: Pick<IConnectionConfigService, 'describeStored'>;
    clock: IClock;
    logger: ILogger;
    pollMs: number;
};

export interface IConnectionsWatcher {
    /**
     * One pass; the component runs it every `pollMs`. It starts the hooks that
     * are due and waits for none, `component.settled()` does. Passes may
     * overlap, the calls of one hook never do. A store read that takes longer
     * than CONNECTION_RELOAD_TIMEOUT_MS is a failed one. Rejects when the rows
     * cannot be read, or while the last reload of some connection failed (logged).
     * `signal` aborts the hooks it started.
     */
    poll(signal: AbortSignal): Promise<void>;
    /**
     * Whether the settings view should not wait for a reload of this stored
     * state: its hook resolved without loading it, ran into the timeout and
     * has not settled yet, or failed CONNECTION_RELOAD_FAILURES_MAX times in a
     * row (still tried on every pass; its first success clears this).
     */
    isReloadAbandoned(connection: StoredConnectionState): boolean;
    /** Its `stop()` aborts every hook in flight, its `settled()` waits for them. */
    readonly component: IScheduledComponent;
}
