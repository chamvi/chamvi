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

/**
 * The variables `@chat-adapter/telegram` reads by itself that an instance's
 * name could make one of the module's (`TELEGRAM_<NAME>_TOKEN`); chamvi never reads them.
 */
export const TELEGRAM_ADAPTER_VARIABLES: readonly string[] = ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_WEBHOOK_SECRET_TOKEN'];

/** The form of a bot token, for the refusal of one that has another. */
export const TELEGRAM_TOKEN_FORM = 'a bot token as BotFather gives it (digits, a colon, then letters, digits, `_` or `-`)';

/** The longest class name of an error a connection's reason shows. */
export const ERROR_CLASS_MAX_LENGTH = 64;

/** The connection field each option a `createTelegramChat` refusal starts with stands for. */
export const TELEGRAM_OPTION_FIELDS: Readonly<Record<string, TelegramField>> = {
    token: 'token',
    'policy.users': 'users',
    'policy.chats': 'chats',
    'policy.requireMention': 'requireMention',
};
