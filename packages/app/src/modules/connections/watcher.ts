/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { TimeoutError, storedConnectionAccount } from '@chamvi/core';
import type {
    ConnectionReload,
    DeclaredConnection,
    IConnectionTypeProvider,
    StoredConnectionState,
} from '@chamvi/core';
import type { Connection } from '@chamvi/core-kit';
import { defineIntervalComponent } from 'hubwire';
import type { IScheduledComponent } from 'hubwire';
import { connectionErrorFields } from '../../module/helpers/index.ts';
import {
    CONNECTIONS_WATCHER_COMPONENT_NAME,
    CONNECTION_RELOAD_FAILURES_MAX,
    CONNECTION_RELOAD_TIMEOUT_MS,
} from './constants.ts';
import type { ConnectionsWatcherOptions, IConnectionsWatcher } from './types.ts';

/** One reload hook with the stored rows and the declared connections it answers for. */
type ReloadTarget = {
    /** Stable across passes: what the hook settled on is kept under it. */
    key: IConnectionTypeProvider | string;
    /** How the log names it: the type, or the connection. */
    context: Record<string, string>;
    /** Whether the hook answers for this connection. */
    covers: (connection: Pick<StoredConnectionState, 'name' | 'type'>) => boolean;
    names: string[];
    /** Read again after a reload, which replaces them. */
    declared: () => DeclaredConnection[];
    reload: ConnectionReload;
};

type StoredEntry = Pick<StoredConnectionState, 'name' | 'revision' | 'generation'>;

/** A run of failures: only its first is logged, its end once. */
type FailureRun = { failures: number; lastError?: unknown };

/** A hook in flight. */
type RunningReload = {
    controller: AbortController; 
    done: Promise<void>; 
    timedOut: boolean 
};

/** What the watcher keeps of a hook between the passes. */
type ReloadState = FailureRun & {
    covers: ReloadTarget['covers'];
    running?: RunningReload;
    /** The failed calls of the hook in a row, timeouts included; a failed read of the rows is none. */
    rejections: number;
    /** The stored rows the hook last resolved for; `abandoned` once a pass found them still not loaded. */
    settled?: {
        marker: string; 
        entries: StoredEntry[]; 
        abandoned: boolean 
    };
};

/** Which row, at which revision, each connection has: equal markers mean nothing to reload. */
function markerOf(entries: readonly StoredEntry[]): string {
    return JSON.stringify(entries.map((entry) => JSON.stringify([entry.name, entry.generation, entry.revision])).toSorted());
}

function loadedMarkerOf(declared: readonly DeclaredConnection[]): string {
    return markerOf(declared
        .filter((connection) => connection.loadedRevision !== undefined || connection.loadedGeneration !== undefined)
        .map((connection) => ({
            name: connection.name,
            generation: connection.loadedGeneration,
            revision: connection.loadedRevision,
        })));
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
            covers: (candidate) => candidate.type === type,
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
            covers: (candidate) => candidate.type === type && candidate.name === name,
            names: ownRows.map((row) => row.name).filter((candidate) => candidate === name),
            declared: () => provider.connections().filter((candidate) => candidate.name === name),
            reload: connection.reload,
        };
    });
}

/**
 * The polling watcher of the stored connections, one per replica: a pass
 * compares the stored revisions and generations with the loaded ones and
 * starts the reload hook of every connection (or account set) that differs.
 * No pass waits for a hook, so one that hangs holds up no other connection;
 * a connection whose hook is in flight is skipped, so its calls never
 * overlap, and a later pass finds a change that arrived meanwhile. A hook
 * that takes longer than CONNECTION_RELOAD_TIMEOUT_MS is aborted, and a store
 * read of the pass itself is given up after the same time, so one that never
 * answers does not stop the polling. A failed
 * reload is tried again on the next pass, after a timeout once the hook
 * settled (rejected: calling it beside one that ignores its signal); one
 * that resolves without loading the stored state is not, until that state
 * moves.
 */
class ConnectionsWatcher implements IConnectionsWatcher {
    readonly component: IScheduledComponent;

    protected options: ConnectionsWatcherOptions;

    protected states = new Map<ReloadTarget['key'], ReloadState>();

    /** The reads of the stored rows. */
    protected reads: FailureRun = { failures: 0 };

    constructor(options: ConnectionsWatcherOptions) {
        this.options = options;

        const interval = defineIntervalComponent({
            name: CONNECTIONS_WATCHER_COMPONENT_NAME,
            clock: options.clock,
            intervalMs: options.pollMs,
            runOnStart: false,
            unref: true,
            handler: ({ signal }) => this.poll(signal),
        });

        this.component = {
            start: () => interval.start(),
            stop: async () => {
                // the pass first: aborted, it starts no further hook
                await interval.stop();

                for (const { running } of this.states.values()) {
                    running?.controller.abort();
                }
            },
            settled: async () => {
                await interval.settled();
                await Promise.all(this.states.values().map((state) => state.running?.done));
            },
            status: () => interval.status(),
        };
    }

    async poll(signal: AbortSignal): Promise<void> {
        const reloadable = this.options.providers().filter((provider) => offersReload(provider));

        if (reloadable.length === 0) {
            return;
        }

        let rows: Connection[];

        try {
            rows = await this.readBounded(() => this.options.connectionService.find(), signal);
        } catch (error) {
            if (signal.aborted) {
                // stopped: no failure
                return;
            }

            this.recordFailure(this.reads, 'connections poll failed', error);

            throw error;
        }

        this.recordRecovery(this.reads, 'connections poll recovered');

        const targets = reloadable.flatMap((provider) => reloadTargetsOf(provider, rows));

        await Promise.all(targets.map((target) => this.reloadChanged(target, signal)));

        const errors = targets
            .map((target) => this.stateOf(target))
            .filter((state) => state.failures > 0)
            .map((state) => state.lastError);

        if (errors.length > 0 && !signal.aborted) {
            // logged when each run of failures began: the component's status records the failed pass, nothing logs it again
            throw new AggregateError(errors, 'The connections poll failed for some connections.');
        }
    }

    isReloadAbandoned(connection: StoredConnectionState): boolean {
        return this.states.values().some(({
            covers,
            rejections,
            running,
            settled,
        }) => {
            if (!covers(connection)) {
                return false;
            }

            if (running?.timedOut || rejections >= CONNECTION_RELOAD_FAILURES_MAX) {
                return true;
            }

            const entry = settled?.entries.find((candidate) => candidate.name === connection.name);

            // a save since then is another revision: the next pass tries again
            return settled?.abandoned === true &&
                entry?.revision === connection.revision &&
                entry?.generation === connection.generation;
        });
    }

    /** Starts the hook of `target` when the stored rows are not the loaded ones; never rejects. */
    protected async reloadChanged(target: ReloadTarget, signal: AbortSignal): Promise<void> {
        const state = this.stateOf(target);

        if (state.running) {
            return;
        }

        let entries: StoredEntry[];

        try {
            entries = await this.readEntries(target.names, signal);
        } catch (error) {
            if (!signal.aborted) {
                this.recordFailure(state, 'connection reload failed', error, target.context);
            }

            return;
        }

        // another pass may have started it meanwhile
        if (signal.aborted || state.running) {
            return;
        }

        const marker = markerOf(entries);

        if (marker === loadedMarkerOf(target.declared())) {
            state.settled = undefined;
            state.rejections = 0;
            this.recordRecovery(state, 'connection reload recovered', target.context);

            return;
        }

        if (state.settled?.marker !== marker) {
            this.startReload(target, state, entries, signal);

            return;
        }

        this.recordRecovery(state, 'connection reload recovered', target.context);

        if (state.settled.abandoned) {
            return;
        }

        state.settled.abandoned = true;
        this.options.logger.warn('a connection reload did not load the stored change; it is not tried again until the connection is saved', target.context);
    }

    protected startReload(target: ReloadTarget, state: ReloadState, entries: StoredEntry[], signal: AbortSignal): void {
        const controller = new AbortController();
        const hookSignal = AbortSignal.any([signal, controller.signal]);
        const running: RunningReload = {
            controller,
            done: Promise.resolve(),
            timedOut: false,
        };
        const timer = this.options.clock.setTimeout(() => {
            if (hookSignal.aborted) {
                // stopped: the drain waits for the hook within its own budget
                return;
            }

            const error = new TimeoutError(CONNECTION_RELOAD_TIMEOUT_MS, `The reload did not settle within ${CONNECTION_RELOAD_TIMEOUT_MS}ms.`);

            running.timedOut = true;
            state.rejections++;
            this.recordFailure(state, 'connection reload failed', error, target.context);
            controller.abort(error);
        }, CONNECTION_RELOAD_TIMEOUT_MS);

        timer.unref?.();

        const run = async (): Promise<void> => {
            try {
                await target.reload(hookSignal);

                // a hook that resolves on its abort may have loaded nothing: the next pass compares again
                if (!hookSignal.aborted) {
                    state.settled = {
                        marker: markerOf(entries),
                        entries,
                        abandoned: false,
                    };
                    state.rejections = 0;
                    this.recordRecovery(state, 'connection reload recovered', target.context);
                }
            } catch (error) {
                if (!hookSignal.aborted) {
                    state.rejections++;
                    this.recordFailure(state, 'connection reload failed', error, target.context);
                }
            } finally {
                timer.clear();
                state.running = undefined;
            }
        };

        // recorded first: a hook that throws at once clears it before run() returns
        state.running = running;
        running.done = run();
    }

    protected stateOf(target: ReloadTarget): ReloadState {
        const known = this.states.get(target.key);

        if (known) {
            return known;
        }

        const state: ReloadState = {
            covers: target.covers,
            failures: 0,
            rejections: 0,
        };

        this.states.set(target.key, state);

        return state;
    }

    /**
     * `read()`, or a TimeoutError after CONNECTION_RELOAD_TIMEOUT_MS, or the
     * reason of `signal` once it aborts, so a stop does not wait for the
     * store: a late answer is ignored.
     */
    protected async readBounded<T>(read: () => Promise<T>, signal: AbortSignal): Promise<T> {
        signal.throwIfAborted();

        const expired = Promise.withResolvers<never>();
        const onAbort = () => expired.reject(signal.reason);
        const timer = this.options.clock.setTimeout(() => {
            expired.reject(new TimeoutError(CONNECTION_RELOAD_TIMEOUT_MS, `The stored connections did not answer within ${CONNECTION_RELOAD_TIMEOUT_MS}ms.`));
        }, CONNECTION_RELOAD_TIMEOUT_MS);

        timer.unref?.();
        signal.addEventListener('abort', onAbort, { once: true });

        try {
            return await Promise.race([read(), expired.promise]);
        } finally {
            timer.clear();
            signal.removeEventListener('abort', onAbort);
        }
    }

    /** The rows of `names` as they are now; one deleted since the listing is left out. */
    protected async readEntries(names: readonly string[], signal: AbortSignal): Promise<StoredEntry[]> {
        const views = await Promise.all(names.map(async (name) => {
            const view = await this.readBounded(() => this.options.connectionConfigService.describeStored(name), signal);

            return { name, view };
        }));

        return views.flatMap(({ name, view }) => (view ? {
            name,
            revision: view.revision,
            generation: view.generation,
        } : []));
    }

    protected recordFailure(run: FailureRun, message: string, error: unknown, context?: Record<string, string>): void {
        run.failures++;
        run.lastError = error;

        if (run.failures === 1) {
            this.options.logger.error(message, undefined, { ...context, ...connectionErrorFields(error) });
        }
    }

    protected recordRecovery(run: FailureRun, message: string, context?: Record<string, string>): void {
        if (run.failures === 0) {
            return;
        }

        this.options.logger.info(message, { ...context, failures: run.failures });
        run.failures = 0;
        run.lastError = undefined;
    }
}

export function createConnectionsWatcher(options: ConnectionsWatcherOptions): IConnectionsWatcher {
    return new ConnectionsWatcher(options);
}
