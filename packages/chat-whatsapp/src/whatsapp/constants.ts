/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

/** The adapter's name: thread ids are `whatsapp:<jid>`. */
export const WHATSAPP_ADAPTER_NAME = 'whatsapp';

/**
 * Reconnect after an unexpected close: attempt n (0-based) waits
 * `min(maxMs, initialMs * factor^n)`, scaled by a random factor in
 * `1 ± jitter` and capped at `maxMs`; after `maxAttempts` failed attempts in
 * a row (an open resets the count) it goes on every `slowMs` (± jitter),
 * without an end. A failing session store is given up after `maxAttempts`.
 */
export const WHATSAPP_RECONNECT = Object.freeze({
    initialMs: 2000,
    factor: 1.8,
    maxMs: 30_000,
    jitter: 0.25,
    maxAttempts: 12,
    slowMs: 300_000,
});

/**
 * Each of stop's two bounds: ending the socket, then the pending auth writes
 * and the flush (past the latter the lease stays fenced).
 */
export const WHATSAPP_SHUTDOWN_TIMEOUT_MS = 30_000;

/**
 * The bound of one WhatsApp Web version lookup before a socket; past it the
 * socket uses Baileys' built-in version.
 */
export const WHATSAPP_VERSION_LOOKUP_TIMEOUT_MS = 5000;

/** Auth persistence failed or did not finish in time (the lease stays fenced). */
export const WHATSAPP_AUTH_ERROR_CODE = 'whatsapp_auth';

/** The connection is down for longer: the fast reconnects failed, another client replaced the session, or the session store kept failing. */
export const WHATSAPP_CONNECTION_ERROR_CODE = 'whatsapp_connection';

/** WhatsApp logged the device out: it needs pairing again, nothing reconnects. */
export const WHATSAPP_LOGGED_OUT_ERROR_CODE = 'whatsapp_logged_out';

/** The prefix of the message ids chamvi derives (Baileys' own ids start so too). */
export const MESSAGE_ID_PREFIX = '3EB0';

/** Drops everything: Baileys' own log lines would otherwise carry pairing material and session details. */
export const SILENT_LOGGER = {
    level: 'silent',
    child: () => SILENT_LOGGER,
    trace: () => undefined,
    debug: () => undefined,
    info: () => undefined,
    warn: () => undefined,
    error: () => undefined,
};
