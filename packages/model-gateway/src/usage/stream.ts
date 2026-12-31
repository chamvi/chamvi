/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { UsageReader } from './module.ts';

/**
 * `body` unchanged, `reader` reading along. `settle` (called more than once,
 * so memoized by the caller) is awaited before the bytes that end the answer
 * are passed on: a client that has them can rely on the count.
 */
export function meterStream(
    body: ReadableStream<Uint8Array>,
    reader: UsageReader,
    settle: () => Promise<void>,
): ReadableStream<Uint8Array> {
    const source = body.getReader();

    return new ReadableStream<Uint8Array>({
        pull: async (controller) => {
            let chunk: Awaited<ReturnType<typeof source.read>>;

            try {
                chunk = await source.read();
            } catch {
                await settle();
                // the cause names the upstream
                controller.error(new Error('The model provider ended the answer early.'));

                return;
            }

            if (chunk.done) {
                await settle();
                controller.close();

                return;
            }

            reader.push(chunk.value);

            if (reader.isFinal) {
                await settle();
            }

            controller.enqueue(chunk.value);
        },
        cancel: async () => {
            await Promise.all([source.cancel().catch(() => undefined), settle()]);
        },
    });
}
