/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { envSecret, resolveStoredConnection } from '@chamvi/app';
import type { Env, StoredConnection } from '@chamvi/app';
import {
    DestinationRefusedError,
    InvalidAgentDefinitionError,
    createGuardedFetch,
    storedConnectionFields,
} from '@chamvi/core';
import type {
    ConnectionField,
    ConnectionTypeDefinition,
    ConnectionValue,
    ConnectionValues,
    IDestinationGuard,
    ILogger,
    ResolvedConnection,
} from '@chamvi/core';
import type { ConnectionFieldSource } from '@chamvi/core-kit';
import { createGithubApp } from '../app/module.ts';
import type { GithubAppOptions, IGithubApp } from '../app/types.ts';
import { verifyGithubApp } from '../app/verify.ts';
import { GITHUB_CONNECTION_TYPE } from './constants.ts';
import { splitSecrets, variableOf, withoutValue } from './helpers.ts';
import type { GithubEnvOption } from './types.ts';

function fieldOf(key: GithubEnvOption, field: Omit<ConnectionField, 'key' | 'env'>): ConnectionField {
    return {
        key,
        ...field,
        env: (connection) => variableOf(connection, key),
    };
}

/** The guard for `baseUrl`: only one the store set is checked, one from env or code is the operator's choice (#239). */
function baseUrlGuardOf(stored: readonly string[], guard: IDestinationGuard | undefined): IDestinationGuard | undefined {
    return stored.includes('baseUrl') ? guard : undefined;
}

/** A stored `http:` API URL, refused with or without a guard: dropped, the App would send its JWT to github.com. */
function hasCleartextBaseUrl(stored: readonly string[], values: ConnectionValues): boolean {
    return stored.includes('baseUrl') && URL.parse(String(values.baseUrl))?.protocol === 'http:';
}

/** `options` with its fetch checked by `guard` on every request and redirect hop, none of which leaves https. */
function withGuardedFetch<T extends Pick<GithubAppOptions, 'fetch'>>(options: T, guard: IDestinationGuard | undefined): T {
    return guard ? { ...options, fetch: createGuardedFetch(options.fetch ?? fetch, guard, { refuseCleartextRedirects: true }) } : options;
}

/**
 * The GitHub connection type: one App per module, its name the module's. With
 * `destinationGuard` its test refuses a stored API URL the guard refuses; it
 * always refuses a stored `http:` one.
 */
export function githubConnectionDefinition(
    options: Pick<GithubAppOptions, 'fetch' | 'clock'> & { destinationGuard?: IDestinationGuard } = {},
): ConnectionTypeDefinition {
    const { destinationGuard, ...appOptions } = options;

    return {
        type: GITHUB_CONNECTION_TYPE,
        label: 'GitHub',
        multiple: false,
        fields: [
            fieldOf('appId', {
                label: 'App ID',
                kind: 'string',
                required: true,
            }),
            fieldOf('privateKey', {
                label: 'Private key',
                kind: 'secret',
                required: true,
                multiline: true,
                description: 'The downloaded PEM, pasted as is.',
            }),
            fieldOf('webhookSecret', {
                label: 'Webhook secret',
                kind: 'secret',
                required: true,
                description: 'Comma-separated during a rotation.',
            }),
            fieldOf('installationId', {
                label: 'Installation ID',
                kind: 'number',
                description: 'For runs not started by a delivery.',
            }),
            fieldOf('slug', {
                label: 'App slug',
                kind: 'string',
                description: 'Skips GET /app for the bot login.',
            }),
            fieldOf('baseUrl', {
                label: 'API URL',
                kind: 'string',
                description: 'Default https://api.github.com.',
                bindsSecrets: true,
            }),
        ],
        // saved values only; a normalizer's message may quote the value
        test: async (values, signal, context) => {
            // without a context nothing says where the API URL comes from: it is checked
            const stored = context?.stored ?? Object.keys(values);
            const guard = baseUrlGuardOf(stored, destinationGuard);

            if (hasCleartextBaseUrl(stored, values)) {
                throw new DestinationRefusedError('cleartext');
            }

            try {
                await verifyGithubApp(withGuardedFetch({ ...appOptions, ...appOptionsOf(values) }, guard), signal);
            } catch (error) {
                throw error instanceof InvalidAgentDefinitionError ? new InvalidAgentDefinitionError(withoutValue(error.message)) : error;
            }
        },
    };
}

/** What the factory took from code, which wins over everything. */
export function presetOf(options: Partial<GithubAppOptions>): Record<string, { value: ConnectionValue; source: ConnectionFieldSource }> {
    const source: ConnectionFieldSource = { kind: 'code' };
    const entries: [string, ConnectionValue | undefined][] = [
        ['appId', options.appId === undefined ? undefined : String(options.appId)],
        ['privateKey', options.privateKey],
        ['webhookSecret', options.webhookSecret as ConnectionValue | undefined],
        ['installationId', options.installationId],
        ['slug', options.slug],
        ['baseUrl', options.baseUrl],
    ];

    return Object.fromEntries(entries
        .filter((entry): entry is [string, ConnectionValue] => entry[1] !== undefined)
        .map(([key, value]) => [key, { value, source }]));
}

function appOptionsOf(values: ConnectionValues): GithubAppOptions {
    return {
        appId: values.appId as string,
        privateKey: values.privateKey as string,
        webhookSecret: splitSecrets(values.webhookSecret),
        ...(values.installationId !== undefined && { installationId: values.installationId as number }),
        ...(values.slug !== undefined && { slug: values.slug as string }),
        ...(values.baseUrl !== undefined && { baseUrl: values.baseUrl as string }),
    };
}

/** The field a normalizer's message starts with, when it names one. */
function refusedKey(definition: ConnectionTypeDefinition, message: string): string | undefined {
    return definition.fields.find((field) => message.startsWith(`${field.key} `))?.key;
}

/** The connection without `keys`: unset, `missing` naming only the required fields left without a value, `incomplete`. */
function withoutFields(definition: ConnectionTypeDefinition, resolved: ResolvedConnection, keys: readonly string[]): ResolvedConnection {
    const values = Object.fromEntries(Object.entries(resolved.values).filter(([key]) => !keys.includes(key)));
    const sources = Object.fromEntries(Object.entries(resolved.sources).map(([key, source]) => [key, keys.includes(key) ? { kind: 'unset' as const } : source]));

    return {
        ...resolved,
        values,
        sources,
        missing: definition.fields.filter((field) => field.required && values[field.key] === undefined).map((field) => field.key),
        state: 'incomplete',
    };
}

/**
 * The stored field a refusal names; rethrows any other refusal, so only a
 * value the dashboard can repair leaves the connection idle: an env or code
 * value, or a refusal naming no field, fails the start (env ones naming the
 * variable, never the value).
 */
function assertStoredRefusal(definition: ConnectionTypeDefinition, resolved: ResolvedConnection, error: InvalidAgentDefinitionError): string {
    const key = refusedKey(definition, error.message);
    const source = key === undefined ? undefined : resolved.sources[key];

    if (key !== undefined && source?.kind === 'store') {
        return key;
    }

    if (key !== undefined && source?.kind === 'env') {
        throw new InvalidAgentDefinitionError(`${source.variable}${withoutValue(error.message.slice(key.length))}`);
    }

    throw error;
}

type LoadInput = {
    name: string;
    definition: ConnectionTypeDefinition;
    env: Env;
    logger: ILogger;
    row: StoredConnection | undefined;
    /** The code options (`clock`, `fetch`, `proposals`) and the preset values. */
    options: Partial<GithubAppOptions>;
    /** Asked for an API URL the store set (`connectionDestinationGuard()`). */
    destinationGuard?: IDestinationGuard;
};

/**
 * Resolves the connection (env, then the store) and builds its App: none
 * while it is not configured, its stored secrets cannot be read (`failed`)
 * or a refused stored value leaves it without a required field. A refused stored value is dropped and the connection listed
 * `incomplete`, so the dashboard can repair it. A required field missing from
 * env and store while another comes from env throws naming the variable
 * (`resolveConnection`), as does a refused value that is not stored or a
 * refusal that names no field. With `destinationGuard` a stored API URL is
 * checked on every request; a stored `http:` one leaves the connection idle
 * with or without it.
 */
export function loadGithubConnection(input: LoadInput): { resolved: ResolvedConnection; app?: IGithubApp } {
    const {
        name,
        definition,
        env,
        logger,
        row,
        options,
        destinationGuard,
    } = input;
    const storedOf = (resolved: ResolvedConnection) => storedConnectionFields(resolved, ['baseUrl']);
    const build = (resolved: ResolvedConnection) => createGithubApp(
        withGuardedFetch({ ...options, ...appOptionsOf(resolved.values) }, baseUrlGuardOf(storedOf(resolved), destinationGuard)),
    );

    const resolved = resolveStoredConnection({
        definition,
        name,
        readVariable: (variable) => envSecret(env, variable),
        preset: presetOf(options),
    }, row);

    if (resolved.state !== 'configured') {
        logger.warn(`The GitHub connection "${name}" is ${resolved.state.replace('_', ' ')}; it stays idle until it is configured.`);

        return { resolved };
    }

    if (hasCleartextBaseUrl(storedOf(resolved), resolved.values)) {
        // the stored values as they are, for the repair
        const reason = `baseUrl: ${new DestinationRefusedError('cleartext').message}`;

        logger.warn(`The GitHub connection "${name}" is incomplete (${reason}); it stays idle until it is repaired.`);

        return {
            resolved: {
                ...resolved, 
                state: 'incomplete', 
                reason, 
            }, 
        };
    }

    /**
     * Drops the refused stored field and tries again. A stored refusal never
     * throws (the dashboard repairs what is left); a retry refused by
     * anything else fails the start.
     */
    const recover = (current: ResolvedConnection, key: string, refusal: Error): { resolved: ResolvedConnection; app?: IGithubApp } => {
        logger.warn(`The GitHub connection "${name}" holds a stored value the App refuses (${withoutValue(refusal.message)}); it is ignored.`);

        const next = { ...withoutFields(definition, current, [key]), reason: withoutValue(refusal.message) };

        if (next.missing.length > 0) {
            logger.warn(`The GitHub connection "${name}" is incomplete; it stays idle until it is repaired.`);

            return { resolved: next };
        }

        try {
            return { resolved: next, app: build(next) };
        } catch (error) {
            if (!(error instanceof InvalidAgentDefinitionError)) {
                throw error;
            }

            return recover(next, assertStoredRefusal(definition, next, error), error);
        }
    };

    try {
        return { resolved, app: build(resolved) };
    } catch (error) {
        if (!(error instanceof InvalidAgentDefinitionError)) {
            throw error;
        }

        return recover(resolved, assertStoredRefusal(definition, resolved, error), error);
    }
}

/** A module given a built App: listed by its id, every field locked, no secret held. */
export function pinnedConnection(name: string, definition: ConnectionTypeDefinition, app: IGithubApp): ResolvedConnection {
    return {
        name,
        values: { appId: app.appId },
        sources: Object.fromEntries(definition.fields.map((field) => [field.key, { kind: 'code' }])),
        missing: [],
        state: 'configured',
    };
}
