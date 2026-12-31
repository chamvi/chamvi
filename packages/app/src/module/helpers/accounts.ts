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
    requiredConnectionFields,
    storedConnectionAccount,
    storedConnectionFields,
    storedConnectionName,
} from '@chamvi/core';
import type {
    ConnectionTypeDefinition,
    ConnectionValue,
    ConnectionValues,
    DeclaredConnection,
    IConnectionTypeProvider,
    ResolveConnectionInput,
    ResolvedConnection,
} from '@chamvi/core';
import type { IContainer } from 'eldin';
import { envSecret } from '../../env/index.ts';
import type { Env } from '../../env/types.ts';
import { AppToken } from '../constants.ts';
import type {
    ConnectionAccountInput,
    ConnectionAccountOptionalFields,
    ConnectionAccountsSpec,
    StoredConnection,
} from '../types.ts';
import { connectionErrorClass, readStoredConnections, resolveStoredConnection } from './connection.ts';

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
async function attemptAccount<T>(build: () => T | Promise<T>): Promise<{ built: T } | { refusal: InvalidAgentDefinitionError }> {
    try {
        return { built: await build() };
    } catch (error) {
        if (!(error instanceof InvalidAgentDefinitionError)) {
            throw error;
        }

        return { refusal: error };
    }
}

/** The first of `attempts` that is not refused; else the last refusal, `refusal` without attempts. */
async function firstAccepted<T>(
    attempts: readonly (() => T | Promise<T>)[],
    refusal: InvalidAgentDefinitionError,
): Promise<{ built: T } | { refusal: InvalidAgentDefinitionError }> {
    let result: { built: T } | { refusal: InvalidAgentDefinitionError } = { refusal };

    for (const attempt of attempts) {
        result = await attemptAccount(attempt);

        if ('built' in result) {
            break;
        }
    }

    return result;
}

/** What to try dropping, in order: each optional group alone, then all of them (two groups may both be refused). */
function optionalRemovalsOf(groups: readonly ConnectionAccountOptionalFields[]): readonly ConnectionAccountOptionalFields[] {
    if (groups.length < 2) {
        return groups;
    }

    return [...groups, {
        keys: groups.flatMap((group) => group.keys),
        label: groups.map((group) => group.label).join(' and '),
        consequence: groups.map((group) => group.consequence).join(' and '),
    }];
}

type LoadedAccounts<ACCOUNT> = {
    accounts: ACCOUNT[];
    /** The ids of `accounts`. */
    used: Set<string>;
    connections: DeclaredConnection[];
};

/** An account as one load found it: how it is listed, and `built` when it is used. */
type LoadedAccount<ACCOUNT> = { resolved: ResolvedConnection; built?: ACCOUNT };

/** The loads of one connection type: the start's, then one per reload. */
class ConnectionAccountsLoader<DECLARED, ACCOUNT> {
    /** Whether the dashboard may change the accounts. */
    readonly editable: boolean;

    protected container: IContainer;

    protected spec: ConnectionAccountsSpec<DECLARED, ACCOUNT>;

    /** Each variable as first read: an env field keeps its value until a restart, also one from a `_FILE`. */
    protected variables = new Map<string, string | undefined>();

    /** The warnings logged so far: a reload of the type repeats none. */
    protected warnings = new Set<string>();

    /** Settles, never rejects, with the last reload. */
    protected reloading: Promise<unknown> = Promise.resolve();

    constructor(container: IContainer, spec: ConnectionAccountsSpec<DECLARED, ACCOUNT>) {
        this.container = container;
        this.spec = spec;
        this.editable = !spec.pinned && container.has(AppToken.CONNECTION_SERVICE);
    }

    /**
     * Without `signal` the start's load, which a declared account may fail.
     * With it a reload: an account the start would fail for is listed and
     * not used, only a failed store read or the aborted signal rejects.
     */
    async load(signal?: AbortSignal): Promise<LoadedAccounts<ACCOUNT>> {
        const { spec } = this;
        const { definition, pinned } = spec;

        signal?.throwIfAborted();

        const rows = pinned ? [] : await readStoredConnections(this.container, definition.type, { ...(signal && { signal }) });

        signal?.throwIfAborted();

        const stored = new Map(rows.flatMap((row) => {
            const id = storedConnectionAccount(definition.type, row.name);

            return id === undefined ? [] : [[id, row] as const];
        }));
        const loaded: LoadedAccounts<ACCOUNT> = {
            accounts: [], 
            used: new Set(), 
            connections: [], 
        };
        const add = async (id: string, row: StoredConnection | undefined, declared: DECLARED | undefined) => {
            const isFixed = declared !== undefined && spec.fixed === true;
            const { resolved, built }: LoadedAccount<ACCOUNT> = isFixed ?
                { resolved: this.resolve(id, declared, undefined) } :
                await this.loadAccount(id, row, declared, signal !== undefined);
            const name = storedConnectionName(definition.type, id);
            const flags = { editable: this.editable && !isFixed, deletable: declared === undefined };

            if (built !== undefined) {
                loaded.accounts.push(built);
                loaded.used.add(id);
            }

            // a longer name (a long env-only id) breaks the connection name rule: used, not listed
            if (name.length > AGENT_NAME_MAX_LENGTH) {
                return;
            }

            loaded.connections.push({ ...declareConnection(name, resolved, isFixed ? undefined : row, flags), account: id });
        };
        const declaredIds = new Set<string>();

        for (const declared of spec.declared) {
            const id = spec.idOf(declared);

            const row = stored.get(id);

            if (row && spec.fixed) {
                this.warn(`The stored connection "${row.name}" is ignored: the deployment declares "${id}".`);
            }

            declaredIds.add(id);
            await add(id, row, declared);
        }

        for (const [id, row] of stored) {
            if (!declaredIds.has(id)) {
                await add(id, row, undefined);
            }
        }

        return loaded;
    }

    /**
     * Loads the accounts again and hands them to `spec.apply`; the
     * connections to list. Accounts it refuses are not used, none of them:
     * `apply` gets an empty set, so the tools never keep the old ones. One
     * at a time: an earlier read must not be applied over a later one.
     */
    reload(signal: AbortSignal): Promise<DeclaredConnection[]> {
        const reloaded = this.reloading.then(() => this.reloadAccounts(signal));

        this.reloading = reloaded.catch(() => undefined);

        return reloaded;
    }

    protected async reloadAccounts(signal: AbortSignal): Promise<DeclaredConnection[]> {
        const {
            accounts, 
            used, 
            connections, 
        } = await this.load(signal);

        try {
            await this.spec.apply?.(accounts);

            return connections;
        } catch (error) {
            const reason = `The account could not be used: the client refused the accounts (${connectionErrorClass(error)}).`;
            // our own refusals name a field, another error's message may quote a value
            const detail = error instanceof InvalidAgentDefinitionError ? ` ${error.message}` : '';

            this.warn(`${this.spec.definition.label} accounts: ${reason}${detail} None is used.`);
            await this.spec.apply?.([]);

            return connections.map((connection) => (used.has(connection.account ?? '') ?
                {
                    ...connection,
                    resolved: {
                        ...connection.resolved, 
                        state: 'incomplete', 
                        reason, 
                    }, 
                } :
                connection));
        }
    }

    protected async loadAccount(
        id: string,
        row: StoredConnection | undefined,
        declared: DECLARED | undefined,
        reloading: boolean,
    ): Promise<LoadedAccount<ACCOUNT>> {
        try {
            // without a declaration the account comes from its row
            return declared === undefined ? await this.loadStored(id, row!) : await this.loadDeclared(id, row, declared);
        } catch (error) {
            if (!reloading) {
                throw error;
            }

            return { resolved: this.resolveRefused(id, row, declared, error) };
        }
    }

    protected async loadDeclared(id: string, row: StoredConnection | undefined, declared: DECLARED): Promise<LoadedAccount<ACCOUNT>> {
        const { definition, optional = [] } = this.spec;
        const build = (resolved: ResolvedConnection) => this.spec.account({
            id,
            ...accountValuesOf(resolved),
            declared,
        });
        const resolved = this.resolve(id, declared, row);

        if (resolved.state === 'failed') {
            // its stored secrets did not open: listed for repair, not used
            return { resolved };
        }

        const first = await attemptAccount(() => build(resolved));

        if ('built' in first) {
            return { resolved, built: first.built };
        }

        const { refusal } = first;

        if (!row) {
            throw refusal;
        }

        // a stored setting the type refuses must not stop the app whose dashboard repairs it: a refused
        // optional group drops that group only, several refused ones every group, anything else every stored setting
        const recovered = await firstAccepted([
            ...optionalRemovalsOf(optional).map((group) => ({ values: valuesWithout(row.values, group.keys), dropped: group.label })),
            { values: storedSecretsOf(definition, row.values), dropped: 'settings' },
        ].map(({ values, dropped }) => async () => {
            const rest = this.resolve(id, declared, { values });

            return {
                dropped,
                resolved: rest,
                account: await build(rest),
            };
        }), refusal);

        if ('refusal' in recovered) {
            // refused without any stored setting: the deployment's own values are to blame
            throw recovered.refusal;
        }

        this.warn(`${refusal.message} The stored ${recovered.built.dropped} are dropped.`);

        return {
            resolved: {
                ...recovered.built.resolved,
                state: 'incomplete',
                reason: refusal.message,
            },
            built: recovered.built.account,
        };
    }

    protected async loadStored(id: string, row: StoredConnection): Promise<LoadedAccount<ACCOUNT>> {
        const {
            definition,
            env,
            optional = [],
            variable: listVariable,
        } = this.spec;
        const { label } = definition;

        for (const variable of setVariablesOf(env, definition, row.name)) {
            // the name only: the variable may hold the secret of an account that left the list
            this.warn(`The variable ${variable} is ignored: the ${label.toLowerCase()} account "${id}" is not listed in ${listVariable} and takes its values from the store.`);
        }

        const resolved = this.resolve(id, undefined, row);

        if (resolved.state !== 'configured') {
            this.warn(`${label} account "${id}" is ${resolved.state.replace('_', ' ')} and is not used.`);

            return { resolved };
        }

        const first = await attemptAccount(() => this.spec.account({ id, ...accountValuesOf(resolved) }));

        if ('built' in first) {
            return { resolved, built: first.built };
        }

        // the message names the field, never a value
        const reason = first.refusal.message;
        const recovered = await firstAccepted(optionalRemovalsOf(optional).map((group) => async () => ({
            group,
            account: await this.spec.account({ id, ...accountValuesOf(resolved, valuesWithout(resolved.values, group.keys)) }),
        })), first.refusal);
        // the stored values as they are, for the repair
        const listed: ResolvedConnection = {
            ...resolved,
            state: 'incomplete',
            reason,
        };

        if ('refusal' in recovered) {
            this.warn(`${reason} The account is not used.`);

            return { resolved: listed };
        }

        const { account, group } = recovered.built;

        this.warn(`${reason} The ${group.label} are dropped; ${group.consequence}.`);

        return { resolved: listed, built: account };
    }

    /** The account's values: declared, its preset and variables before the row; stored, the row alone (#197). */
    protected resolve(
        id: string,
        declared: DECLARED | undefined,
        row: Pick<StoredConnection, 'values' | 'unreadable'> | undefined,
        definition: ConnectionTypeDefinition = this.spec.definition,
    ): ResolvedConnection {
        const {
            fixed, 
            pinned, 
            variable, 
        } = this.spec;
        const name = storedConnectionName(definition.type, id);

        if (declared === undefined) {
            return resolveStoredConnection({
                definition,
                name,
                readVariable: () => undefined,
            }, row);
        }

        return resolveStoredConnection({
            definition,
            name,
            readVariable: (key) => this.readVariable(key),
            preset: presetFrom(this.spec.preset(declared), pinned || fixed ? { kind: 'code' } : { kind: 'env', variable }),
        }, row);
    }

    /**
     * How a reload lists an account that failed with `error`, which would have
     * failed a start: `incomplete` with the reason, since `failed` says that
     * the stored secrets cannot be read, which it stays when they cannot.
     */
    protected resolveRefused(
        id: string,
        row: StoredConnection | undefined,
        declared: DECLARED | undefined,
        error: unknown,
    ): ResolvedConnection {
        const { definition } = this.spec;
        const refusal = error instanceof InvalidAgentDefinitionError ? error : undefined;
        // another error's message may quote a value: only its class is shown
        const reason = refusal?.message ?? `The account could not be loaded: an unexpected error (${connectionErrorClass(error)}).`;

        this.warn(refusal ? `${reason} The account is not used.` : `${definition.label} account "${id}": ${reason} It is not used.`);

        let resolved: ResolvedConnection;

        try {
            // nothing is required here: a gap beside env values, which resolving refuses, is what may have failed
            resolved = this.resolve(id, declared, row, {
                ...definition,
                fields: definition.fields.map((field) => ({ ...field, required: false })),
                missing: undefined,
            });
        } catch {
            // resolving is what failed: listed without values, so the other accounts still reload
            return {
                name: storedConnectionName(definition.type, id),
                values: {},
                sources: Object.fromEntries(definition.fields.map((field) => [field.key, { kind: 'unset' }])),
                missing: [],
                state: 'incomplete',
                reason,
            };
        }

        return {
            ...resolved,
            missing: requiredConnectionFields(definition, resolved.values)
                .filter((field) => resolved.sources[field.key]?.kind === 'unset')
                .map((field) => field.key),
            ...(resolved.state !== 'failed' && { state: 'incomplete', reason }),
        };
    }

    protected readVariable(name: string): string | undefined {
        if (!this.variables.has(name)) {
            this.variables.set(name, envSecret(this.spec.env, name));
        }

        return this.variables.get(name);
    }

    protected warn(message: string): void {
        if (this.warnings.has(message)) {
            return;
        }

        this.warnings.add(message);
        this.container.resolve(AppToken.LOGGER).warn(message);
    }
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
 * group alone costs either account only that group, several refused ones
 * every optional group. Pinned accounts leave the
 * store unread.
 *
 * With `spec.apply` and accounts the dashboard may change, the provider's
 * `reload` runs the same load again; an account that would have failed the
 * start is then listed `incomplete` and not used, and so is every account
 * when `apply` refuses them.
 */
export async function loadConnectionAccounts<DECLARED, ACCOUNT>(
    container: IContainer,
    spec: ConnectionAccountsSpec<DECLARED, ACCOUNT>,
): Promise<ACCOUNT[]> {
    const loader = new ConnectionAccountsLoader(container, spec);
    const { accounts, connections } = await loader.load();
    let listed = connections;
    const provider: IConnectionTypeProvider = {
        definition: spec.definition,
        creatable: () => loader.editable,
        connections: () => listed,
    };

    if (spec.apply && loader.editable) {
        provider.reload = async (signal) => {
            listed = await loader.reload(signal);
        };
    }

    container.registerMany(AppToken.CONNECTION_TYPES, { useValue: provider });

    return accounts;
}
