/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { envSecret } from '@chamvi/app';
import type { Env } from '@chamvi/app';
import { InvalidAgentDefinitionError, resolveConnection } from '@chamvi/core';
import type {
    ConnectionTypeDefinition,
    ConnectionValue,
    ConnectionValues,
    IConnectionHandle,
} from '@chamvi/core';
import type { ConnectionFieldSource, ConnectionStatus } from '@chamvi/core-kit';
import { isTelegramToken } from '../telegram/api.ts';
import { isTelegramChatId, isTelegramUserId } from '../telegram/policy.ts';
import type { TelegramConnectionStatus, TelegramPolicy } from '../telegram/types.ts';
import { TELEGRAM_CONNECTION_TYPE, TELEGRAM_TOKEN_FORM } from './constants.ts';
import type { TelegramField, TelegramModuleOptions } from './types.ts';

/** The variable suffix of each field. */
const SUFFIXES = {
    token: 'TOKEN',
    users: 'USERS',
    chats: 'CHATS',
    requireMention: 'REQUIRE_MENTION',
} as const satisfies Record<TelegramField, string>;

/** The env variable of `key`: `TELEGRAM_*`, a named instance `TELEGRAM_<NAME>_*` (upper-cased, `-` as `_`). */
export function variableOf(name: string, key: TelegramField): string {
    return name === TELEGRAM_CONNECTION_TYPE ?
        `TELEGRAM_${SUFFIXES[key]}` :
        `TELEGRAM_${name.toUpperCase().replaceAll('-', '_')}_${SUFFIXES[key]}`;
}

/**
 * The instance's variables as they read now, a `_FILE` one as its content:
 * a later load sees the same values, also after the file was rotated. One
 * whose option is given in code is not read. The token is trimmed, as the
 * content of a file often ends in a newline. One that is none is refused,
 * naming its variable: a save cannot repair a field env sets.
 */
export function snapshotTelegramEnv(
    env: Env,
    name: string,
    options: Pick<TelegramModuleOptions, 'token' | 'policy'>,
): Env {
    const preset = presetOf(options);
    const variables = (Object.keys(SUFFIXES) as TelegramField[])
        .filter((key) => !Object.hasOwn(preset, key))
        .map((key) => variableOf(name, key));
    const snapshot = Object.fromEntries(variables.map((variable) => [variable, envSecret(env, variable)]));
    const tokenVariable = variableOf(name, 'token');
    const token = snapshot[tokenVariable];

    if (token === undefined) {
        return snapshot;
    }

    const trimmed = token.trim();

    if (!isTelegramToken(trimmed)) {
        // envSecret() refuses both set, and an empty variable is unset
        throw new InvalidAgentDefinitionError(`${env[tokenVariable] ? tokenVariable : `${tokenVariable}_FILE`} must hold ${TELEGRAM_TOKEN_FORM}.`);
    }

    return { ...snapshot, [tokenVariable]: trimmed };
}

/** What the factory took from code, which wins over everything; a given policy fixes all its fields. */
export function presetOf(
    options: Pick<TelegramModuleOptions, 'token' | 'policy'>,
): Record<string, { value: ConnectionValue; source: ConnectionFieldSource }> {
    const { token, policy } = options;
    const entries: [string, ConnectionValue | undefined][] = [['token', token?.trim()]];

    if (policy) {
        entries.push(
            ['users', policy.users],
            ['chats', policy.chats ?? []],
            ['requireMention', policy.requireMention ?? true],
        );
    }

    const source: ConnectionFieldSource = { kind: 'code' };

    return Object.fromEntries(entries
        .filter((entry): entry is [string, ConnectionValue] => entry[1] !== undefined)
        .map(([key, value]) => [key, { value, source }]));
}

/**
 * Refuses a malformed variable at the factory, naming it and never its value:
 * booleans and lists through the field coercion, every list item an id of its
 * kind. A missing variable is `setup`'s to decide; the token is not read here.
 */
export function assertEnvFormat(
    definition: ConnectionTypeDefinition,
    name: string,
    env: Env,
    preset: ReturnType<typeof presetOf>,
): void {
    const fields = definition.fields.filter((field) => field.kind !== 'secret');
    const { values, sources } = resolveConnection({
        definition: { ...definition, fields: fields.map((field) => ({ ...field, required: false })) },
        name,
        readVariable: (variable) => envSecret(env, variable),
        preset,
    });

    for (const field of fields) {
        const source = sources[field.key];

        if (field.kind !== 'list' || source?.kind !== 'env') {
            continue;
        }

        const isChats = field.key === 'chats';
        const isValid = isChats ? isTelegramChatId : isTelegramUserId;

        const malformed = (values[field.key] as string[]).some((id) => !isValid(id));

        if (malformed) {
            throw new InvalidAgentDefinitionError(`${source.variable} must be a comma-separated list of ${isChats ?
                'Telegram group ids (negative numbers)' :
                'Telegram user ids (digits)'}.`);
        }
    }
}

/** The policy of resolved values; nobody is allowed without `users`. */
export function policyOf(values: ConnectionValues): TelegramPolicy {
    return {
        users: (values.users ?? []) as readonly string[],
        chats: (values.chats ?? []) as readonly string[],
        ...(values.requireMention !== undefined && { requireMention: values.requireMention as boolean }),
    };
}

/** The kit's word for each status of the poll that has another one there. */
const HANDLE_STATUSES: Partial<Record<TelegramConnectionStatus, ConnectionStatus>> = {
    stopped: 'disconnected',
    'held-elsewhere': 'held_elsewhere',
};

/** The connection handle of one bot: the status of its poll, nothing to show and no reset. */
export function createTelegramHandle(input: {
    name: string;
    status: () => TelegramConnectionStatus;
    onError: (error: unknown) => void;
}): IConnectionHandle & { notify(): void } {
    const listeners = new Set<() => void>();

    return {
        name: input.name,
        type: TELEGRAM_CONNECTION_TYPE,
        status() {
            const status = input.status();

            return HANDLE_STATUSES[status] ?? status as ConnectionStatus;
        },
        widgets: () => [],
        subscribe(listener) {
            listeners.add(listener);

            return () => {
                listeners.delete(listener);
            };
        },
        actions: {},
        notify() {
            for (const listener of [...listeners]) {
                try {
                    listener();
                } catch (error) {
                    input.onError(error);
                }
            }
        },
    };
}
