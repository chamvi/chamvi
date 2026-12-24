/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

/** The adapter's name: thread ids are `telegram:<chat id>[:<topic>]`. */
export const TELEGRAM_ADAPTER_NAME = 'telegram';

/** The Bot API base every request goes to unless `apiUrl` overrides it. */
export const TELEGRAM_API_URL = 'https://api.telegram.org';

/** The bot token was refused, empty, or its provider failed: nothing retries. */
export const TELEGRAM_AUTH_ERROR_CODE = 'telegram_auth';
