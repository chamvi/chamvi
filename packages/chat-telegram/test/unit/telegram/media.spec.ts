/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { inspect } from 'node:util';
import { InvalidRunStateError } from '@chamvi/core';
import { ControllableClock } from '@chamvi/test-kit';
import { describe, expect, it } from 'vitest';
import { createTelegramApi } from '../../../src/telegram/api.ts';
import { TELEGRAM_API_URL, TELEGRAM_FILE_TIMEOUT_MS } from '../../../src/telegram/constants.ts';
import { downloadTelegramFile } from '../../../src/telegram/media.ts';
import { SENTINEL_TOKEN, createFakeBotApi, settle } from '../../utils/telegram.ts';
import type { FakeBotApi } from '../../utils/telegram.ts';

const PATH = 'voice/file_7.oga';
const BYTES = new Uint8Array([1, 2, 3, 4]);

function createDownload(input: {
    fake?: FakeBotApi;
    fetch?: typeof fetch;
    maxBytes?: number
} = {}) {
    const fake = input.fake ?? createFakeBotApi();
    const clock = new ControllableClock();
    const controller = new AbortController();
    const api = createTelegramApi({
        apiUrl: TELEGRAM_API_URL,
        token: async () => SENTINEL_TOKEN,
        fetch: input.fetch ?? fake.fetch,
    });

    return {
        fake,
        clock,
        controller,
        run: () => downloadTelegramFile(api, 'v1', {
            maxBytes: input.maxBytes ?? 1024,
            clock,
            signal: controller.signal,
        }),
    };
}

/** The rejection of a download, checked to hold neither the token, the path nor a URL. */
async function refusalOf(download: Promise<unknown>): Promise<Error> {
    const error = await download.then(() => undefined, (reason: unknown) => reason);

    expect(error).toBeInstanceOf(Error);
    expect(inspect(error, { depth: 8, showHidden: true })).not.toMatch(new RegExp(`${SENTINEL_TOKEN}|file_7|https?:`));

    return error as Error;
}

describe('downloadTelegramFile', () => {
    it('calls getFile, then downloads its path, and resolves the bytes', async () => {
        const { fake, run } = createDownload();

        fake.files.set('v1', {
            path: PATH,
            size: 4,
            bytes: BYTES,
        });

        const bytes = await run();

        expect(Buffer.isBuffer(bytes)).toBe(true);
        expect(new Uint8Array(bytes)).toEqual(BYTES);
        expect(fake.calls.map(({ method, payload }) => [method, payload])).toEqual([
            ['getFile', { file_id: 'v1' }],
            ['file', { path: PATH }],
        ]);
    });

    it('refuses a file whose reported size is above maxBytes before the download', async () => {
        const { fake, run } = createDownload();

        fake.files.set('v1', {
            path: PATH,
            size: 1025,
            bytes: BYTES,
        });
        expect(await refusalOf(run())).toMatchObject({ code: 'chat_request', message: 'The Telegram file is larger than 1024 bytes.' });
        expect(fake.calls.map((call) => call.method)).toEqual(['getFile']);
    });

    it('refuses an announced length above maxBytes without reading, and stops an unannounced one past it', async () => {
        for (const headers of [{ 'content-length': '5000000' }, undefined]) {
            const fake = createFakeBotApi();
            let pulled = 0;
            let isCancelled = false;

            fake.files.set('v1', { path: PATH, bytes: BYTES });

            const { run } = createDownload({
                fake,
                fetch: (async (input: string, init?: RequestInit) => (input.includes('/file/') ?
                    new Response(new ReadableStream({
                        pull(controller) {
                            pulled += 512;
                            controller.enqueue(new Uint8Array(512));
                        },
                        cancel() {
                            isCancelled = true;
                        },
                    }), headers ? { headers } : {}) :
                    fake.fetch(input, init))) as typeof fetch,
            });

            expect((await refusalOf(run())).message).toBe('The Telegram file is larger than 1024 bytes.');
            await settle();
            expect(isCancelled).toBe(true);
            expect(pulled).toBeLessThanOrEqual(headers ? 512 : 2048);
        }
    });

    it.each(['getFile', 'file'])('ends at TELEGRAM_FILE_TIMEOUT_MS when %s never answers, and aborts it', async (method) => {
        const {
            clock,
            fake,
            run,
        } = createDownload();

        fake.files.set('v1', { path: PATH, bytes: BYTES });
        fake.hang(method);

        const refused = refusalOf(run());

        await settle();
        clock.advance(TELEGRAM_FILE_TIMEOUT_MS);
        expect(await refused).toMatchObject({ code: 'chat_request', message: `The Telegram file did not arrive within ${TELEGRAM_FILE_TIMEOUT_MS}ms.` });
        expect(fake.callsOf(method)[0]?.signal?.aborted).toBe(true);
    });

    it('rejects with the reason of a stop', async () => {
        const {
            controller,
            fake,
            run,
        } = createDownload();
        const reason = new InvalidRunStateError('stopped');

        fake.hang('getFile');

        const download = run();

        controller.abort(reason);
        await expect(download).rejects.toBe(reason);
    });

    it('names the deadline only when it passed', async () => {
        const failing = { call: () => Promise.reject(new TypeError(`${SENTINEL_TOKEN} file_7`)), file: () => Promise.reject(new Error('unused')) };
        const error = await refusalOf(downloadTelegramFile(failing, 'v1', {
            maxBytes: 1024,
            clock: new ControllableClock(),
            signal: new AbortController().signal,
        }));

        expect(error).toMatchObject({ code: 'chat_request', message: 'The Telegram file could not be downloaded: an unexpected error.' });
    });

    it('reports every refusal with a fixed sentence', async () => {
        const missing = createDownload();

        // Telegram's description of an unknown file id is not repeated
        expect((await refusalOf(missing.run())).message).toBe('Telegram refused getFile with status 400.');

        const cases = [
            [{ bytes: BYTES }, 'Telegram answered getFile without a file path.'],
            [{
                path: PATH,
                bytes: BYTES,
                status: 404,
            }, 'Telegram answered file with status 404'],
            [{
                path: PATH,
                bytes: BYTES,
                redirect: 'https://elsewhere.example/file_7',
            }, 'The Telegram request file failed before an answer.'],
            // a local Bot API server
            [{ path: '/var/lib/file_7', bytes: BYTES }, 'The Telegram file path is not a relative path; nothing was sent.'],
        ] as const;

        for (const [file, message] of cases) {
            const { fake, run } = createDownload();

            fake.files.set('v1', file);
            expect((await refusalOf(run())).message).toBe(message);
        }
    });
});
