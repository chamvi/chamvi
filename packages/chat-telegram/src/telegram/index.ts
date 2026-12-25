/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

export {
    TELEGRAM_ADAPTER_NAME,
    TELEGRAM_API_URL,
    TELEGRAM_AUTH_ERROR_CODE,
    TELEGRAM_CONNECTION_ERROR_CODE,
    TELEGRAM_FILE_MAX_BYTES,
    TELEGRAM_POLL_LOCK_PREFIX,
    TELEGRAM_POLL_LOCK_TTL_MS,
    TELEGRAM_RECONNECT,
    TELEGRAM_SHUTDOWN_TIMEOUT_MS,
    TELEGRAM_TEXT_MAX_CHARS,
} from './constants.ts';
export { createTelegramChat } from './module.ts';
export type {
    TelegramChatOptions,
    TelegramChatSetup,
    TelegramConnectionStatus,
    TelegramIdentity,
    TelegramPolicy,
    TelegramPollLock,
} from './types.ts';
