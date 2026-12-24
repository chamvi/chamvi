/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { describe, expect, it } from 'vitest';
import { CHAT_REQUEST_ERROR_CODE } from '@chamvi/chat';
import { verifyTelegramToken } from '../../../src/telegram/verify.ts';
import { SENTINEL_TOKEN, createFakeBotApi } from '../../utils/telegram.ts';
import type { FakeBotApi } from '../../utils/telegram.ts';

function verify(fake: FakeBotApi, signal: AbortSignal = new AbortController().signal, token: string = SENTINEL_TOKEN): Promise<void> {
    return verifyTelegramToken(token, { signal, fetch: fake.fetch });
}

describe('verifyTelegramToken', () => {
    it('calls getMe with the token and resolves', async () => {
        const fake = createFakeBotApi();

        await expect(verify(fake)).resolves.toBeUndefined();
        expect(fake.calls.map((call) => [call.method, call.token])).toEqual([['getMe', SENTINEL_TOKEN]]);
    });

    it('asks the given apiUrl', async () => {
        const urls: string[] = [];

        await verifyTelegramToken(SENTINEL_TOKEN, {
            signal: new AbortController().signal,
            apiUrl: 'https://bots.example',
            fetch: (async (url: string) => {
                urls.push(url);

                return Response.json({ ok: true, result: {} });
            }) as typeof fetch,
        });

        expect(urls).toEqual([`https://bots.example/bot${SENTINEL_TOKEN}/getMe`]);
    });

    it('reports a refused token (401 and 404), an unreachable API and another status with fixed sentences, never Telegram\'s text or the token', async () => {
        const echo = { description: `Telegram text ${SENTINEL_TOKEN}` };

        for (const [prepare, message] of [
            [(fake: FakeBotApi) => fake.fail('getMe', 401, echo), 'Telegram refused the bot token.'],
            [(fake: FakeBotApi) => fake.fail('getMe', 404, echo), 'Telegram refused the bot token.'],
            [(fake: FakeBotApi) => fake.fail('getMe', 500, echo), 'Telegram answered with status 500.'],
            [(fake: FakeBotApi) => fake.drop('getMe'), 'Telegram cannot be reached.'],
        ] as const) {
            const fake = createFakeBotApi();

            prepare(fake);

            const error = await verify(fake).then(() => undefined, (reason: Error) => reason);

            expect(error).toMatchObject({ message, code: CHAT_REQUEST_ERROR_CODE });
            expect(error!.cause).toBeUndefined();
        }
    });

    it('refuses an empty token without a call', async () => {
        const fake = createFakeBotApi();

        await expect(verify(fake, undefined, '')).rejects.toThrow('The Telegram bot token is empty; nothing was sent.');
        expect(fake.calls).toEqual([]);
    });

    it('is bounded by its signal', async () => {
        const fake = createFakeBotApi();
        const controller = new AbortController();
        const reason = new Error('the test took too long');

        fake.hang('getMe');

        const pending = verify(fake, controller.signal);

        controller.abort(reason);

        await expect(pending).rejects.toBe(reason);
    });
});
