/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { inspect } from 'node:util';
import type { TelegramUpdate } from '@chat-adapter/telegram';
import { ControllableClock } from '@chamvi/test-kit';
import { describe, expect, it } from 'vitest';
import { createTelegramApi } from '../../../src/telegram/api.ts';
import { createTelegramConnection } from '../../../src/telegram/connection.ts';
import {
    TELEGRAM_API_URL,
    TELEGRAM_OFFSET_KEY_PREFIX,
    TELEGRAM_POLL_DEADLINE_MS,
    TELEGRAM_POLL_LIMIT,
    TELEGRAM_POLL_TIMEOUT_SECONDS,
    TELEGRAM_RECONNECT,
    TELEGRAM_REQUEST_TIMEOUT_MS,
    TELEGRAM_RETRY_AFTER_MAX_MS,
    TELEGRAM_SHUTDOWN_TIMEOUT_MS,
} from '../../../src/telegram/constants.ts';
import type { TelegramConnectionOptions, TelegramConnectionStatus } from '../../../src/telegram/types.ts';
import {
    BOT,
    SENTINEL_TOKEN,
    createFakeBotApi,
    createMemoryState,
    settle,
    telegramMessage,
    telegramUpdate,
} from '../../utils/telegram.ts';
import type { FakeBotApi } from '../../utils/telegram.ts';

const OFFSET_KEY = `chamvi:telegram:offset:${BOT.id}`;

const MINUTE = 60_000;

/** A promise that never settles. */
function never(): Promise<never> {
    return Promise.withResolvers<never>().promise;
}

function updatesOf(first: number, count = 1): TelegramUpdate[] {
    return Array.from({ length: count }, (_, index) => telegramUpdate(first + index, telegramMessage({ message_id: first + index })));
}

function createFixture(input: {
    fake?: FakeBotApi;
    token?: () => Promise<string>;
    fetch?: typeof fetch;
    options?: Partial<TelegramConnectionOptions>;
} = {}) {
    const fake = input.fake ?? createFakeBotApi();
    const clock = new ControllableClock();
    const state = createMemoryState();
    const errors: { code?: string; message: string }[] = [];
    const statuses: TelegramConnectionStatus[] = [];
    const batches: number[][] = [];
    /** the clock's time of every call */
    const times: number[] = [];
    const send = input.fetch ?? fake.fetch;
    const connection = createTelegramConnection({
        api: createTelegramApi({
            apiUrl: TELEGRAM_API_URL,
            token: input.token ?? (async () => SENTINEL_TOKEN),
            fetch: ((...args: Parameters<typeof fetch>) => {
                times.push(clock.now());

                return send(...args);
            }) as typeof fetch,
        }),
        state,
        onUpdates: async (updates) => {
            batches.push(updates.map((update) => update.update_id));
        },
        onError: (error) => {
            errors.push(error as { message: string });
        },
        onStatusChange: () => {
            statuses.push(connection.status());
        },
        ...input.options,
    });
    const controller = new AbortController();

    return {
        fake,
        clock,
        state,
        errors,
        statuses,
        batches,
        times,
        connection,
        controller,
        connect: async () => {
            await connection.connect({ signal: controller.signal, clock });
            await settle();
        },
        /** Moves the clock in steps, so what a timer starts runs before the next one. */
        advance: async (ms: number, step = 1000) => {
            for (let left = ms; left > 0; left -= step) {
                clock.advance(Math.min(step, left));
                await settle(3);
            }
        },
        offsets: () => fake.callsOf('getUpdates').map((call) => call.payload.offset),
    };
}

describe('createTelegramConnection', () => {
    it('pins the poll, reconnect and shutdown values', () => {
        expect(TELEGRAM_POLL_TIMEOUT_SECONDS).toBe(30);
        expect(TELEGRAM_POLL_LIMIT).toBe(100);
        expect(TELEGRAM_POLL_DEADLINE_MS).toBe(40_000);
        expect(TELEGRAM_REQUEST_TIMEOUT_MS).toBe(30_000);
        expect(TELEGRAM_RETRY_AFTER_MAX_MS).toBe(60 * MINUTE);
        expect(TELEGRAM_SHUTDOWN_TIMEOUT_MS).toBe(30_000);
        expect(TELEGRAM_OFFSET_KEY_PREFIX).toBe('chamvi:telegram:offset:');
        expect(TELEGRAM_RECONNECT).toEqual({
            initialMs: 2000,
            factor: 1.8,
            maxMs: 30_000,
            jitter: 0.25,
            maxAttempts: 12,
        });
    });

    it('makes no call and reads no token before connect', async () => {
        let reads = 0;
        const { connection, fake } = createFixture({
            token: async () => {
                reads += 1;

                return SENTINEL_TOKEN;
            },
        });

        await settle();

        expect(connection.status()).toBe('stopped');
        expect(connection.bot()).toBeUndefined();
        expect(reads).toBe(0);
        expect(fake.calls).toEqual([]);
        await expect(connection.close()).resolves.toBeUndefined();
    });

    it('connect resolves without waiting for Telegram; then getMe, then getUpdates with limit 100, timeout 30 and allowed_updates ["message"]', async () => {
        const fake = createFakeBotApi();

        fake.hang('getMe');

        const {
            connect, 
            connection, 
            advance, 
        } = createFixture({ fake });

        await connect();
        expect(fake.calls.map((call) => call.method)).toEqual(['getMe']);
        expect(connection.status()).toBe('connecting');

        await advance(TELEGRAM_REQUEST_TIMEOUT_MS + 3000);
        expect(fake.calls.map((call) => [call.method, call.payload])).toEqual([
            ['getMe', {}],
            ['getMe', {}],
            ['getUpdates', {
                limit: 100, 
                timeout: 30, 
                allowed_updates: ['message'], 
            }],
        ]);
        expect(connection.bot()).toEqual({ id: String(BOT.id), username: BOT.username });
    });

    it('is connecting until the first getUpdates answer, then connected, and tells onStatusChange each time', async () => {
        const {
            connect, 
            connection, 
            fake, 
            statuses, 
        } = createFixture();

        await connect();
        expect(connection.status()).toBe('connecting');

        fake.idle();
        await settle();
        expect(connection.status()).toBe('connected');

        await connection.close();
        expect(statuses).toEqual(['connecting', 'connected', 'stopped']);
    });

    it('polls again after an empty answer, and never at once when it came early', async () => {
        const {
            connect, 
            fake, 
            advance, 
            clock, 
        } = createFixture();

        await connect();
        fake.idle();
        await settle();
        expect(fake.callsOf('getUpdates')).toHaveLength(1);

        await advance(1000);
        expect(fake.callsOf('getUpdates')).toHaveLength(2);

        // a whole long poll
        await advance(30_000);
        fake.idle();
        await settle();
        expect(fake.callsOf('getUpdates')).toHaveLength(3);
        expect(clock.now()).toBe(31_000);
    });

    it('hands a batch over in update_id order, saves last + 1 under chamvi:telegram:offset:<bot id>, and sends it as the next offset', async () => {
        const {
            connect, 
            fake, 
            state, 
            batches, 
            offsets, 
        } = createFixture();
        const [first, second, third] = updatesOf(10, 3);

        await connect();
        fake.deliver(third!, first!, second!);
        await settle();

        expect(batches).toEqual([[10, 11, 12]]);
        expect(await state.get(OFFSET_KEY)).toBe(13);
        expect(offsets()).toEqual([undefined, 13]);
    });

    it('starts from the stored offset, and without one sends no offset', async () => {
        for (const [stored, offset] of [[42, 42], [undefined, undefined], ['42', undefined], [1.5, undefined]]) {
            const {
                connect, 
                state, 
                offsets, 
                connection, 
            } = createFixture();

            if (stored !== undefined) {
                await state.set(OFFSET_KEY, stored);
            }

            await connect();
            expect(offsets()).toEqual([offset]);
            await connection.close();
        }
    });

    it('polls without an offset when the stored one cannot be read', async () => {
        const {
            connect, 
            offsets, 
            errors, 
        } = createFixture({ options: { state: { get: () => Promise.reject(new Error('down')), set: async () => undefined } } });

        await connect();
        expect(offsets()).toEqual([undefined]);
        expect(errors).toMatchObject([{ code: 'telegram_connection' }]);
    });

    it('drains a backlog of 250 updates in three calls, each offset one past the batch before', async () => {
        const {
            connect, 
            fake, 
            batches, 
            offsets, 
        } = createFixture();

        fake.deliver(...updatesOf(1, 250));
        await connect();

        expect(batches.map((batch) => batch.length)).toEqual([100, 100, 50]);
        expect(batches.flat()).toEqual(updatesOf(1, 250).map((update) => update.update_id));
        expect(offsets()).toEqual([undefined, 101, 201, 251]);
    });

    it('does not save the offset of a batch whose hand-over was still running at close', async () => {
        const handOver = Promise.withResolvers<void>();
        const signals: AbortSignal[] = [];
        const {
            connect, 
            connection, 
            fake, 
            state,
        } = createFixture({
            options: {
                onUpdates: (_updates, _bot, signal) => {
                    signals.push(signal);

                    return handOver.promise;
                },
            },
        });

        await connect();
        fake.deliver(...updatesOf(10));
        await settle();

        // the offset waits for the hand-over
        expect(await state.get(OFFSET_KEY)).toBeNull();
        expect(fake.callsOf('getUpdates')).toHaveLength(1);

        const closing = connection.close();

        expect(signals[0]?.aborted).toBe(true);
        handOver.resolve();
        await closing;
        await settle();

        expect(await state.get(OFFSET_KEY)).toBeNull();
        expect(fake.callsOf('getUpdates')).toHaveLength(1);

        // at least once: the next connect gets the batch again
        await connection.connect({ signal: new AbortController().signal, clock: new ControllableClock() });
        await settle();
        expect(signals).toHaveLength(2);
        expect(await state.get(OFFSET_KEY)).toBe(11);
    });

    it('passes a batch whose hand-over rejects: it never blocks the updates behind it', async () => {
        const seen: number[] = [];
        const {
            connect, 
            fake, 
            errors, 
            offsets, 
        } = createFixture({
            options: {
                onUpdates: async (updates) => {
                    seen.push(...updates.map((update) => update.update_id));

                    if (seen.length === 1) {
                        throw new Error('hello, the content of a message');
                    }
                },
            },
        });

        await connect();
        fake.deliver(...updatesOf(10));
        await settle();
        fake.deliver(...updatesOf(11));
        await settle();

        expect(seen).toEqual([10, 11]);
        expect(offsets()).toEqual([undefined, 11, 12]);
        expect(errors).toMatchObject([{ code: 'telegram_connection' }]);
        expect(inspect(errors)).not.toContain('content of a message');
    });

    it('skips a malformed update and passes its neighbours', async () => {
        const {
            connect, 
            fake, 
            batches, 
            offsets, 
        } = createFixture();

        await connect();
        fake.deliver(
            ...updatesOf(10),
            null as never,
            { update_id: '11' } as never,
            { message: telegramMessage() } as never,
            ...updatesOf(12),
        );
        await settle();

        expect(batches).toEqual([[10, 12]]);
        expect(offsets()).toEqual([undefined, 13]);
    });

    it('backs off from an answer without one usable update instead of asking for it again at once', async () => {
        const {
            connect, 
            connection, 
            fake, 
            batches, 
        } = createFixture();

        await connect();
        fake.deliver({ message: telegramMessage() } as never);
        await settle();

        expect(batches).toEqual([]);
        expect(connection.status()).toBe('disconnected');
        expect(fake.callsOf('getUpdates')).toHaveLength(1);
    });

    it('reports a failing state.set once and keeps polling with the offset in memory', async () => {
        const {
            connect, 
            fake, 
            errors, 
            offsets, 
        } = createFixture({ options: { state: { get: async () => null, set: () => Promise.reject(new Error('down')) } } });

        await connect();
        fake.deliver(...updatesOf(10));
        await settle();
        fake.deliver(...updatesOf(11));
        await settle();

        expect(offsets()).toEqual([undefined, 11, 12]);
        expect(errors).toMatchObject([{ code: 'telegram_connection' }]);
    });

    it('a state that never settles holds the poll up for one deadline only', async () => {
        const {
            connect, 
            fake, 
            errors, 
            advance, 
        } = createFixture({ options: { state: { get: () => never(), set: async () => undefined } } });

        await connect();
        expect(fake.callsOf('getUpdates')).toHaveLength(0);
        await advance(TELEGRAM_REQUEST_TIMEOUT_MS);
        expect(fake.callsOf('getUpdates')).toHaveLength(1);
        expect(errors).toHaveLength(1);
    });

    it.each([401, 404])('fails on a refused token (%i) with telegram_auth and never calls again', async (status) => {
        const fake = createFakeBotApi();

        fake.fail('getMe', status);

        const {
            connect, 
            connection, 
            errors, 
            advance, 
        } = createFixture({ fake });

        await connect();
        await advance(5 * MINUTE);

        expect(connection.status()).toBe('failed');
        expect(errors).toMatchObject([{ code: 'telegram_auth', message: 'Telegram refused the bot token.' }]);
        expect(fake.calls).toHaveLength(1);

        await connection.close();
        expect(connection.status()).toBe('stopped');
    });

    it('fails on a token refused by getUpdates', async () => {
        const {
            connect, 
            connection, 
            fake, 
            errors, 
            advance, 
        } = createFixture();

        await connect();
        fake.fail('getUpdates', 401);
        await settle();
        await advance(5 * MINUTE);

        expect(connection.status()).toBe('failed');
        expect(errors).toMatchObject([{ code: 'telegram_auth' }]);
        expect(fake.calls).toHaveLength(2);
    });

    it('reports a throwing token provider as telegram_auth without its text', async () => {
        const {
            connect, 
            connection, 
            errors, 
            fake, 
        } = createFixture({ token: () => Promise.reject(new Error(`vault says ${SENTINEL_TOKEN}`)) });

        await connect();
        expect(connection.status()).toBe('failed');
        expect(errors).toMatchObject([{ code: 'telegram_auth' }]);
        expect(inspect(errors)).not.toContain('vault says');
        expect(fake.calls).toEqual([]);
    });

    it('on 409 is disconnected, reports telegram_connection once naming the other consumer and the webhook, retries with backoff past maxAttempts, and is connected again when a poll succeeds', async () => {
        const fake = createFakeBotApi();
        const conflicts = TELEGRAM_RECONNECT.maxAttempts + 1;

        for (let i = 0; i < conflicts; i++) {
            fake.fail('getUpdates', 409, { description: 'Conflict: can\'t use getUpdates method while webhook is active' });
        }

        const {
            connect, 
            connection, 
            errors, 
            statuses, 
            advance, 
            times, 
        } = createFixture({ fake });

        await connect();
        expect(connection.status()).toBe('disconnected');

        for (let seconds = 0; seconds < 600 && fake.callsOf('getUpdates').length <= conflicts; seconds++) {
            await advance(1000);
        }

        expect(fake.callsOf('getUpdates')).toHaveLength(conflicts + 1);
        expect(errors).toMatchObject([{
            code: 'telegram_connection',
            message: 'Telegram refused getUpdates with a conflict: another process polls this bot, or a webhook is set for it.',
        }]);

        const polls = times.slice(1);

        for (let i = 1; i < polls.length; i++) {
            expect(polls[i]! - polls[i - 1]!).toBeGreaterThanOrEqual(1500);
        }

        fake.idle();
        await settle();
        expect(connection.status()).toBe('connected');
        expect(statuses).toEqual(['connecting', 'disconnected', 'connected']);
    });

    it('the older poll of two gets the conflict and backs off', async () => {
        const fake = createFakeBotApi();
        const first = createFixture({ fake });
        const second = createFixture({ fake });

        await first.connect();
        await second.connect();

        expect(first.connection.status()).toBe('disconnected');
        expect(fake.callsOf('getUpdates')).toHaveLength(2);

        await first.advance(3000);
        expect(second.connection.status()).toBe('disconnected');
        expect(fake.callsOf('getUpdates')).toHaveLength(3);
    });

    it('waits at least retry_after after a 429, bounded, and never gives up on it', async () => {
        const fake = createFakeBotApi();
        const {
            connect, 
            connection, 
            errors, 
            advance, 
        } = createFixture({ fake });

        await connect();
        fake.fail('getUpdates', 429, { parameters: { retry_after: 90 } });
        await settle();
        await advance(89_000);
        expect(connection.status()).toBe('disconnected');
        expect(fake.callsOf('getUpdates')).toHaveLength(1);
        await advance(1000);
        expect(fake.callsOf('getUpdates')).toHaveLength(2);

        // far beyond what a timer holds: a real one would fire at once
        fake.fail('getUpdates', 429, { parameters: { retry_after: 1e12 } });
        await settle();
        await advance(TELEGRAM_RETRY_AFTER_MAX_MS - MINUTE, MINUTE);
        expect(fake.callsOf('getUpdates')).toHaveLength(2);
        await advance(MINUTE);
        expect(fake.callsOf('getUpdates')).toHaveLength(3);

        expect(errors).toMatchObject([{ code: 'telegram_connection' }]);
    });

    it('retries a network failure and a missed deadline with backoff and gives up after maxAttempts with telegram_connection', async () => {
        const fake = createFakeBotApi();

        fake.hang('getUpdates');

        for (let i = 0; i < 20; i++) {
            if (i % 2 === 0) {
                fake.drop('getMe');
            } else {
                fake.fail('getMe', 502);
            }
        }

        const failing = createFixture({ fake });

        await failing.connect();
        expect(failing.connection.status()).toBe('disconnected');
        await failing.advance(10 * MINUTE);
        expect(failing.connection.status()).toBe('failed');
        expect(fake.calls).toHaveLength(TELEGRAM_RECONNECT.maxAttempts);
        expect(failing.errors).toMatchObject([{ code: 'telegram_connection' }]);

        const hanging = createFixture();

        hanging.fake.hang('getUpdates');
        await hanging.connect();
        await hanging.advance(TELEGRAM_POLL_DEADLINE_MS - 1000);
        expect(hanging.connection.status()).toBe('connecting');
        await hanging.advance(1000);
        expect(hanging.connection.status()).toBe('disconnected');
        expect(hanging.fake.callsOf('getUpdates')[0]?.signal?.aborted).toBe(true);
        await hanging.advance(3000);
        expect(hanging.fake.callsOf('getUpdates')).toHaveLength(2);
    });

    it('a token provider that never settles hangs neither the loop nor a stop', async () => {
        const {
            connect, 
            connection, 
            fake, 
            advance, 
        } = createFixture({ token: () => never() });

        await connect();
        await advance(TELEGRAM_REQUEST_TIMEOUT_MS);
        expect(connection.status()).toBe('disconnected');

        // the client gave the provider up with the call, so there is nothing left to wait for
        await expect(connection.close()).resolves.toBeUndefined();
        expect(fake.calls).toEqual([]);
    });

    it('a getMe answer without a usable bot is retried', async () => {
        const fake = createFakeBotApi({ me: { ...BOT, username: undefined as never } });
        const { connect, connection } = createFixture({ fake });

        await connect();
        expect(connection.status()).toBe('disconnected');
        expect(connection.bot()).toBeUndefined();
        expect(fake.callsOf('getUpdates')).toEqual([]);
    });

    it('a success resets the failure count', async () => {
        const {
            connect, 
            connection, 
            fake, 
            errors, 
            advance, 
        } = createFixture();

        await connect();

        for (let i = 0; i < TELEGRAM_RECONNECT.maxAttempts + 3; i++) {
            fake.drop('getUpdates');
            await settle();
            expect(connection.status()).toBe('disconnected');
            await advance(3000);
            fake.idle();
            await advance(1000);
            expect(connection.status()).toBe('connected');
        }

        expect(errors).toEqual([]);
    });

    it('rejects a second connect while connected; connects again after close with a new getMe', async () => {
        const {
            connect, 
            connection, 
            fake, 
        } = createFixture();

        await connect();
        await expect(connect()).rejects.toMatchObject({ code: 'invalid_run_state' });
        await connection.close();

        // two connects waiting for one close: only one of them starts a loop
        const results = await Promise.allSettled([connect(), connect()]);

        expect(results.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
        expect(fake.callsOf('getMe')).toHaveLength(2);
        expect(fake.callsOf('getUpdates')).toHaveLength(2);
    });

    it('close aborts the pending getUpdates at once, is stopped, and nothing is called after it', async () => {
        const {
            connect, 
            connection, 
            fake, 
            advance, 
        } = createFixture();

        await connect();

        const closing = connection.close();

        expect(fake.callsOf('getUpdates')[0]?.signal?.aborted).toBe(true);
        expect(connection.status()).toBe('stopped');
        await closing;
        expect(connection.close()).toBe(closing);

        await advance(10 * MINUTE, 10_000);
        expect(fake.calls).toHaveLength(2);
        expect(connection.status()).toBe('stopped');
    });

    it('close ends a backoff', async () => {
        const {
            connect, 
            connection, 
            fake, 
            advance, 
        } = createFixture();

        await connect();
        fake.drop('getUpdates');
        await settle();
        await connection.close();
        await advance(MINUTE);
        expect(fake.callsOf('getUpdates')).toHaveLength(1);
    });

    it('close resolves at TELEGRAM_SHUTDOWN_TIMEOUT_MS when a request ignores its abort', async () => {
        const {
            connect, 
            connection, 
            clock, 
        } = createFixture({ fetch: () => never() });
        let closed = false;

        await connect();

        const closing = connection.close().then(() => {
            closed = true;
        });

        clock.advance(TELEGRAM_SHUTDOWN_TIMEOUT_MS - 1);
        await settle();
        expect(closed).toBe(false);
        clock.advance(1);
        await closing;
        expect(connection.status()).toBe('stopped');
    });

    it('an abort of the connect signal stops the loop like close', async () => {
        const {
            connect, 
            connection, 
            controller, 
            fake, 
            advance, 
        } = createFixture();

        await connect();
        controller.abort(new Error('stop'));
        await settle();

        expect(connection.status()).toBe('stopped');
        await advance(MINUTE);
        expect(fake.calls).toHaveLength(2);
        await expect(connection.connect({ signal: controller.signal, clock: new ControllableClock() })).rejects.toThrow('stop');
        expect(connection.status()).toBe('stopped');
    });

    it('a throwing onError or onStatusChange does not end the loop', async () => {
        const {
            connect, 
            connection, 
            fake, 
            advance, 
        } = createFixture({
            options: {
                onError: () => {
                    throw new Error('onError');
                },
                onStatusChange: () => {
                    throw new Error('onStatusChange');
                },
            },
        });

        await connect();
        fake.fail('getUpdates', 409);
        await settle();
        await advance(3000);
        fake.idle();
        await settle();
        expect(connection.status()).toBe('connected');
    });

    it('no error or status carries the token', async () => {
        const echo = { description: `Telegram text ${SENTINEL_TOKEN}` };

        for (const prepare of [
            (fake: FakeBotApi) => fake.fail('getMe', 401, echo),
            (fake: FakeBotApi) => fake.fail('getUpdates', 409, echo),
            (fake: FakeBotApi) => fake.fail('getUpdates', 429, echo),
            (fake: FakeBotApi) => Array.from({ length: 12 }, () => fake.drop('getMe')),
            (fake: FakeBotApi) => Array.from({ length: 12 }, () => fake.fail('getMe', 500, echo)),
        ]) {
            const fake = createFakeBotApi();

            prepare(fake);

            const {
                connect, 
                connection, 
                errors, 
                statuses, 
                advance, 
            } = createFixture({ fake });

            await connect();
            await advance(6 * MINUTE);
            await connection.close();

            expect(errors).toHaveLength(1);
            expect(inspect([errors, statuses, connection], { depth: 10, showHidden: true })).not.toContain('SENTINEL');
        }
    });
});
