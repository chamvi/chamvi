/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ConnectionSettingsView, ConnectionTestView } from '@chamvi/core-kit';
import type { ActorContext } from '../../actor/types.ts';
import type { IClock } from '../../clock/types.ts';
import type {
    ConnectionConfigView,
    ConnectionStoredValues,
    IConnectionConfigStore,
    IConnectionService,
    IConnectionTypeProvider,
} from '../types.ts';

/** The stored state of a connection as a view read it; no revision and generation without a row. */
export type StoredConnectionState = {
    name: string;
    type: string;
    revision?: number;
    generation?: string;
};

export type ConnectionConfigServiceContext = {
    /** Read per call: the providers' lists are the last start's. */
    types: () => readonly IConnectionTypeProvider[];
    /** Absent without a connection service: reads work, every write is a ConflictError. */
    configs?: IConnectionConfigStore;
    /** The stored connection rows. */
    connectionService?: Pick<IConnectionService, 'findOne' | 'find'>;
    clock: IClock;
    /**
     * Whether the caller of the reload hooks gave up on this stored state: a
     * restart applies it, or another save. Absent: a hook always gets there.
     */
    isReloadAbandoned?: (connection: StoredConnectionState) => boolean;
};

/** A connection as `list()` shows it: what a listing needs, no setting, no field source, no secret name. */
export type ConnectionListEntry = {
    name: string;
    /** The account id tools and variables use, for a multi-instance type. */
    account?: string;
    /** The stored state is not the one this process loaded: whatever runs here still uses the previous one. */
    pending?: boolean;
} & Pick<ConnectionSettingsView, 'type' | 'state' | 'missing' | 'reason' | 'editable' | 'deletable'>;

/**
 * The configuration of the app's connections: what is declared by its
 * modules joined with what is stored. Reading needs `chamvi_connection_read`,
 * saving, deleting and testing `chamvi_connection_write` for the connection's
 * `{ name, type }`, checked on the looked-up connection before its
 * NotFoundError, and before a lookup error, so a refusal says nothing about
 * the name; creating needs `chamvi_connection_create` for `{ type }`. A secret never leaves: a view carries its name and whether it is
 * set, and every issue or message is free of submitted values.
 */
export interface IConnectionConfigService {
    /**
     * The connections the actor may read: the declared ones (minus deleted
     * ones), then the stored accounts of a creatable type, their state read
     * from the store on every call. State only, never a value.
     */
    list(actor: ActorContext): Promise<ConnectionListEntry[]>;
    /** Whether `create` accepts accounts of `type`, the actor's permission aside. */
    isCreatable(type: string): boolean;
    /**
     * Adds an account of a type with several instances; the check runs
     * before the type's NotFoundError. `data` is untrusted, a
     * ConnectionCreateBody validated after the check. A row without config, as
     * a crash leaves one, is filled instead of refused.
     */
    create(type: string, data: unknown, actor: ActorContext): Promise<ConnectionSettingsView & { name: string }>;
    getOne(name: string, actor: ActorContext): Promise<ConnectionSettingsView>;
    /**
     * `data` is untrusted, a ConnectionSaveBody validated after the access
     * check. A ConnectionChangedError when its revision or generation is not
     * the stored one. A save that sets a secret must also replace every
     * stored secret that does not open (set it, or clear an optional one),
     * else it is a ConflictError naming those fields; when the row's data key
     * does not open it repairs the row as `reset` does. `owner` is then the
     * prefix of the lease owner handed to `IConnectionConfigStore.reset`.
     */
    save(name: string, data: unknown, actor: ActorContext, owner: string): Promise<ConnectionSettingsView>;
    /**
     * Discards the stored secrets that cannot be read; the settings stay.
     * When the row's data key does not open, that is every secret and the
     * session entries, and it gets a fresh key.
     * `data` is untrusted, a ConnectionResetBody validated after the access
     * check. A ConflictError for a connection set in code, without a row, of
     * a type without secrets (a session has its own reset) or whose secrets
     * can be read (nothing changes), a ConnectionChangedError for another
     * stored state, a ConnectionHeldError while a session or another change
     * holds the connection, a ConflictError when its own lease ran out before
     * it replaced the data key (a reset that keeps the key is guarded by the
     * revision, generation and wrapped key only). `owner` as in `save`.
     */
    reset(name: string, data: unknown, actor: ActorContext, owner: string): Promise<ConnectionSettingsView>;
    /**
     * Removes a stored account; `owner` is the prefix of the lease owner handed to
     * `IConnectionConfigStore.delete`. `restartRequired` when the process
     * loaded it and no reload hook drops it (none, or given up).
     */
    delete(name: string, actor: ActorContext, owner: string): Promise<{ restartRequired: boolean }>;
    /**
     * Runs the connection's test over its saved values, env and code winning,
     * bounded by CONNECTION_TEST_TIMEOUT_MS on the clock. `signal` is handed
     * to the test, which stops on it or not: a test that ignores it runs to
     * the timeout. A failed test resolves with a message free of the secrets.
     */
    test(name: string, signal: AbortSignal, actor: ActorContext): Promise<ConnectionTestView>;
    /**
     * The stored settings and the names of the stored secrets, whatever is
     * declared; undefined without a row or a config store. For the process
     * that loads the connection: it takes no actor and checks no access, so
     * its result never answers a request. Never resolves the keyring.
     */
    describeStored(name: string): Promise<ConnectionConfigView | undefined>;
    /**
     * As `describeStored`, with the decrypted secrets among the values:
     * resolves the keyring when secrets exist, and rejects with a
     * DecryptionFailedError when they do not open.
     */
    readStored(name: string): Promise<ConnectionStoredValues | undefined>;
}
