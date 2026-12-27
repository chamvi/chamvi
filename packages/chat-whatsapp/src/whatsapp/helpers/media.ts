/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { CHAT_REQUEST_ERROR_CODE } from '@chamvi/chat';
import { ChamviError } from '@chamvi/errors';
import { downloadMediaMessage } from 'baileys';
import type { WAMessage } from 'baileys';
import { isObject } from 'smob';
import { SILENT_LOGGER } from '../constants.ts';
import type { WhatsAppMediaDownloadOptions, WhatsAppSocket } from '../types.ts';

/** The status a download failure carries, if any (Baileys refuses a url, a redirect or a MAC with 400). */
function statusOfMediaError(error: unknown): number | undefined {
    return isObject(error) && isObject(error.output) && typeof error.output.statusCode === 'number' ?
        error.output.statusCode :
        undefined;
}

/**
 * A failed media download naming only the status: the media URL and the
 * message (media key included), which Baileys' errors carry, never reach the
 * error.
 */
export function whatsAppMediaError(error: unknown): ChamviError {
    const status = statusOfMediaError(error);

    return new ChamviError({
        code: CHAT_REQUEST_ERROR_CODE,
        message: `Downloading the WhatsApp media failed${status === undefined ? '' : ` (status ${status})`}.`,
    });
}

/**
 * Downloads a media message's bytes (default of
 * `WhatsAppChatOptions.downloadMedia`) through Baileys' stream mode, bounded
 * to `maxBytes + 1` plaintext bytes (`fileLength` is the sender's claim).
 * Baileys fetches from WhatsApp media hosts only (redirects included),
 * renews an expired link once through the socket's `updateMediaMessage`,
 * when it has one, and ends the stream with an error unless the MAC matches:
 * bytes are returned only after a clean end, or cut above `maxBytes`, which
 * the channel's size check refuses. The fetch is aborted on every exit.
 * Nothing is logged; a failure is whatsAppMediaError().
 */
export async function downloadWhatsAppMedia(
    message: WAMessage,
    socket: WhatsAppSocket,
    options: WhatsAppMediaDownloadOptions,
): Promise<Uint8Array> {
    const controller = new AbortController();

    try {
        const stream = await downloadMediaMessage(
            message,
            'stream',
            { options: { signal: controller.signal } },
            socket.updateMediaMessage && {
                logger: SILENT_LOGGER,
                reuploadRequest: (expired) => socket.updateMediaMessage!(expired),
            },
        );
        const chunks: Uint8Array[] = [];
        let total = 0;

        // leaving the loop early destroys the stream
        for await (const chunk of stream as AsyncIterable<Uint8Array>) {
            chunks.push(chunk);
            total += chunk.byteLength;

            if (total > options.maxBytes) {
                break;
            }
        }

        return Buffer.concat(chunks).subarray(0, options.maxBytes + 1);
    } catch (error) {
        throw whatsAppMediaError(error);
    } finally {
        controller.abort();
    }
}
