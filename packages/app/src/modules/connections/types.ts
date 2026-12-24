/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type {
    IClock,
    IConnectionConfigStore,
    IConnectionService,
    IConnectionTypeProvider,
    ILogger,
} from '@chamvi/core';
import type { IScheduledComponent } from 'hubwire';

export type ConnectionsWatcherOptions = {
    /** Read on every pass: a reload replaces what a provider declares. */
    providers: () => readonly IConnectionTypeProvider[];
    connectionService: Pick<IConnectionService, 'find'>;
    connectionConfigs: Pick<IConnectionConfigStore, 'describe'>;
    clock: IClock;
    logger: ILogger;
    pollMs: number;
};

export interface IConnectionsWatcher {
    /**
     * One pass, never two at once; the component runs it every `pollMs`.
     * Rejects once every hook settled when a read or a hook failed (logged).
     */
    poll(signal: AbortSignal): Promise<void>;
    readonly component: IScheduledComponent;
}
