/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    AppToken,
    connectionDestinationGuard,
    connectionErrorFields,
    envSecret,
    readStoredConnections,
    resolveStoredConnection,
} from '@chamvi/app';
import type { IContainer, StoredConnection } from '@chamvi/app';
import { InvalidAgentDefinitionError, declareConnection } from '@chamvi/core';
import type { ResolvedConnection } from '@chamvi/core';
import type { IGithubApp } from '../app/types.ts';
import { GITHUB_CONNECTION_TYPE } from './constants.ts';
import { withoutValue } from './helpers.ts';
import { githubConnectionDefinition, loadGithubConnection, presetOf } from './type.ts';
import type { GithubInstanceInput } from './types.ts';

type LoadedGithubConnection = { resolved: ResolvedConnection; app?: IGithubApp };

/** The stored row of the connection `name`, if any. */
export async function readGithubRow(container: IContainer, name: string, signal?: AbortSignal): Promise<StoredConnection | undefined> {
    const [row] = await readStoredConnections(container, GITHUB_CONNECTION_TYPE, { name, ...(signal && { signal }) });

    return row;
}

/** The connection of `row` and its App; throws what fails a start. */
export function loadGithubInstance(input: GithubInstanceInput, row: StoredConnection | undefined): LoadedGithubConnection {
    const { container, instance } = input;

    return loadGithubConnection({
        name: instance.name,
        definition: githubConnectionDefinition(),
        env: input.env,
        logger: container.resolve(AppToken.LOGGER),
        row,
        options: input.options,
        destinationGuard: connectionDestinationGuard(container),
    });
}

/** Points the instance at `loaded` and lists it: one synchronous step, so nothing sees half of it. */
export function applyGithubConnection(
    input: GithubInstanceInput,
    row: StoredConnection | undefined,
    loaded: LoadedGithubConnection,
): void {
    const {
        container,
        deferred,
        editable,
        instance,
        options,
    } = input;

    if (loaded.app) {
        deferred.bind(loaded.app);
    } else {
        // also the App a complete environment bound at the factory: the listed connection is idle
        deferred.unbind();
    }

    instance.connection = {
        ...declareConnection(instance.name, loaded.resolved, row, { editable, deletable: false }),
        // the shared provider's type closes over the first module's fetch and clock: this one tests with its own
        test: githubConnectionDefinition({ ...options, destinationGuard: connectionDestinationGuard(container) }).test,
        ...(editable && { reload: (signal: AbortSignal) => reloadGithubInstance(input, signal) }),
    };
}

/**
 * How a reload lists a connection whose load failed with `error`, which would
 * have failed a start: `incomplete` with the reason, since `failed` says that
 * the stored secrets cannot be read, which it stays when they cannot.
 */
function refusedGithubConnection(input: GithubInstanceInput, row: StoredConnection | undefined, error: unknown): ResolvedConnection {
    const { name } = input.instance;
    const definition = githubConnectionDefinition();
    const refusal = error instanceof InvalidAgentDefinitionError ? error : undefined;
    // a client's message may quote a value: of an error that is not ours only the class is shown
    const reason = refusal ?
        withoutValue(refusal.message) :
        `The connection could not be loaded: an unexpected error (${connectionErrorFields(error).reason}).`;

    input.container.resolve(AppToken.LOGGER).warn(`The GitHub connection "${name}" is not used until it is repaired: ${reason}`);

    let resolved: ResolvedConnection;

    try {
        // nothing is required here: a gap beside env values, which resolving refuses, is what may have failed
        resolved = resolveStoredConnection({
            definition: { ...definition, fields: definition.fields.map((field) => ({ ...field, required: false })) },
            name,
            readVariable: (variable) => envSecret(input.env, variable),
            preset: presetOf(input.options),
        }, row);
    } catch {
        // resolving is what failed: listed without values
        return {
            name,
            values: {},
            sources: Object.fromEntries(definition.fields.map((field) => [field.key, { kind: 'unset' }])),
            missing: [],
            state: 'incomplete',
            reason,
        };
    }

    return {
        ...resolved,
        missing: definition.fields
            .filter((field) => field.required && resolved.sources[field.key]?.kind === 'unset')
            .map((field) => field.key),
        ...(resolved.state !== 'failed' && { state: 'incomplete', reason }),
    };
}

/**
 * Reads the stored row again and binds its App behind the same facade, so
 * the channel, the resolver and the tools stay as they are. A refused value
 * unbinds the App and lists the connection `incomplete`, and so does
 * anything else a start would fail with; only a failed read of the store or
 * the aborted `signal` rejects, changing nothing.
 */
export async function reloadGithubInstance(input: GithubInstanceInput, signal: AbortSignal): Promise<void> {
    const row = await readGithubRow(input.container, input.instance.name, signal);

    signal.throwIfAborted();

    let loaded: LoadedGithubConnection;

    try {
        loaded = loadGithubInstance(input, row);
    } catch (error) {
        loaded = { resolved: refusedGithubConnection(input, row, error) };
    }

    applyGithubConnection(input, row, loaded);
}
