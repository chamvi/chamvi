/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { AGENT_NAME_MAX_LENGTH } from '@chamvi/core-kit';
import type { ConnectionFieldSource } from '@chamvi/core-kit';
import {
    InvalidAgentDefinitionError,
    declareConnection,
    storedConnectionAccount,
    storedConnectionFields,
    storedConnectionName,
} from '@chamvi/core';
import type {
    ConnectionTypeDefinition,
    ConnectionValue,
    ConnectionValues,
    DeclaredConnection,
    ResolveConnectionInput,
    ResolvedConnection,
} from '@chamvi/core';
import type { IContainer } from 'eldin';
import { envSecret } from '../../env/index.ts';
import type { Env } from '../../env/types.ts';
import { AppToken } from '../constants.ts';
import type { ConnectionAccountInput, ConnectionAccountsSpec, StoredConnection } from '../types.ts';
import { readStoredConnections, resolveStoredConnection } from './connection.ts';

/** Only the stored secrets: what stays of a row whose settings the type refuses. */
function storedSecretsOf(definition: ConnectionTypeDefinition, values: ConnectionValues): ConnectionValues {
    const secrets = new Set(definition.fields.filter((field) => field.kind === 'secret').map((field) => field.key));

    return Object.fromEntries(Object.entries(values).filter(([key]) => secrets.has(key)));
}

function valuesWithout(values: ConnectionValues, keys: readonly string[]): ConnectionValues {
    return Object.fromEntries(Object.entries(values).filter(([key]) => !keys.includes(key)));
}

/**
 * The variables of a connection's fields that are set, also as `_FILE`, by
 * name: nothing is read, so a file that cannot be read stays untouched.
 */
function setVariablesOf(env: Env, definition: ConnectionTypeDefinition, connection: string): string[] {
    return definition.fields.flatMap((field) => {
        const variable = field.env?.(connection);

        return variable === undefined ? [] : [variable, `${variable}_FILE`].filter((name) => (env[name] ?? '').length > 0);
    });
}

function presetFrom(
    values: Record<string, ConnectionValue | undefined>,
    source: ConnectionFieldSource,
): NonNullable<ResolveConnectionInput['preset']> {
    return Object.fromEntries(Object.entries(values)
        .filter((entry): entry is [string, ConnectionValue] => entry[1] !== undefined)
        .map(([key, value]) => [key, { value, source }]));
}

/** The values an account is built from, with the ones of them the store set. */
function accountValuesOf(
    resolved: ResolvedConnection,
    values: ConnectionValues = resolved.values,
): Pick<ConnectionAccountInput<unknown>, 'values' | 'stored'> {
    return { values, stored: storedConnectionFields(resolved, Object.keys(values)) };
}

/** What `build` returns, or the InvalidAgentDefinitionError it refuses with; any other error is rethrown. */
function attemptAccount<T>(build: () => T): { built: T } | { refusal: InvalidAgentDefinitionError } {
    try {
        return { built: build() };
    } catch (error) {
        if (!(error instanceof InvalidAgentDefinitionError)) {
            throw error;
        }

        return { refusal: error };
    }
}

/** The first of `attempts` that is not refused; else the last refusal, `refusal` without attempts. */
function firstAccepted<T>(
    attempts: readonly (() => T)[],
    refusal: InvalidAgentDefinitionError,
): { built: T } | { refusal: InvalidAgentDefinitionError } {
    let result: { built: T } | { refusal: InvalidAgentDefinitionError } = { refusal };

    for (const attempt of attempts) {
        result = attemptAccount(attempt);

        if ('built' in result) {
            break;
        }
    }

    return result;
}

/**
 * Loads the accounts of a multi-instance connection type in a module's
 * `setup` (list `ModuleName.STORE` in `dependencies`), registers the type
 * with its connections and returns the usable accounts: the declared ones
 * (env winning per field over a stored row of the same id), then the stored
 * ones, which take every value from the store. A variable named after a
 * stored account is ignored with a warning, since whoever added the row chose
 * where its secrets go (#197).
 *
 * A stored account that is incomplete or refused is listed for repair and not
 * used, and so is any account whose stored secrets cannot be read (`failed`,
 * unless env sets them). A declared account drops the stored settings the
 * type refuses, is listed incomplete and stays in use; it fails the start
 * only for what stays refused or missing without them. A refused optional
 * group alone costs either account only that group. Pinned accounts leave the
 * store unread.
 */
export async function loadConnectionAccounts<DECLARED, ACCOUNT>(
    container: IContainer,
    spec: ConnectionAccountsSpec<DECLARED, ACCOUNT>,
): Promise<ACCOUNT[]> {
    const {
        definition,
        env,
        pinned,
    } = spec;
    const { type, label } = definition;
    const optional = spec.optional ?? [];
    const logger = container.resolve(AppToken.LOGGER);
    const editable = !pinned && container.has(AppToken.CONNECTION_SERVICE);
    const rows = pinned ? [] : await readStoredConnections(container, type);
    const stored = new Map(rows.flatMap((row) => {
        const id = storedConnectionAccount(type, row.name);

        return id === undefined ? [] : [[id, row] as const];
    }));
    const accounts: ACCOUNT[] = [];
    const connections: DeclaredConnection[] = [];
    const list = (id: string, resolved: ResolvedConnection, deletable: boolean, row: StoredConnection | undefined) => {
        const name = storedConnectionName(type, id);

        // a longer name (a long env-only id) breaks the connection name rule: used, not listed
        if (name.length <= AGENT_NAME_MAX_LENGTH) {
            connections.push({ ...declareConnection(name, resolved, row, { editable, deletable }), account: id });
        }
    };
    const source: ConnectionFieldSource = pinned ? { kind: 'code' } : { kind: 'env', variable: spec.variable };
    const declaredIds = new Set<string>();

    for (const declared of spec.declared) {
        const id = spec.idOf(declared);
        const row = stored.get(id);
        const preset = presetFrom(spec.preset(declared), source);
        const resolve = (input: Pick<StoredConnection, 'values' | 'unreadable'> | undefined) => resolveStoredConnection({
            definition,
            name: storedConnectionName(type, id),
            readVariable: (variable) => envSecret(env, variable),
            preset,
        }, input);
        const resolved = resolve(row);

        declaredIds.add(id);

        if (resolved.state === 'failed') {
            // its stored secrets did not open: listed for repair, not used
            list(id, resolved, false, row);

            continue;
        }

        const first = attemptAccount(() => spec.account({
            id,
            ...accountValuesOf(resolved),
            declared,
        }));

        if ('built' in first) {
            accounts.push(first.built);
            list(id, resolved, false, row);

            continue;
        }

        const { refusal } = first;

        if (!row) {
            throw refusal;
        }

        // a stored setting the type refuses must not stop the app whose dashboard repairs it: a refused
        // optional group drops that group only, anything else every stored setting
        const recovered = firstAccepted([
            ...optional.map((group) => ({ values: valuesWithout(row.values, group.keys), dropped: group.label })),
            { values: storedSecretsOf(definition, row.values), dropped: 'settings' },
        ].map(({ values, dropped }) => () => {
            const rest = resolve({ values });

            return {
                dropped,
                resolved: rest,
                account: spec.account({
                    id,
                    ...accountValuesOf(rest),
                    declared,
                }),
            };
        }), refusal);

        if ('refusal' in recovered) {
            // refused without any stored setting: the deployment's own values are to blame
            throw recovered.refusal;
        }

        logger.warn(`${refusal.message} The stored ${recovered.built.dropped} are dropped.`);
        accounts.push(recovered.built.account);
        list(id, {
            ...recovered.built.resolved,
            state: 'incomplete',
            reason: refusal.message,
        }, false, row);
    }

    for (const [id, row] of stored) {
        if (declaredIds.has(id)) {
            continue;
        }

        const name = storedConnectionName(type, id);

        for (const variable of setVariablesOf(env, definition, name)) {
            // the name only: the variable may hold the secret of an account that left the list
            logger.warn(`The variable ${variable} is ignored: the ${label.toLowerCase()} account "${id}" is not listed in ${spec.variable} and takes its values from the store.`);
        }

        const resolved = resolveStoredConnection({
            definition,
            name,
            readVariable: () => undefined,
        }, row);

        if (resolved.state !== 'configured') {
            logger.warn(`${label} account "${id}" is ${resolved.state.replace('_', ' ')} and is not used.`);
            list(id, resolved, true, row);

            continue;
        }

        const first = attemptAccount(() => spec.account({ id, ...accountValuesOf(resolved) }));

        if ('built' in first) {
            accounts.push(first.built);
            list(id, resolved, true, row);

            continue;
        }

        // the message names the field, never a value
        const reason = first.refusal.message;
        const recovered = firstAccepted(optional.map((group) => () => ({
            group,
            account: spec.account({ id, ...accountValuesOf(resolved, valuesWithout(resolved.values, group.keys)) }),
        })), first.refusal);

        if ('built' in recovered) {
            const { account, group } = recovered.built;

            logger.warn(`${reason} The ${group.label} are dropped; ${group.consequence}.`);
            accounts.push(account);
        } else {
            logger.warn(`${reason} The account is not used.`);
        }

        // the stored values as they are, for the repair
        list(id, {
            ...resolved,
            state: 'incomplete',
            reason,
        }, true, row);
    }

    container.registerMany(AppToken.CONNECTION_TYPES, {
        useValue: {
            definition,
            creatable: () => editable,
            connections: () => connections,
        },
    });

    return accounts;
}
