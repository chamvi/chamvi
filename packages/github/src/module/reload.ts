/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    AppToken,
    connectionDestinationGuard,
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
export async function readGithubRow(container: IContainer, name: string): Promise<StoredConnection | undefined> {
    const [row] = await readStoredConnections(container, GITHUB_CONNECTION_TYPE, { name });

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

/** How a reload lists a connection whose load failed with `error`, which would have failed a start. */
function refusedGithubConnection(input: GithubInstanceInput, row: StoredConnection | undefined, error: unknown): ResolvedConnection {
    const { name } = input.instance;
    const definition = githubConnectionDefinition();
    const refusal = error instanceof InvalidAgentDefinitionError ? error : undefined;
    // another error's message may quote a value: only its class is shown
    const reason = refusal ?
        withoutValue(refusal.message) :
        `The connection could not be loaded (${Error.isError(error) ? error.name : 'unknown error'}).`;

    input.container.resolve(AppToken.LOGGER).warn(`The GitHub connection "${name}" is not used until it is repaired: ${reason}`);

    // nothing is required here: a gap beside env values, which resolving refuses, is what may have failed
    const resolved = resolveStoredConnection({
        definition: { ...definition, fields: definition.fields.map((field) => ({ ...field, required: false })) },
        name,
        readVariable: (variable) => envSecret(input.env, variable),
        preset: presetOf(input.options),
    }, row);

    return {
        ...resolved,
        missing: definition.fields
            .filter((field) => field.required && resolved.sources[field.key]?.kind === 'unset')
            .map((field) => field.key),
        state: refusal ? 'incomplete' : 'failed',
        reason,
    };
}

/**
 * Reads the stored row again and binds its App behind the same facade, so
 * the channel, the resolver and the tools stay as they are. A refused value
 * unbinds the App and lists the connection `incomplete` (`failed` for
 * anything else a start would fail with); only a failed read of the store or
 * the aborted `signal` rejects, changing nothing.
 */
export async function reloadGithubInstance(input: GithubInstanceInput, signal: AbortSignal): Promise<void> {
    signal.throwIfAborted();

    const row = await readGithubRow(input.container, input.instance.name);

    signal.throwIfAborted();

    let loaded: LoadedGithubConnection;

    try {
        loaded = loadGithubInstance(input, row);
    } catch (error) {
        loaded = { resolved: refusedGithubConnection(input, row, error) };
    }

    applyGithubConnection(input, row, loaded);
}
