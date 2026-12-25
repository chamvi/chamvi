/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { TelegramField } from './types.ts';

/** The prefix of a Telegram module's id: `chamvi:telegram:<name>`. */
export const TELEGRAM_MODULE_NAME = 'chamvi:telegram';

/** The connection type of Telegram bots, by their token (single instance: a second bot is a second module). Another kind of login is another type. */
export const TELEGRAM_CONNECTION_TYPE = 'telegram';

/** The longest class name of an error a connection's reason shows. */
export const ERROR_CLASS_MAX_LENGTH = 64;

/** The connection field each option a `createTelegramChat` refusal starts with stands for. */
export const TELEGRAM_OPTION_FIELDS: Readonly<Record<string, TelegramField>> = {
    token: 'token',
    'policy.users': 'users',
    'policy.chats': 'chats',
    'policy.requireMention': 'requireMention',
};
