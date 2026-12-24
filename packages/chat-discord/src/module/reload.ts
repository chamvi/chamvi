/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    AppToken,
    approvalUrlOf,
    connectionErrorFields,
    envSecret,
    readStoredConnections,
    resolveStoredConnection,
} from '@chamvi/app';
import type { IContainer, StoredConnection } from '@chamvi/app';
import { CHAT_START_BLOCKED_MESSAGE } from '@chamvi/chat';
import { InvalidAgentDefinitionError, TimeoutError, declareConnection } from '@chamvi/core';
import type {
    ConnectionTypeDefinition,
    ConnectionValues,
    ILogger,
    ResolvedConnection,
} from '@chamvi/core';
import { isChamviError } from '@chamvi/errors';
import { createDiscordChat } from '../discord/module.ts';
import type { DiscordChatOptions, DiscordChatSetup } from '../discord/types.ts';
import { DISCORD_CONNECTION_TYPE, ERROR_CLASS_MAX_LENGTH } from './constants.ts';
import { policyOf, presetOf } from './helpers.ts';
import { discordConnectionDefinition, isStoreMade, refusedField } from './type.ts';
import type {
    DiscordInstance,
    DiscordInstanceInput,
    DiscordModuleOptions,
    LoadedDiscordConnection,
} from './types.ts';

function invalid(message: string): InvalidAgentDefinitionError {
    return new InvalidAgentDefinitionError(`discordModule: ${message}`);
}

/**
 * How a log line or a reason names an error whose message may quote a value:
 * by its class only, never by its `name`, which anyone can set.
 */
function unexpectedError(error: unknown): string {
    const name: unknown = Error.isError(error) ? error.constructor?.name : undefined;

    return `an unexpected error (${typeof name === 'string' && name.length > 0 ? name.slice(0, ERROR_CLASS_MAX_LENGTH) : 'unknown'})`;
}

/** Why the channel did not start, as a fixed text. */
function startFailureOf(error: unknown): string {
    return error instanceof TimeoutError && error.message === CHAT_START_BLOCKED_MESSAGE ?
        CHAT_START_BLOCKED_MESSAGE :
        `${unexpectedError(error)}.`;
}

/** A connection without values. */
function emptyConnection(name: string, state: ResolvedConnection['state'], reason?: string): ResolvedConnection {
    return {
        name,
        values: {},
        sources: Object.fromEntries(discordConnectionDefinition().fields.map((field) => [field.key, { kind: 'unset' }])),
        missing: [],
        state,
        ...(reason !== undefined && { reason }),
    };
}

/** An instance that loaded nothing yet, for `applyDiscordConnection()`. */
export function createDiscordInstance(name: string, editable: boolean): DiscordInstance {
    return {
        name,
        connection: declareConnection(name, emptyConnection(name, 'not_configured'), undefined, { editable, deletable: false }),
    };
}

/** The connection type with the module's own API endpoint and fetch. */
export function discordDefinitionOf(options: Pick<DiscordModuleOptions, 'apiUrl' | 'fetch'>): ConnectionTypeDefinition {
    return discordConnectionDefinition({
        ...(options.apiUrl !== undefined && { apiUrl: options.apiUrl }),
        ...(options.fetch !== undefined && { fetch: options.fetch }),
    });
}

/** Where the instance's channel reports: the app's callback, else the log. */
export function discordErrorHandlerOf(options: DiscordModuleOptions, name: string, logger: ILogger): (error: unknown) => void {
    return options.onError ?? ((error) => logger.error('discord error', error, { connection: name }));
}

/** The stored row of the connection `name`, if any. */
export async function readDiscordRow(container: IContainer, name: string, signal?: AbortSignal): Promise<StoredConnection | undefined> {
    const [row] = await readStoredConnections(container, DISCORD_CONNECTION_TYPE, { name, ...(signal && { signal }) });

    return row;
}

function resolveDiscordConnection(input: DiscordInstanceInput, row: StoredConnection | undefined): ResolvedConnection {
    const resolved = resolveStoredConnection({
        definition: discordConnectionDefinition(),
        name: input.instance.name,
        readVariable: (variable) => envSecret(input.env, variable),
        preset: presetOf(input.options),
    }, row);
    const onlyCode = Object.values(resolved.sources).every((source) => source.kind === 'code' || source.kind === 'unset');

    // options in code alone are no attempt to configure the bot: env and the store are still empty
    return resolved.state === 'incomplete' && onlyCode ? { ...resolved, state: 'not_configured' } : resolved;
}

function buildDiscordChat(
    input: DiscordInstanceInput,
    values: ConnectionValues,
    approvalUrl: NonNullable<DiscordChatOptions['approvalUrl']>,
): DiscordChatSetup {
    const {
        instance: { name },
        options,
        notify,
    } = input;
    const chatOptions: Partial<DiscordModuleOptions> = { ...options };

    for (const key of ['env', 'token', 'applicationId', 'policy', 'approvalUrl'] as const) {
        delete chatOptions[key];
    }

    return createDiscordChat({
        ...chatOptions as Omit<DiscordModuleOptions, 'env' | 'token' | 'applicationId' | 'policy' | 'approvalUrl'>,
        name,
        account: name,
        token: async () => values.token as string,
        applicationId: values.applicationId as string,
        policy: options.policy ?? policyOf(values),
        approvalUrl,
        onStatusChange: () => {
            try {
                options.onStatusChange?.();
            } finally {
                // the dashboard's stream follows the status even when the app's callback throws
                notify();
            }
        },
        onError: discordErrorHandlerOf(options, name, input.container.resolve(AppToken.LOGGER)),
    });
}

/**
 * Whether a refusal leaves the connection idle for the dashboard to
 * repair: one naming a stored field, or a missing approval URL of a
 * connection made in the dashboard (a store row never stops the start).
 * Anything else (a code option, an env value, a missing approval URL of
 * an env or code deployment) fails the start.
 */
function isRepairableRefusal(resolved: ResolvedConnection, error: InvalidAgentDefinitionError, noApprovalUrl: boolean): boolean {
    if (noApprovalUrl) {
        return isStoreMade(discordConnectionDefinition(), resolved);
    }

    const field = refusedField(error.message);

    return field !== undefined && resolved.sources[field]?.kind === 'store';
}

/** Resolves the connection of `row` and builds its Chat, connecting nothing; throws what fails a start (`isRepairableRefusal`). */
export function loadDiscordInstance(input: DiscordInstanceInput, row: StoredConnection | undefined): LoadedDiscordConnection {
    const {
        container,
        instance: { name },
        options,
    } = input;
    const logger = container.resolve(AppToken.LOGGER);
    const resolved = resolveDiscordConnection(input, row);

    if (resolved.state !== 'configured') {
        logger.warn(`The Discord connection "${name}" is ${resolved.state.replace('_', ' ')}; it stays idle until it is configured.`);

        return { resolved };
    }

    const approvalUrl = options.approvalUrl ?? approvalUrlOf(container.resolve(AppToken.CONFIG));

    try {
        if (!approvalUrl) {
            throw invalid('approvalUrl is required, or PUBLIC_URL for the dashboard\'s approvals page.');
        }

        return { resolved, chat: buildDiscordChat(input, resolved.values, approvalUrl) };
    } catch (error) {
        if (!(error instanceof InvalidAgentDefinitionError) || !isRepairableRefusal(resolved, error, !approvalUrl)) {
            throw error;
        }

        // these messages name the option, never a value
        logger.warn(`The Discord connection "${name}" cannot be used (${error.message}); it stays idle until it is repaired.`);

        return {
            resolved: {
                ...resolved,
                state: 'incomplete',
                reason: error.message,
            },
        };
    }
}

/** What the channel makes of a value: the order of a list, an empty one and the default mention rule change nothing. */
function usedValue(values: ConnectionValues, key: string): unknown {
    const value = values[key];

    if (key === 'requireMention') {
        return value ?? true;
    }

    return value === undefined || Array.isArray(value) ? JSON.stringify((value ?? []).toSorted()) : value;
}

/** Same state and equal values, lists compared item by item: nothing the channel uses changed. */
export function isDiscordConnectionUnchanged(before: ResolvedConnection, after: ResolvedConnection): boolean {
    const keys = [...Object.keys(before.values), ...Object.keys(after.values)];

    return before.state === after.state && keys.every((key) => usedValue(before.values, key) === usedValue(after.values, key));
}

/** Installs the instance's chat behind its channel without waiting: the stop of the previous one may take longer than a reload may. */
function swapDiscordChannel(input: DiscordInstanceInput): void {
    const {
        channel,
        container,
        instance,
    } = input;
    const { chat } = instance;

    channel.replace(chat?.channel).catch((error: unknown) => {
        // another change replaced it meanwhile: its own outcome counts
        if (instance.chat !== chat) {
            return;
        }

        container.resolve(AppToken.LOGGER).error('discord channel start failed', undefined, {
            connection: instance.name,
            ...(isChamviError(error) ? connectionErrorFields(error) : { reason: unexpectedError(error) }),
        });
        instance.chat = undefined;
        instance.connection = {
            ...instance.connection,
            wantsRetry: () => true,
            resolved: {
                ...instance.connection.resolved,
                state: 'incomplete',
                reason: `The channel could not be started: ${startFailureOf(error)}`,
            },
        };
        input.notify();
    });
}

/**
 * Lists the connection as `loaded` and, only when something the channel uses
 * changed or the bot gave up (`failed`: nothing in it reconnects, and what
 * Discord refused may have been repaired there), points the instance and its channel at the new chat: one
 * synchronous step, so nothing sees half of it.
 */
export function applyDiscordConnection(
    input: DiscordInstanceInput,
    row: StoredConnection | undefined,
    loaded: LoadedDiscordConnection,
): void {
    const { editable, instance } = input;
    const hasFailed = () => instance.chat?.status() === 'failed';
    const unchanged = !hasFailed() && isDiscordConnectionUnchanged(instance.connection.resolved, loaded.resolved);

    instance.connection = {
        ...declareConnection(instance.name, loaded.resolved, row, { editable, deletable: false }),
        // the shared provider's type closes over the first module's options: this one tests its own
        test: discordDefinitionOf(input.options).test,
        ...(editable && { reload: (signal: AbortSignal) => reloadDiscordInstance(input, signal) }),
        wantsRetry: hasFailed,
    };

    if (!unchanged) {
        // else the running chat stays and the one just built, which never connected, is dropped
        instance.chat = loaded.chat;
        swapDiscordChannel(input);
    }

    input.notify();
}

/**
 * How a reload lists a connection whose load failed with `error`, which would
 * have failed a start: `incomplete` with the reason, since `failed` says that
 * the stored secrets cannot be read, which it stays when they cannot.
 */
function refusedDiscordConnection(input: DiscordInstanceInput, row: StoredConnection | undefined, error: unknown): ResolvedConnection {
    const { name } = input.instance;
    const { fields, ...definition } = discordConnectionDefinition();
    const reason = error instanceof InvalidAgentDefinitionError ?
        error.message :
        `The connection could not be loaded: ${unexpectedError(error)}.`;

    input.container.resolve(AppToken.LOGGER).warn(`The Discord connection "${name}" is not used until it is repaired: ${reason}`);

    let resolved: ResolvedConnection;

    try {
        // nothing is required here: a gap beside env values, which resolving refuses, is what may have failed
        resolved = resolveStoredConnection({
            definition: { ...definition, fields: fields.map((field) => ({ ...field, required: false })) },
            name,
            readVariable: (variable) => envSecret(input.env, variable),
            preset: presetOf(input.options),
        }, row);
    } catch {
        // resolving is what failed: listed without values
        return emptyConnection(name, 'incomplete', reason);
    }

    return {
        ...resolved,
        missing: fields
            .filter((field) => field.required && resolved.sources[field.key]?.kind === 'unset')
            .map((field) => field.key),
        ...(resolved.state !== 'failed' && { state: 'incomplete', reason }),
    };
}

/**
 * Reads the stored row again and swaps the chat behind the same channel. A
 * refused value leaves the channel idle and the connection `incomplete`, and
 * so does anything else a start would fail with; only a failed read of the
 * store or the aborted `signal` rejects, changing nothing. It waits neither
 * for the previous client's end nor for the new one's login.
 */
export async function reloadDiscordInstance(input: DiscordInstanceInput, signal: AbortSignal): Promise<void> {
    const row = await readDiscordRow(input.container, input.instance.name, signal);

    signal.throwIfAborted();

    let loaded: LoadedDiscordConnection;

    try {
        loaded = loadDiscordInstance(input, row);
    } catch (error) {
        loaded = { resolved: refusedDiscordConnection(input, row, error) };
    }

    applyDiscordConnection(input, row, loaded);
}
