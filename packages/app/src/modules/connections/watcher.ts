/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { storedConnectionAccount } from '@chamvi/core';
import type { ConnectionReload, DeclaredConnection, IConnectionTypeProvider } from '@chamvi/core';
import type { Connection } from '@chamvi/core-kit';
import { defineIntervalComponent } from 'hubwire';
import { CONNECTIONS_WATCHER_COMPONENT_NAME } from './constants.ts';
import type { ConnectionsWatcherOptions, IConnectionsWatcher } from './types.ts';

/** One reload hook with the stored rows and the declared connections it answers for. */
type ReloadTarget = {
    /** Stable across passes: what the hook settled on is kept under it. */
    key: IConnectionTypeProvider | string;
    /** How the log names it. */
    context: Record<string, string>;
    names: string[];
    /** Read again after a reload, which replaces them. */
    declared: () => DeclaredConnection[];
    reload: ConnectionReload;
};

/** The stored marker a hook last resolved for, and whether not loading it was logged. */
type SettledMarker = { marker: string; warned: boolean };

/** Which row, at which revision, each connection has: equal markers mean nothing to reload. */
function markerOf(entries: readonly (readonly [name: string, generation: string | undefined, revision: number | undefined])[]): string {
    return JSON.stringify(entries.toSorted(([a], [b]) => {
        if (a === b) {
            return 0;
        }

        return a < b ? -1 : 1;
    }));
}

function loadedMarkerOf(declared: readonly DeclaredConnection[]): string {
    return markerOf(declared
        .filter((connection) => connection.loadedRevision !== undefined || connection.loadedGeneration !== undefined)
        .map((connection) => [connection.name, connection.loadedGeneration, connection.loadedRevision]));
}

/** Whether a stored change of a provider's connections reaches a hook at all. */
function offersReload(provider: IConnectionTypeProvider): boolean {
    return provider.reload !== undefined ||
        provider.connections().some((connection) => connection.editable && connection.reload !== undefined);
}

/** The provider's own hook for its whole account set, else the hook of each connection it declares; a pinned connection has none. */
function reloadTargetsOf(provider: IConnectionTypeProvider, rows: readonly Connection[]): ReloadTarget[] {
    const { type } = provider.definition;
    const ownRows = rows.filter((row) => row.type === type);
    const { reload } = provider;

    if (reload) {
        const pinned = new Set(provider.connections().filter((connection) => !connection.editable).map((connection) => connection.name));

        return [{
            key: provider,
            context: { type },
            // a row that names no account is no connection of the type: no load would ever list it
            names: ownRows.map((row) => row.name).filter((name) => !pinned.has(name) && storedConnectionAccount(type, name) !== undefined),
            declared: () => provider.connections().filter((connection) => connection.editable),
            reload: (signal) => reload.call(provider, signal),
        }];
    }

    return provider.connections().flatMap((connection) => {
        const { name } = connection;

        if (!connection.editable || !connection.reload) {
            return [];
        }

        return {
            key: name,
            context: { connection: name },
            names: ownRows.map((row) => row.name).filter((candidate) => candidate === name),
            declared: () => provider.connections().filter((candidate) => candidate.name === name),
            reload: connection.reload,
        };
    });
}

/**
 * The polling watcher of the stored connections, one per replica: a pass
 * compares the stored revisions and generations with the loaded ones and
 * calls the reload hook of every connection (or account set) that differs.
 * The hooks of a pass run at once and the pass awaits them, so calls for one
 * connection never overlap and the next pass finds a change that arrived
 * during a reload. A hook that rejects is logged and called again on the
 * next pass; one that resolves without loading the stored state is not
 * called again until that state moves. The component stops by aborting the
 * signal the hooks get.
 */
export function createConnectionsWatcher(options: ConnectionsWatcherOptions): IConnectionsWatcher {
    const {
        clock,
        connectionConfigs,
        connectionService,
        logger,
        pollMs,
        providers,
    } = options;
    const settled = new Map<ReloadTarget['key'], SettledMarker>();

    const storedMarkerOf = async (names: readonly string[]): Promise<string> => {
        const views = await Promise.all(names.map(async (name) => ({ name, view: await connectionConfigs.describe(name) })));

        // a row deleted since the listing has no view
        return markerOf(views.flatMap(({ name, view }) => (view ? [[name, view.generation, view.revision] as const] : [])));
    };

    const reloadChanged = async (target: ReloadTarget, signal: AbortSignal): Promise<void> => {
        const stored = await storedMarkerOf(target.names);

        if (stored === loadedMarkerOf(target.declared())) {
            settled.delete(target.key);

            return;
        }

        const last = settled.get(target.key);

        if (last?.marker === stored) {
            if (!last.warned) {
                last.warned = true;
                logger.warn('a connection reload did not load the stored change; it is not tried again until the connection is saved', target.context);
            }

            return;
        }

        signal.throwIfAborted();
        await target.reload(signal);
        settled.set(target.key, { marker: stored, warned: false });
    };

    const poll = async (signal: AbortSignal): Promise<void> => {
        const reloadable = providers().filter((provider) => offersReload(provider));

        if (reloadable.length === 0) {
            return;
        }

        let rows: Connection[];

        try {
            rows = await connectionService.find();
        } catch (error) {
            logger.error('connections poll failed', error);

            throw error;
        }

        const targets = reloadable.flatMap((provider) => reloadTargetsOf(provider, rows));
        const results = await Promise.allSettled(targets.map((target) => reloadChanged(target, signal)));

        if (signal.aborted) {
            // the component stopped: what the hooks rejected with is the abort
            return;
        }

        const failures = results.flatMap((result, index) => {
            if (result.status === 'fulfilled') {
                return [];
            }

            return { error: result.reason as unknown, target: targets[index]! };
        });

        for (const { error, target } of failures) {
            logger.error('connection reload failed', error, target.context);
        }

        if (failures.length > 0) {
            // each logged above: the component's status records the failed pass, nothing logs it again
            throw new AggregateError(failures.map(({ error }) => error), 'The connections poll failed for some connections.');
        }
    };

    return {
        poll,
        component: defineIntervalComponent({
            name: CONNECTIONS_WATCHER_COMPONENT_NAME,
            clock,
            intervalMs: pollMs,
            runOnStart: false,
            unref: true,
            handler: ({ signal }) => poll(signal),
        }),
    };
}
