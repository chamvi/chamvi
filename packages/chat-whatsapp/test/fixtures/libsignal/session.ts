/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

// A module under a `libsignal` path segment that logs a session as libsignal
// 6 did (`Closing session:`, `Opening session:`): the frame the console guard
// drops, now that the libsignal Baileys loads writes nothing to the console.

/* eslint-disable no-console */
export function logSessionChanges(session: unknown): void {
    console.info('Closing session:', session);
    console.warn('Session already closed', session);
    console.info('Opening session:', session);
    console.warn('Session already open');
}
