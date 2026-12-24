/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

export type TelegramRequestErrorOptions = {
    /** A fixed sentence plus Telegram's status, code and redacted description: never a URL or a fetch error's text. */
    message: string;
    /** Default `chat_request`; `telegram_auth` when no token could be read. */
    code?: string;
    /** The Bot API method, or `file` for a download. */
    method: string;
    status?: number;
    retryAfterSeconds?: number;
    migratedTo?: string;
};
