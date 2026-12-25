/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { untilTelegramAborted } from './helpers.ts';

/**
 * The bytes of a body, or undefined once it holds more than `maxBytes`. It is
 * cancelled on every early exit, and an abort rejects at once with the
 * signal's reason, also for a body that ignores it. A body's own error may
 * name the request URL: the caller replaces it.
 */
export async function readTelegramBody(
    body: ReadableStream<Uint8Array> | null,
    maxBytes: number,
    signal: AbortSignal,
): Promise<Uint8Array | undefined> {
    if (!body) {
        signal.throwIfAborted();

        return new Uint8Array();
    }

    const reader = body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    let isDone = false;

    try {
        for (;;) {
            const { done, value } = await untilTelegramAborted(reader.read(), signal);

            if (done) {
                isDone = true;

                return new Uint8Array(Buffer.concat(chunks, size));
            }

            size += value.byteLength;

            if (size > maxBytes) {
                return undefined;
            }

            chunks.push(value);
        }
    } finally {
        if (!isDone) {
            // not awaited: a cancel may stay pending
            reader.cancel().catch(() => undefined);
        }
    }
}
