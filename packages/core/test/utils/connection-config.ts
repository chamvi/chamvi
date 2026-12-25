/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { randomBytes } from 'node:crypto';
import { HolderPermissionEvaluator, Permission } from '@chamvi/access';
import type { PermissionBinding } from '@chamvi/access';
import { isNotFoundError } from '@chamvi/errors';
import type { ConnectionSettingsView } from '@chamvi/core-kit';
import { isValidupError } from 'validup';
import { expect } from 'vitest';
import {
    ConnectionConfigService,
    createConnectionConfigStore,
    createKeyring,
    resolveConnection,
} from '@chamvi/core';
import type {
    ActorContext,
    ConnectionConfigServiceContext,
    ConnectionReload,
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
    /** The provider's reload hook. */
    reload?: ConnectionReload;
    isReloadAbandoned?: ConnectionConfigServiceContext['isReloadAbandoned'];
    declared?: (definition: ConnectionTypeDefinition) => DeclaredConnection[];
    /** Wraps the config store the service gets. */
    configs?: (real: IConnectionConfigStore) => IConnectionConfigStore;
    /** A service without a config store, on an engine that still has a connection service, as `createHttpApp()` builds it. */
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
    /** Drops the default keyring's key for a new one: the rows written so far no longer open. */
    rotateKeyring: () => void;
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
        ...(options.reload && { reload: options.reload }),
    };
    let keyring = createKeyring([{ id: 'k1', key: randomBytes(32) }]);
    const real = createConnectionConfigStore({
        connectionService: connections,
        lockService,
        clock,
        keyring: options.keyring ?? (() => keyring),
    });
    const service = new ConnectionConfigService({
        types: () => [provider],
        ...(!options.noConfigs && { configs: options.configs?.(real) ?? real }),
        connectionService: connections,
        clock,
        ...(options.isReloadAbandoned && { isReloadAbandoned: options.isReloadAbandoned }),
    });

    return {
        service,
        connections,
        lockService,
        real,
        clock,
        declared,
        rotateKeyring: () => {
            keyring = createKeyring([{ id: 'k2', key: randomBytes(32) }]);
        },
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

/**
 * A save as the dashboard form sends it: with the revision and generation of
 * the view just read (revision 0 and no generation without one). A body that
 * names its own revision is sent as it is.
 */
export async function saveAsForm(
    service: ConnectionConfigService,
    name: string,
    body: Record<string, unknown>,
    actor: ActorContext = admin,
): Promise<ConnectionSettingsView> {
    if (Object.hasOwn(body, 'revision')) {
        return service.save(name, body, actor, 'test');
    }

    const view = await service.getOne(name, admin).catch((error: unknown) => {
        if (isNotFoundError(error)) {
            return undefined;
        }

        throw error;
    });

    return service.save(name, {
        revision: view?.revision ?? 0,
        ...(view?.generation !== undefined && { generation: view.generation }),
        ...body,
    }, actor, 'test');
}

/** What `promise` rejects with; fails when it resolves. */
export async function rejectionOf(promise: Promise<unknown>): Promise<Error> {
    const [result] = await Promise.allSettled([promise]);

    if (result.status === 'fulfilled') {
        throw new Error('The operation resolved, a rejection was expected.');
    }

    return result.reason as Error;
}

/** Everything a caller may be shown of a rejection: its message and its issues, `received` values included. */
export function shownOf(error: Error): string {
    return JSON.stringify([error.message, (error as { issues?: unknown }).issues]);
}

/**
 * The `[path, message]` of every issue `promise` is refused with; fails when
 * it is no ValidupError, or shows PASSWORD.
 */
export async function issuesOf(promise: Promise<unknown>): Promise<[PropertyKey[], string][]> {
    const error = await rejectionOf(promise);

    if (!isValidupError(error)) {
        throw error;
    }

    expect(shownOf(error)).not.toContain(PASSWORD);

    return error.issues.map((issue) => [issue.path, issue.message]);
}
