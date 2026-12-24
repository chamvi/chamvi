/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ConnectionSettingsView } from '@chamvi/core-kit';
import type { ActorContext } from '../../actor/types.ts';
import type { IClock } from '../../clock/types.ts';
import type {
    ConnectionTypeDefinition,
    DeclaredConnection,
    IConnectionConfigStore,
    IConnectionService,
    IConnectionTypeProvider,
} from '../types.ts';

export type ConnectionConfigServiceContext = {
    /** Read per call: the providers' lists are the last start's. */
    types: () => readonly IConnectionTypeProvider[];
    /** Absent without a connection service: reads work, every write is a ConflictError. */
    configs?: IConnectionConfigStore;
    /** The stored connection rows. */
    connectionService?: Pick<IConnectionService, 'findOne' | 'find'>;
    clock: IClock;
};

/** What a configuration operation addresses: a declared connection, or a stored account no process loaded yet. */
export type ConnectionTarget = {
    name: string;
    definition: ConnectionTypeDefinition;
    declared?: DeclaredConnection;
};

/** The form a save or create turns into a store update. */
export type ConnectionFormInput = {
    settings?: Record<string, unknown>;
    /** The secrets to set. */
    set?: Record<string, unknown>;
    /** The names of the secrets to clear. */
    clear?: readonly string[];
};

/**
 * The configuration of the app's connections: what is declared by its
 * modules joined with what is stored. Reading needs `chamvi_connection_read`
 * and saving `chamvi_connection_write` for the connection's
 * `{ name, type }`, checked on the looked-up target before its
 * NotFoundError, and before a lookup error, so a refusal says nothing about
 * the name. A secret never leaves: a view carries its name and whether it is
 * set, and every issue or message is free of submitted values.
 */
export interface IConnectionConfigService {
    /**
     * Unfiltered, no access check: the declared connections (minus deleted
     * ones), then the stored accounts of a creatable type.
     */
    getTargets(): Promise<ConnectionTarget[]>;
    /** No access check; reads the store on every call. Secrets by name only, an env or code value never. */
    describe(target: ConnectionTarget): Promise<ConnectionSettingsView>;
    getOne(name: string, actor: ActorContext): Promise<ConnectionSettingsView>;
    /**
     * `data` is untrusted, a ConnectionSaveBody validated after the access
     * check. A ConnectionChangedError when its revision or generation is not
     * the stored one.
     */
    save(name: string, data: unknown, actor: ActorContext): Promise<ConnectionSettingsView>;
}
