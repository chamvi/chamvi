/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { randomBytes } from 'node:crypto';
import {
    ConnectionConfigService,
    createConnectionConfigStore,
    createKeyring,
    resolveConnection,
} from '@chamvi/core';
import type {
    ConnectionTypeDefinition,
    DeclaredConnection,
    IConnectionConfigStore,
    IConnectionTypeProvider,
    IEngine,
} from '@chamvi/core';
import { ControllableClock, createTestEngine } from '@chamvi/test-kit';
import { isObject } from 'smob';
import { ADMIN_TOKEN, call, createTestApp } from './app.ts';

export const PASSWORD = 'hunter2-plaintext-secret';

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

/** `engine` with a connection configuration service over `types`, as an app's engine has one; without `configs` nothing can be saved. */
export function withConnectionConfigs(
    engine: IEngine,
    types: () => readonly IConnectionTypeProvider[],
    configs?: IConnectionConfigStore,
): IEngine {
    return createTestEngine({
        agents: [],
        replicaOf: engine,
        connectionConfigService: new ConnectionConfigService({
            types,
            ...(configs && { configs }),
            connectionService: engine.connectionService!,
            clock: engine.clock,
        }),
    });
}

export type ConnectionWorldOptions = {
    definition?: ConnectionTypeDefinition;
    creatable?: boolean;
    declared?: (definition: ConnectionTypeDefinition) => DeclaredConnection[];
    configs?: (real: IConnectionConfigStore) => IConnectionConfigStore;
    noConfigs?: boolean;
    keyring?: () => ReturnType<typeof createKeyring>;
    uiPages?: Parameters<typeof createTestApp>[0] extends infer O ? O extends { uiPages?: infer U } ? U : never : never;
    basePath?: string;
};

/** An app over one connection type, on memory repositories. */
export function connectionWorld(options: ConnectionWorldOptions = {}) {
    const clock = new ControllableClock(new Date(1_000_000));
    const storage = createTestEngine({ agents: [], clock });
    const connectionService = storage.connectionService!;
    const { lockService } = storage;
    const definition = options.definition ?? mailDefinition();
    const declared = options.declared?.(definition) ?? [];
    const provider: IConnectionTypeProvider = {
        definition,
        creatable: () => options.creatable ?? true,
        connections: () => declared,
    };
    const key = randomBytes(32);
    const real = createConnectionConfigStore({
        connectionService,
        lockService,
        clock,
        keyring: options.keyring ?? (() => createKeyring([{ id: 'k1', key }])),
    });
    const configs = options.configs ? options.configs(real) : real;
    const errors: unknown[] = [];
    const { app } = createTestApp({
        engine: withConnectionConfigs(storage, () => [provider], options.noConfigs ? undefined : configs),
        connectionTypes: () => [provider],
        ...(options.uiPages ? { uiPages: options.uiPages } : {}),
        ...(options.basePath ? { basePath: options.basePath } : {}),
        onError: (error) => {
            errors.push(error);
        },
    });

    return {
        app,
        connections: connectionService,
        lockService,
        real,
        clock,
        declared,
        errors,
    };
}

export async function readJson(response: Response): Promise<any> {
    return response.json();
}

/**
 * A PUT as the dashboard form sends it: with the revision and generation of
 * the view it just read (revision 0 and no generation without a row). A body
 * that names its own revision is sent as it is.
 */
export async function putAsForm(
    app: Parameters<typeof call>[0],
    path: string,
    options: NonNullable<Parameters<typeof call>[3]> = {},
): Promise<Response> {
    const { body } = options;

    if (!isObject(body) || Object.hasOwn(body, 'revision')) {
        return call(app, 'PUT', path, options);
    }

    const read = await call(app, 'GET', path, { token: ADMIN_TOKEN });
    const view = read.status === 200 ? await readJson(read) : undefined;

    return call(app, 'PUT', path, {
        ...options,
        body: {
            revision: view?.revision ?? 0,
            ...(view?.generation !== undefined && { generation: view.generation }),
            ...body,
        },
    });
}
