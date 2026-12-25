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

/**
 * The most bytes of a JSON answer that are read. Telegram's server cuts a
 * getUpdates answer at 4 MiB (tdlib/telegram-bot-api, Client::JsonUpdates);
 * a cap below that would refuse the same batch forever.
 */
export const TELEGRAM_ANSWER_MAX_BYTES = 8 * 1024 * 1024;

/** The connection failed or waits: a conflict, a rate limit, retries exhausted, the offset or the lock unavailable. */
export const TELEGRAM_CONNECTION_ERROR_CODE = 'telegram_connection';

/** The `timeout` of a long poll. */
export const TELEGRAM_POLL_TIMEOUT_SECONDS = 30;

/** The most updates one poll takes, Telegram's maximum. */
export const TELEGRAM_POLL_LIMIT = 100;

/** The bound on a getUpdates call: the long poll plus 10 s. */
export const TELEGRAM_POLL_DEADLINE_MS = 40_000;

/** An empty answer that came sooner is followed by the next poll only this long after the last one began. */
export const TELEGRAM_POLL_INTERVAL_MIN_MS = 1000;

/** The bound on every other call, and on a read or write of the offset. */
export const TELEGRAM_REQUEST_TIMEOUT_MS = 30_000;

/** The longest wait a `retry_after` gets: an unbounded one could exceed what a timer holds, which fires at once. */
export const TELEGRAM_RETRY_AFTER_MAX_MS = 3_600_000;

/**
 * Retry after a failed call: attempt n (0-based) waits
 * `min(maxMs, initialMs * factor^n)`, scaled by a random factor in
 * `1 ± jitter` and capped at `maxMs`; after `maxAttempts` failures in a row
 * the connection stays failed. A conflict (409) and a rate limit (429) are
 * retried without that end.
 */
export const TELEGRAM_RECONNECT = Object.freeze({
    initialMs: 2000,
    factor: 1.8,
    maxMs: 30_000,
    jitter: 0.25,
    maxAttempts: 12,
});

/** The bound on ending the poll when the channel stops. */
export const TELEGRAM_SHUTDOWN_TIMEOUT_MS = 30_000;

/** The Chat state key of a bot's offset: this prefix and the bot id. */
export const TELEGRAM_OFFSET_KEY_PREFIX = 'chamvi:telegram:offset:';

/**
 * The statuses of a refused bot token: 401 for an unknown, revoked or
 * malformed one (tdlib/telegram-bot-api, ClientManager::send). (verify) The
 * hosted API is said to answer 404 for a malformed one; the documentation
 * names neither.
 */
export const TELEGRAM_TOKEN_REFUSED_STATUSES: readonly (number | undefined)[] = [401, 404];

/** The store lock of a bot's poll: this prefix and the bot id, as Telegram takes one getUpdates consumer per bot. */
export const TELEGRAM_POLL_LOCK_PREFIX = 'telegram-poll:';

/** A holder that died blocks the next one for at most this long; renewed every third of it. */
export const TELEGRAM_POLL_LOCK_TTL_MS = 90_000;

/** The wait before a refused or failed acquire is tried again, scaled by the jitter of TELEGRAM_RECONNECT; no end. */
export const TELEGRAM_POLL_LOCK_RETRY_MS = 10_000;
