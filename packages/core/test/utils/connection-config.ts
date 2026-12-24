/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { randomBytes } from 'node:crypto';
import { HolderPermissionEvaluator, Permission } from '@chamvi/access';
import type { PermissionBinding } from '@chamvi/access';
import {
    ConnectionConfigService,
    createConnectionConfigStore,
    createKeyring,
    resolveConnection,
} from '@chamvi/core';
import type {
    ActorContext,
    ConnectionTypeDefinition,
    DeclaredConnection,
    IConnectionConfigStore,
    IConnectionService,
    IConnectionTypeProvider,
    IKeyring,
    ILockService,
} from '@chamvi/core';
import { ControllableClock } from './clock.ts';
import { createTestEngine } from './engine.ts';

export const PASSWORD = 'hunter2-plaintext-secret';

/** The world's clock starts here. */
const START = 1_000_000;

export function mailDefinition(overrides: Partial<ConnectionTypeDefinition> = {}): ConnectionTypeDefinition {
    return {
        type: 'mail',
        label: 'Mail',
        multiple: true,
        fields: [
            {
                key: 'host',
                label: 'Host',
                kind: 'string',
                required: true,
                env: () => 'MAIL_HOST',
            },
            {
                key: 'port',
                label: 'Port',
                kind: 'number',
            },
            {
                key: 'password',
                label: 'Password',
                kind: 'secret',
                required: true,
                env: () => 'MAIL_PASSWORD',
            },
        ],
        uniqueId: (values) => String(values.host),
        ...overrides,
    };
}

/** A type with two required secrets and nothing else. */
export function twoSecretsDefinition(): ConnectionTypeDefinition {
    return mailDefinition({
        fields: [
            {
                key: 'password',
                label: 'Password',
                kind: 'secret',
                required: true,
            },
            {
                key: 'token',
                label: 'Token',
                kind: 'secret',
                required: true,
            },
        ],
        uniqueId: undefined,
    });
}

export function declareMail(
    definition: ConnectionTypeDefinition,
    name: string,
    env: Record<string, string> = {},
    overrides: Partial<DeclaredConnection> = {},
): DeclaredConnection {
    return {
        name,
        editable: true,
        deletable: false,
        resolved: resolveConnection({
            definition,
            name,
            readVariable: (variable) => env[variable],
        }),
        ...overrides,
    };
}

export type ConfigWorldOptions = {
    definition?: ConnectionTypeDefinition;
    creatable?: boolean;
    declared?: (definition: ConnectionTypeDefinition) => DeclaredConnection[];
    /** Wraps the config store the service gets. */
    configs?: (real: IConnectionConfigStore) => IConnectionConfigStore;
    /** A service without a config store and without stored rows. */
    noConfigs?: boolean;
    keyring?: () => IKeyring;
};

export type ConfigWorld = {
    service: ConnectionConfigService;
    connections: IConnectionService;
    lockService: ILockService;
    /** The config store under every wrapper. */
    real: IConnectionConfigStore;
    clock: ControllableClock;
    declared: DeclaredConnection[];
};

/** A configuration service over one connection type, on memory repositories. */
export function configWorld(options: ConfigWorldOptions = {}): ConfigWorld {
    const clock = new ControllableClock(new Date(START));
    const engine = createTestEngine({ clock });
    const connections = engine.connectionService!;
    const { lockService } = engine;
    const definition = options.definition ?? mailDefinition();
    const declared = options.declared?.(definition) ?? [];
    const provider: IConnectionTypeProvider = {
        definition,
        creatable: () => options.creatable ?? true,
        connections: () => declared,
    };
    const key = randomBytes(32);
    const real = createConnectionConfigStore({
        connectionService: connections,
        lockService,
        clock,
        keyring: options.keyring ?? (() => createKeyring([{ id: 'k1', key }])),
    });
    const service = new ConnectionConfigService({
        types: () => [provider],
        ...(!options.noConfigs && { configs: options.configs?.(real) ?? real, connectionService: connections }),
        clock,
    });

    return {
        service,
        connections,
        lockService,
        real,
        clock,
        declared,
    };
}

/** An actor holding a binding per permission name (or the binding given); `actorOf()` holds nothing. */
export function actorOf(...grants: Array<string | PermissionBinding>): ActorContext {
    return {
        permissionEvaluator: new HolderPermissionEvaluator(
            { bindings: grants.map((grant) => (typeof grant === 'string' ? { permission: { name: grant } } : grant)) },
            { now: () => new Date(START) },
        ),
    };
}

/** A binding of `name` restricted by one `attributes` policy over the resource. */
export function restricted(name: string, query: Record<string, unknown>): PermissionBinding {
    return {
        permission: { name },
        policies: [{ type: 'attributes', query } as never],
    };
}

/** Reads, writes and creates every connection. */
export const admin: ActorContext = actorOf(Permission.CONNECTION_READ, Permission.CONNECTION_WRITE, Permission.CONNECTION_CREATE);
