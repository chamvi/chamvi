/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { inspect } from 'node:util';
import { describe, expect, it } from 'vitest';
import { CHAT_REQUEST_ERROR_CODE } from '@chamvi/chat';
import { TELEGRAM_API_URL, TELEGRAM_AUTH_ERROR_CODE } from '@chamvi/chat-telegram';
import { ValidationError } from '@chamvi/errors';
import { TelegramRequestError } from '../../../src/errors/index.ts';
import { createTelegramApi } from '../../../src/telegram/api.ts';
import { TELEGRAM_ANSWER_MAX_BYTES } from '../../../src/telegram/constants.ts';
import type { ITelegramApi, TelegramApiOptions } from '../../../src/telegram/types.ts';
import { BOT, SENTINEL_TOKEN, createFakeBotApi } from '../../utils/telegram.ts';
import type { FakeBotApi } from '../../utils/telegram.ts';

function createFixture(patch: Partial<TelegramApiOptions> = {}): {
    api: ITelegramApi;
    fake: FakeBotApi;
    signal: AbortSignal
} {
    const fake = createFakeBotApi();
    const api = createTelegramApi({
        apiUrl: TELEGRAM_API_URL,
        token: async () => SENTINEL_TOKEN,
        fetch: fake.fetch,
        ...patch,
    });

    return {
        api,
        fake,
        signal: new AbortController().signal,
    };
}

async function failureOf(work: Promise<unknown>): Promise<TelegramRequestError> {
    const error: unknown = await work.then(() => undefined, (reason: unknown) => reason);

    expect(error).toBeInstanceOf(TelegramRequestError);

    return error as TelegramRequestError;
}

/** A body of 64 MiB, far above every cap, that counts what was pulled; bounded so a reader without a cap ends. */
function createLargeBody(chunkBytes: number): {
    body: ReadableStream<Uint8Array>;
    pulled: () => number;
    cancelled: () => boolean
} {
    let pulled = 0;
    let cancelled = false;

    return {
        body: new ReadableStream<Uint8Array>({
            pull(controller) {
                if (pulled >= 64 * 1024 * 1024) {
                    controller.close();

                    return;
                }

                pulled += chunkBytes;
                controller.enqueue(new Uint8Array(chunkBytes));
            },
            cancel() {
                cancelled = true;
            },
        }),
        pulled: () => pulled,
        cancelled: () => cancelled,
    };
}

/** Everything a log could print of an error: its fields, message, stack and cause. */
function printed(error: unknown): string {
    return `${JSON.stringify(error)}${inspect(error, { depth: 10, showHidden: true })}${String((error as Error).stack)}`;
}

describe('createTelegramApi call()', () => {
    it('posts JSON to {apiUrl}/bot<token>/<method> and resolves result', async () => {
        const requests: { url: string; init: RequestInit | undefined }[] = [];
        const fake = createFakeBotApi();
        const { api, signal } = createFixture({
            apiUrl: 'https://bots.example/base/',
            fetch: ((url: string, init?: RequestInit) => {
                requests.push({ url, init });

                return fake.fetch(url, init);
            }) as typeof fetch,
        });

        await expect(api.call('getMe', undefined, signal)).resolves.toEqual(BOT);
        await api.call('sendMessage', { chat_id: 111, text: 'hi' }, signal);

        expect(requests[0]!.url).toBe(`https://bots.example/base/bot${SENTINEL_TOKEN}/getMe`);
        expect(requests[0]!.init).toMatchObject({
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            // a followed redirect would hand the request to another host
            redirect: 'error',
            signal,
        });
        expect(fake.calls[0]).toMatchObject({
            method: 'getMe',
            token: SENTINEL_TOKEN,
            payload: {},
        });
        expect(fake.sent).toEqual([{ chat_id: 111, text: 'hi' }]);
    });

    it('reads the token per call', async () => {
        const tokens = [SENTINEL_TOKEN, '123456:SENTINEL-rotated'];
        const {
            api,
            fake,
            signal,
        } = createFixture({ token: async () => tokens.shift()! });

        await api.call('getMe', undefined, signal);
        await failureOf(api.call('getMe', undefined, signal));

        expect(fake.calls.map((call) => call.token)).toEqual([SENTINEL_TOKEN, '123456:SENTINEL-rotated']);
    });

    it('reports status, error_code and the description of a refusal, cut to 200 characters', async () => {
        const {
            api,
            fake,
            signal,
        } = createFixture();

        fake.fail('getMe', 400, { description: 'Bad Request: chat not found' });
        fake.fail('getMe', 400, { description: 'x'.repeat(300) });

        const short = await failureOf(api.call('getMe', undefined, signal));

        expect(short.message).toBe('Telegram answered getMe with status 400 (code 400): Bad Request: chat not found');
        expect(short).toMatchObject({
            code: CHAT_REQUEST_ERROR_CODE,
            method: 'getMe',
            status: 400,
        });

        const long = await failureOf(api.call('getMe', undefined, signal));

        expect(long.message).toBe(`Telegram answered getMe with status 400 (code 400): ${'x'.repeat(200)}…`);
    });

    it.each([
        ['an answer that is not JSON', () => new Response('<html>', { status: 502 }), 502],
        ['a 200 that is not JSON', () => new Response('<html>'), 200],
        ['a 200 without ok', () => Response.json({}), 200],
        ['a 200 that is no object', () => Response.json(null), 200],
    ])('reports %s by its status alone', async (_name, answer, status) => {
        const { api, signal } = createFixture({ fetch: async () => answer() });
        const error = await failureOf(api.call('getMe', undefined, signal));

        expect(error.message).toBe(`Telegram answered getMe with status ${status}`);
        expect(error.status).toBe(status);
    });

    it('carries retry_after and migrate_to_chat_id of the answer', async () => {
        const {
            api,
            fake,
            signal,
        } = createFixture();

        fake.fail('sendMessage', 429, { parameters: { retry_after: 7 } });
        fake.fail('sendMessage', 400, { parameters: { migrate_to_chat_id: -1009876543210 } });
        fake.fail('sendMessage', 429, { parameters: { retry_after: 'soon', migrate_to_chat_id: 1.5 } });

        const limited = await failureOf(api.call('sendMessage', {}, signal));

        expect(limited).toMatchObject({
            status: 429,
            retryAfterSeconds: 7,
            migratedTo: undefined,
        });

        const migrated = await failureOf(api.call('sendMessage', {}, signal));

        expect(migrated).toMatchObject({
            status: 400,
            retryAfterSeconds: undefined,
            migratedTo: '-1009876543210',
        });

        const malformed = await failureOf(api.call('sendMessage', {}, signal));

        expect(malformed).toMatchObject({ retryAfterSeconds: undefined, migratedTo: undefined });
    });

    it('never repeats the token: not from a description that echoes it, a network error whose text is the URL, or a provider that throws it', async () => {
        const {
            api,
            fake,
            signal,
        } = createFixture();

        fake.fail('getMe', 400, { description: `no bot${SENTINEL_TOKEN}/getMe or ${encodeURIComponent(SENTINEL_TOKEN)}` });
        // the cut must not leave the first half of a token behind
        fake.fail('getMe', 400, { description: `${'x'.repeat(190)}${SENTINEL_TOKEN}` });
        fake.drop('getMe');

        const echoed = await failureOf(api.call('getMe', undefined, signal));
        const cut = await failureOf(api.call('getMe', undefined, signal));
        const dropped = await failureOf(api.call('getMe', undefined, signal));
        const thrown = await failureOf(createFixture({ token: () => Promise.reject(new Error(`vault: ${SENTINEL_TOKEN}`)) }).api.call('getMe', undefined, signal));

        expect(echoed.message).toBe('Telegram answered getMe with status 400 (code 400): no bot[redacted]/getMe or [redacted]');
        expect(dropped.message).toBe('The Telegram request getMe failed before an answer.');
        expect(dropped.status).toBeUndefined();
        expect(thrown.message).toBe('The Telegram bot token provider failed; nothing was sent.');

        for (const error of [echoed, cut, dropped, thrown]) {
            expect(printed(error)).not.toContain('SENTINEL');
            expect(printed(error)).not.toContain('api.telegram.org');
            expect(error.cause).toBeUndefined();
        }
    });

    it.each([
        'SENTINEL',
        ':SENTINEL',
        '123456:',
        '123456:SENTINEL/../../x',
        '123456:SENTINEL?x=1',
        '123456:SENTINEL#x',
        '123456:SENTINEL\n',
        ' 123456:SENTINEL',
        'https://evil.invalid/123456:SENTINEL',
    ])('refuses a token that is not <digits>:<letters, digits, _ or -> before any request, without a part of it: %j', async (token) => {
        const {
            api,
            fake,
            signal,
        } = createFixture({ token: async () => token });

        for (const start of [() => api.call('getMe', undefined, signal), () => api.file('voice/file_1.oga', signal)]) {
            const error = await failureOf(start());

            expect(error.message).toBe('The Telegram bot token is malformed; nothing was sent.');
            expect(error).toMatchObject({ code: TELEGRAM_AUTH_ERROR_CODE, status: undefined });
            expect(printed(error)).not.toContain('SENTINEL');
            expect(printed(error)).not.toContain('123456');
        }

        expect(fake.calls).toEqual([]);
    });

    it('does not wait for a token provider that never settles once the signal aborts', async () => {
        const reason = new Error('stopped');
        const { api, fake } = createFixture({ token: () => Promise.withResolvers<string>().promise });

        for (const start of [
            (signal: AbortSignal) => api.call('getMe', undefined, signal),
            (signal: AbortSignal) => api.file('voice/file_1.oga', signal),
        ]) {
            const controller = new AbortController();
            const pending = start(controller.signal);

            controller.abort(reason);

            await expect(pending).rejects.toBe(reason);
        }

        expect(fake.calls).toEqual([]);
    });

    it('reports a token provider that throws at once like one that rejects', async () => {
        const { api, signal } = createFixture({
            token: () => {
                throw new Error(SENTINEL_TOKEN);
            },
        });

        expect((await failureOf(api.call('getMe', undefined, signal))).message)
            .toBe('The Telegram bot token provider failed; nothing was sent.');
    });

    it('stops reading an answer above TELEGRAM_ANSWER_MAX_BYTES and reports its status alone', async () => {
        const large = createLargeBody(1024 * 1024);
        const { api, signal } = createFixture({ fetch: async () => new Response(large.body, { status: 200 }) });
        const error = await failureOf(api.call('getUpdates', {}, signal));

        expect(error.message).toBe('Telegram answered getUpdates with status 200');
        expect(error.status).toBe(200);
        expect(large.cancelled()).toBe(true);
        expect(large.pulled()).toBeLessThanOrEqual(TELEGRAM_ANSWER_MAX_BYTES + 2 * 1024 * 1024);
        // Telegram's server cuts a getUpdates answer at 4 MiB: a smaller cap could refuse the same batch forever
        expect(TELEGRAM_ANSWER_MAX_BYTES).toBeGreaterThan(4 * 1024 * 1024);
    });

    it('decodes a character split over two chunks', async () => {
        const bytes = new TextEncoder().encode(JSON.stringify({ ok: true, result: 'ä👍' }));
        const body = new ReadableStream<Uint8Array>({
            start(controller) {
                for (const byte of bytes) {
                    controller.enqueue(new Uint8Array([byte]));
                }

                controller.close();
            },
        });
        const { api, signal } = createFixture({ fetch: async () => new Response(body) });

        await expect(api.call('getMe', undefined, signal)).resolves.toBe('ä👍');
    });

    it('throws a payload that is no JSON as the programming error it is, before the token is read', async () => {
        let reads = 0;
        const {
            api,
            fake,
            signal,
        } = createFixture({
            token: async () => {
                reads += 1;

                return SENTINEL_TOKEN;
            },
        });

        await expect(api.call('sendMessage', { chat_id: 1n }, signal)).rejects.toBeInstanceOf(TypeError);
        expect(reads).toBe(0);
        expect(fake.calls).toEqual([]);
    });

    it('sends nothing without a token', async () => {
        const failing = createFixture({ token: () => Promise.reject(new Error('locked')) });
        const empty = createFixture({ token: async () => '' });
        const missing = createFixture({ token: (async () => undefined) as unknown as () => Promise<string> });

        for (const [fixture, message] of [
            [failing, 'The Telegram bot token provider failed; nothing was sent.'],
            [empty, 'The Telegram bot token is empty; nothing was sent.'],
            [missing, 'The Telegram bot token is empty; nothing was sent.'],
        ] as const) {
            const error = await failureOf(fixture.api.call('getMe', undefined, fixture.signal));

            expect(error.message).toBe(message);
            expect(error).toMatchObject({ code: TELEGRAM_AUTH_ERROR_CODE, status: undefined });
            expect(fixture.fake.calls).toEqual([]);
        }
    });

    it('rethrows the abort reason and makes no call on an aborted signal', async () => {
        const reason = new Error('stopped');
        const { api, fake } = createFixture();

        await expect(api.call('getMe', undefined, AbortSignal.abort(reason))).rejects.toBe(reason);
        expect(fake.calls).toEqual([]);

        const controller = new AbortController();
        const pending = api.call('getUpdates', {}, controller.signal);

        controller.abort(reason);

        await expect(pending).rejects.toBe(reason);
    });

    it('rethrows the abort reason when the token provider is aborted or the body is cut by the abort', async () => {
        const reason = new Error('stopped');
        const duringToken = new AbortController();
        const tokenFixture = createFixture({
            token: async () => {
                duringToken.abort(reason);

                return SENTINEL_TOKEN;
            },
        });

        await expect(tokenFixture.api.call('getMe', undefined, duringToken.signal)).rejects.toBe(reason);
        expect(tokenFixture.fake.calls).toEqual([]);

        const duringBody = new AbortController();
        const bodyFixture = createFixture({
            fetch: async () => new Response(new ReadableStream({
                pull(controller) {
                    duringBody.abort(reason);
                    controller.error(new Error(`terminated ${SENTINEL_TOKEN}`));
                },
            }, { highWaterMark: 0 })),
        });

        await expect(bodyFixture.api.call('getMe', undefined, duringBody.signal)).rejects.toBe(reason);
    });

    it('makes one request per call, also after a 429 and a 500', async () => {
        const {
            api,
            fake,
            signal,
        } = createFixture();

        for (const status of [429, 500]) {
            fake.fail('sendMessage', status);
            await failureOf(api.call('sendMessage', {}, signal));
        }

        expect(fake.calls).toHaveLength(2);
    });
});

describe('createTelegramApi file()', () => {
    it('resolves the body of {apiUrl}/file/bot<token>/<path>, unread', async () => {
        const {
            api,
            fake,
            signal,
        } = createFixture();

        fake.files.set('voice-1', { path: 'voice/file_1.oga', bytes: new Uint8Array([1, 2, 3]) });

        const file = await api.file('voice/file_1.oga', signal);

        await expect(file.read({ maxBytes: 3, signal })).resolves.toEqual(new Uint8Array([1, 2, 3]));
        expect(fake.calls).toEqual([{
            method: 'file',
            payload: { path: 'voice/file_1.oga' },
            token: SENTINEL_TOKEN,
            signal,
        }]);
    });

    it.each([
        '',
        '..',
        '../getMe',
        'voice/../../getMe',
        'voice/./file',
        '/etc/passwd',
        'https://evil.invalid/x',
        'voice/file?x=1',
        'voice/file#x',
        'voice//file',
        'voice/%2e%2e/file',
        'voice\\file',
        'voice/file\n',
    ])('file() refuses a path with "..", a leading "/", a scheme or a query before any request: %j', async (path) => {
        const {
            api,
            fake,
            signal,
        } = createFixture();
        const error: unknown = await api.file(path, signal).then(() => undefined, (reason: unknown) => reason);

        expect(error).toBeInstanceOf(ValidationError);
        expect((error as Error).message).toBe('The Telegram file path is not a relative path; nothing was sent.');
        expect(fake.calls).toEqual([]);
    });

    it('file() does not follow a redirect', async () => {
        const {
            api,
            fake,
            signal,
        } = createFixture();

        fake.files.set('voice-1', {
            path: 'voice/file_1.oga',
            bytes: new Uint8Array([1]),
            redirect: 'https://evil.invalid/x',
        });

        const error = await failureOf(api.file('voice/file_1.oga', signal));

        expect(error.message).toBe('The Telegram request file failed before an answer.');
        expect(printed(error)).not.toContain('SENTINEL');
        expect(fake.calls).toHaveLength(1);
    });

    it('gives the announced size, and nothing that leads to the request URL', async () => {
        const respond = (headers: Record<string, string>) => {
            const response = new Response(new Uint8Array([1, 2]), { headers });

            Object.defineProperty(response, 'url', { value: `${TELEGRAM_API_URL}/file/bot${SENTINEL_TOKEN}/voice/file_1.oga` });

            return response;
        };

        for (const [headers, size] of [
            [{ 'content-length': '2' }, 2],
            [{}, undefined],
            [{ 'content-length': 'many' }, undefined],
            [{ 'content-length': '-1' }, undefined],
        ] as const) {
            const { api, signal } = createFixture({ fetch: async () => respond(headers) });
            const file = await api.file('voice/file_1.oga', signal);

            expect(file.size).toBe(size);
            expect(Object.keys(file).sort()).toEqual(['cancel', 'read', 'size']);
            expect(inspect(file, { depth: 10, showHidden: true })).not.toContain('SENTINEL');
        }
    });

    it('stops reading above maxBytes, cancels the body and reports it with a fixed sentence', async () => {
        const large = createLargeBody(16);
        const { api, signal } = createFixture({ fetch: async () => new Response(large.body) });
        const file = await api.file('voice/file_1.oga', signal);
        const error = await failureOf(file.read({ maxBytes: 100, signal }));

        expect(error.message).toBe('The Telegram file is larger than 100 bytes.');
        expect(large.cancelled()).toBe(true);
        expect(large.pulled()).toBeLessThanOrEqual(100 + 32);
    });

    it('a body that fails is the fixed sentence without its text; an abort of the read rejects with its reason and cancels', async () => {
        const failing = createFixture({
            fetch: async () => new Response(new ReadableStream({
                pull(controller) {
                    controller.error(new Error(`terminated ${SENTINEL_TOKEN}`));
                },
            }, { highWaterMark: 0 })),
        });
        const error = await failureOf((await failing.api.file('voice/file_1.oga', failing.signal))
            .read({ maxBytes: 10, signal: failing.signal }));

        expect(error.message).toBe('The Telegram request file failed before an answer.');
        expect(printed(error)).not.toContain('SENTINEL');

        // a body that never yields and does not know the signal
        let cancelled = false;
        const stuck = createFixture({
            fetch: async () => new Response(new ReadableStream({
                cancel() {
                    cancelled = true;
                },
            })),
        });
        const reason = new Error('stopped');
        const controller = new AbortController();
        const pending = (await stuck.api.file('voice/file_1.oga', stuck.signal))
            .read({ maxBytes: 10, signal: controller.signal });

        controller.abort(reason);

        await expect(pending).rejects.toBe(reason);
        expect(cancelled).toBe(true);
    });

    it('an empty body is no bytes, and an aborted read of it rejects', async () => {
        const reason = new Error('stopped');
        const { api, signal } = createFixture({ fetch: async () => new Response(null, { status: 204 }) });

        await expect((await api.file('voice/file_1.oga', signal)).read({ maxBytes: 10, signal })).resolves.toEqual(new Uint8Array());
        await expect((await api.file('voice/file_1.oga', signal)).read({ maxBytes: 10, signal: AbortSignal.abort(reason) })).rejects.toBe(reason);
    });

    it('cancel() lets an unread body go', async () => {
        const large = createLargeBody(16);
        const { api, signal } = createFixture({ fetch: async () => new Response(large.body) });

        (await api.file('voice/file_1.oga', signal)).cancel();

        expect(large.cancelled()).toBe(true);
    });

    it('reports a refused download by its status, never the path or the body', async () => {
        const {
            api,
            fake,
            signal,
        } = createFixture();

        fake.fail('file', 404, { description: 'no such file voice/file_1.oga' });

        const error = await failureOf(api.file('voice/file_1.oga', signal));

        expect(error.message).toBe('Telegram answered file with status 404');
        expect(printed(error)).not.toContain('file_1');
    });
});
