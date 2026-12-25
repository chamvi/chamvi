/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { isObject } from 'smob';
import { ValidationError } from '@chamvi/errors';
import { TelegramRequestError } from '../errors/index.ts';
import { TELEGRAM_FILE_TIMEOUT_MS } from './constants.ts';
import { withTelegramDeadline } from './helpers.ts';
import type { ITelegramApi, TelegramDownloadOptions } from './types.ts';

const FILE_INFO_METHOD = 'getFile';

function telegramFileError(message: string): TelegramRequestError {
    return new TelegramRequestError({ message, method: FILE_INFO_METHOD });
}

/** getFile; a refusal names its status only, as Telegram's description could echo the file. */
async function readTelegramFileInfo(api: Pick<ITelegramApi, 'call'>, fileId: string, signal: AbortSignal): Promise<{ path: string; size: unknown }> {
    let info: unknown;

    try {
        info = await api.call<unknown>(FILE_INFO_METHOD, { file_id: fileId }, signal);
    } catch (error) {
        if (error instanceof TelegramRequestError && error.status !== undefined) {
            throw telegramFileError(`Telegram refused getFile with status ${error.status}.`);
        }

        throw error;
    }

    if (!isObject(info) || typeof info.file_path !== 'string') {
        throw telegramFileError('Telegram answered getFile without a file path.');
    }

    return { path: info.file_path, size: info.file_size };
}

/**
 * The bytes of a file: getFile, then the download, together bounded by
 * TELEGRAM_FILE_TIMEOUT_MS on the clock and by `signal`. A file above
 * `maxBytes` is refused by its reported size, by the announced length, and
 * when reading passes it. A failure is a fixed sentence without the path, the
 * URL (it holds the token) or the file id. A local Bot API server answers an
 * absolute path, which is refused.
 */
export async function downloadTelegramFile(api: Pick<ITelegramApi, 'call' | 'file'>, fileId: string, options: TelegramDownloadOptions): Promise<Buffer> {
    const {
        clock,
        maxBytes,
        signal,
    } = options;
    const isTooLarge = (size: unknown) => typeof size === 'number' && size > maxBytes;
    let deadline: AbortSignal | undefined;
    const tooLarge = () => telegramFileError(`The Telegram file is larger than ${maxBytes} bytes.`);

    try {
        return await withTelegramDeadline(clock, signal, TELEGRAM_FILE_TIMEOUT_MS, async (bounded) => {
            deadline = bounded;

            const { path, size } = await readTelegramFileInfo(api, fileId, bounded);

            if (isTooLarge(size)) {
                throw tooLarge();
            }

            const file = await api.file(path, bounded);

            if (isTooLarge(file.size)) {
                file.cancel();

                throw tooLarge();
            }

            const bytes = await file.read({ maxBytes, signal: bounded });

            return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        });
    } catch (error) {
        signal.throwIfAborted();

        if (error instanceof TelegramRequestError || error instanceof ValidationError) {
            throw error;
        }

        throw telegramFileError((deadline as AbortSignal | undefined)?.aborted ?
            `The Telegram file did not arrive within ${TELEGRAM_FILE_TIMEOUT_MS}ms.` :
            'The Telegram file could not be downloaded: an unexpected error.');
    }
}
