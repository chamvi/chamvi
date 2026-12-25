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

/** The connection waits or failed: Telegram out of reach, a conflict, a rate limit, the offset or the lock unavailable, a hand-over given up. */
export const TELEGRAM_CONNECTION_ERROR_CODE = 'telegram_connection';

/** The `timeout` of a long poll. */
export const TELEGRAM_POLL_TIMEOUT_SECONDS = 30;

/** The most updates one poll takes, Telegram's maximum. */
export const TELEGRAM_POLL_LIMIT = 100;

/** The bound on a getUpdates call: the long poll plus 10 s. */
export const TELEGRAM_POLL_DEADLINE_MS = 40_000;

/** An empty answer that came sooner is followed by the next poll only this long after the last one began. */
export const TELEGRAM_POLL_INTERVAL_MIN_MS = 1000;

/** The bound on every other call, on a read or write of the offset and on an acquire of the lock. */
export const TELEGRAM_REQUEST_TIMEOUT_MS = 30_000;

/** The longest wait a `retry_after` gets: an unbounded one could exceed what a timer holds, which fires at once. */
export const TELEGRAM_RETRY_AFTER_MAX_MS = 3_600_000;

/**
 * Retry after a failed call: attempt n (0-based) waits
 * `min(maxMs, initialMs * factor^n)`, scaled by a random factor in
 * `1 ± jitter` and capped at `maxMs`, without an end: a bot comes back by
 * itself after an outage of any length. An answered call resets it.
 */
export const TELEGRAM_RECONNECT = Object.freeze({
    initialMs: 2000,
    factor: 1.8,
    maxMs: 30_000,
    jitter: 0.25,
});

/**
 * The backstop on handing one batch over; past it the batch is given up and
 * comes again. One accept takes about a minute at most (a voice message:
 * CHAT_VOICE_TIMEOUT_MS of @chamvi/chat, 60 s, plus intake's retries), but the
 * messages of one chat go one after another, so it leaves room for several.
 */
export const TELEGRAM_HAND_OVER_TIMEOUT_MS = 600_000;

/**
 * How long one message may take to be accepted before it is passed. With the
 * read and the write of its mark (TELEGRAM_REQUEST_TIMEOUT_MS each) it stays
 * below TELEGRAM_HAND_OVER_TIMEOUT_MS, so each hand-over gets further.
 */
export const TELEGRAM_ACCEPT_TIMEOUT_MS = 300_000;

/**
 * The longest `voice.timeoutMs`: a transcription that outlasted the accept
 * would be passed unfinished. The rest of the accept is for the notice or the
 * reading of an answer, and the retries of the intake.
 */
export const TELEGRAM_VOICE_TIMEOUT_MAX_MS = 180_000;

/**
 * Voice notes accepted at once, the channel's own limit in @chamvi/chat: a
 * further one waits here, where its accept is not timed yet.
 */
export const TELEGRAM_VOICE_CONCURRENCY = 2;

/** The largest file the Bot API lets a bot download: "up to 20MB" (getFile in its documentation). */
export const TELEGRAM_FILE_MAX_BYTES = 20 * 1024 * 1024;

/** The bound on getFile and the download together. */
export const TELEGRAM_FILE_TIMEOUT_MS = 30_000;

/** The MIME type of a voice note that names none: Telegram records them as OGG with Opus. */
export const TELEGRAM_VOICE_MEDIA_TYPE = 'audio/ogg';

/** The Chat state key of an accepted update: this prefix, the bot id, a colon and the update id. */
export const TELEGRAM_ACCEPTED_KEY_PREFIX = 'chamvi:telegram:accepted:';

/** Telegram keeps an unconfirmed update for at most 24 hours. */
export const TELEGRAM_ACCEPTED_TTL_MS = 48 * 3_600_000;

/**
 * The bound on what ignores its abort: when the channel stops, and before a
 * batch is handed over again. With TELEGRAM_RELEASE_TIMEOUT_MS it stays below
 * CHAT_STOP_TIMEOUT_MS of @chamvi/chat (30 s), the bound around a stop.
 */
export const TELEGRAM_SHUTDOWN_TIMEOUT_MS = 20_000;

/** How long a stop that reached TELEGRAM_SHUTDOWN_TIMEOUT_MS still waits for the release of the lock. */
export const TELEGRAM_RELEASE_TIMEOUT_MS = 5000;

/** The Chat state key of a bot's offset: this prefix and the bot id. 0: started, no update received yet; absent: never started. */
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

/**
 * The longest text of one message: "1-4096 characters after entities parsing"
 * (sendMessage in the Bot API documentation). chamvi counts UTF-16 units.
 * (verify) The documentation does not say what a character is; as UTF-16 units
 * are never fewer than code points, the count is only stricter in that case.
 */
export const TELEGRAM_TEXT_MAX_CHARS = 4096;
