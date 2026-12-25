/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type {
    ConnectionField,
    ConnectionTypeDefinition,
    ResolvedConnection,
} from '@chamvi/core';
import { verifyTelegramToken } from '../telegram/verify.ts';
import { TELEGRAM_CONNECTION_TYPE, TELEGRAM_OPTION_FIELDS } from './constants.ts';
import { variableOf } from './helpers.ts';
import type { TelegramField } from './types.ts';

function fieldOf(key: TelegramField, field: Omit<ConnectionField, 'key' | 'env'>): ConnectionField {
    return {
        key,
        ...field,
        env: (connection) => variableOf(connection, key),
    };
}

/** The connection type of a Telegram bot: one per module, its name the module's. */
export function telegramConnectionDefinition(options: { apiUrl?: string; fetch?: typeof fetch } = {}): ConnectionTypeDefinition {
    return {
        type: TELEGRAM_CONNECTION_TYPE,
        label: 'Telegram bot',
        multiple: false,
        fields: [
            fieldOf('token', {
                label: 'Bot token',
                kind: 'secret',
                required: true,
            }),
            fieldOf('users', {
                label: 'Users',
                kind: 'list',
                description: 'User ids that may start runs, in a private chat and in the chats.',
            }),
            fieldOf('chats', {
                label: 'Chats',
                kind: 'list',
                description: 'Group ids (negative numbers) whose messages may start runs; empty: private chats only.',
            }),
            fieldOf('requireMention', {
                label: 'Require mention',
                kind: 'boolean',
                description: 'A group message must mention the bot or reply to it. Default true.',
            }),
        ],
        // saved values only, a stored token as it was typed
        test: (values, signal) => verifyTelegramToken((values.token as string).trim(), { signal, ...options }),
    };
}

/** The field a `createTelegramChat` refusal names (`createTelegramChat: policy.users[0] must ...`), when it names one. */
export function refusedField(message: string): TelegramField | undefined {
    const option = /^createTelegramChat: ([\w.]+)[\s[]/.exec(message)?.[1];

    return option !== undefined && Object.hasOwn(TELEGRAM_OPTION_FIELDS, option) ? TELEGRAM_OPTION_FIELDS[option] : undefined;
}

/** Whether the store holds every required field: a connection made in the dashboard, not by the deployment. */
export function isStoreMade(definition: ConnectionTypeDefinition, resolved: ResolvedConnection): boolean {
    return definition.fields.every((field) => !field.required || resolved.sources[field.key]?.kind === 'store');
}
