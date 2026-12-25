/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { inspect } from 'node:util';
import type { TelegramUpdate } from '@chat-adapter/telegram';
import { CHAT_STOP_TIMEOUT_MS, CHAT_VOICE_TIMEOUT_MS } from '@chamvi/chat';
import { ControllableClock } from '@chamvi/test-kit';
import { describe, expect, it } from 'vitest';
import { createTelegramApi } from '../../../src/telegram/api.ts';
import { createTelegramConnection } from '../../../src/telegram/connection.ts';
import {
    TELEGRAM_API_URL,
    TELEGRAM_HAND_OVER_TIMEOUT_MS,
    TELEGRAM_OFFSET_KEY_PREFIX,
    TELEGRAM_POLL_DEADLINE_MS,
    TELEGRAM_POLL_LIMIT,
    TELEGRAM_POLL_TIMEOUT_SECONDS,
    TELEGRAM_RECONNECT,
    TELEGRAM_RELEASE_TIMEOUT_MS,
    TELEGRAM_REQUEST_TIMEOUT_MS,
    TELEGRAM_RETRY_AFTER_MAX_MS,
    TELEGRAM_SHUTDOWN_TIMEOUT_MS,
} from '../../../src/telegram/constants.ts';
import type { TelegramConnectionOptions, TelegramConnectionStatus } from '../../../src/telegram/types.ts';
import {
    BOT,
    SENTINEL_TOKEN,
    createFakeBotApi,
    createFakeBots,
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
    /** What the state holds as the offset; default 0 (started before, nothing received), null for a first start. */
    stored?: unknown;
} = {}) {
    const fake = input.fake ?? createFakeBotApi();
    const clock = new ControllableClock();
    const state = createMemoryState();

    if (input.stored !== null) {
        void state.set(OFFSET_KEY, input.stored ?? 0);
    }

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
        // no jitter
        random: () => 0.5,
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
        expect(TELEGRAM_HAND_OVER_TIMEOUT_MS).toBe(10 * MINUTE);
        expect(TELEGRAM_SHUTDOWN_TIMEOUT_MS).toBe(20_000);
        expect(TELEGRAM_RELEASE_TIMEOUT_MS).toBe(5000);
        expect(TELEGRAM_OFFSET_KEY_PREFIX).toBe('chamvi:telegram:offset:');
        expect(TELEGRAM_RECONNECT).toEqual({
            initialMs: 2000,
            factor: 1.8,
            maxMs: 30_000,
            jitter: 0.25,
        });
    });

    it('a close ends before the chat stop gives up on it, and a hand-over outlasts a voice transcription', () => {
        expect(TELEGRAM_SHUTDOWN_TIMEOUT_MS + TELEGRAM_RELEASE_TIMEOUT_MS).toBeLessThan(CHAT_STOP_TIMEOUT_MS);
        expect(TELEGRAM_HAND_OVER_TIMEOUT_MS).toBeGreaterThanOrEqual(5 * CHAT_VOICE_TIMEOUT_MS);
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
            // answered at once, so the status does not wait for a long poll
            ['getUpdates', {
                limit: 100,
                timeout: 0,
                allowed_updates: ['message'],
            }],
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
            connection,
            statuses,
            clock,
        } = createFixture();

        await connection.connect({ signal: new AbortController().signal, clock });
        expect(connection.status()).toBe('connecting');
        await settle();
        // no long poll ended yet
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
        expect(fake.callsOf('getUpdates')).toHaveLength(2);

        await advance(1000);
        expect(fake.callsOf('getUpdates')).toHaveLength(3);

        // a whole long poll
        await advance(30_000);
        fake.idle();
        await settle();
        expect(fake.callsOf('getUpdates')).toHaveLength(4);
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
        expect(offsets()).toEqual([undefined, undefined, 13]);
    });

    it('starts from the stored offset; 0 and a malformed one send none', async () => {
        for (const [stored, offset] of [[42, 42], [0, undefined], ['42', undefined], [1.5, undefined], [-5, undefined]]) {
            const {
                connect,
                offsets,
                connection,
            } = createFixture({ stored });

            await connect();
            expect(offsets()).toEqual([offset, offset]);
            await connection.close();
        }
    });

    it('a first start skips the backlog, saves where it ends and hands over what comes after it', async () => {
        const {
            connect,
            fake,
            batches,
            offsets,
            state,
        } = createFixture({ stored: null });

        fake.deliver(...updatesOf(1, 150));
        await connect();

        expect(fake.callsOf('getUpdates')[0]?.payload).toEqual({
            offset: -1,
            limit: 1,
            timeout: 0,
            allowed_updates: ['message'],
        });
        expect(offsets()).toEqual([-1, 151, 151]);
        expect(await state.get(OFFSET_KEY)).toBe(151);

        fake.deliver(...updatesOf(151));
        await settle();
        expect(batches).toEqual([[151]]);
    });

    it('a restart hands over what came while the app was down, also when the first start had received nothing', async () => {
        const {
            connect,
            connection,
            fake,
            batches,
            offsets,
            state,
        } = createFixture({ stored: null });

        await connect();
        expect(connection.status()).toBe('connected');
        expect(await state.get(OFFSET_KEY)).toBe(0);
        await connection.close();

        fake.deliver(...updatesOf(5, 2));
        await connect();
        expect(batches).toEqual([[5, 6]]);
        expect(offsets()).toEqual([-1, undefined, undefined, undefined, 7]);
    });

    it('a first start whose offset cannot be saved is retried without skipping twice', async () => {
        let isDown = true;
        const saved: unknown[] = [];
        const {
            connect,
            connection,
            fake,
            batches,
            offsets,
            errors,
            advance,
        } = createFixture({
            options: {
                state: {
                    get: async () => null,
                    set: async (_key, value) => {
                        if (isDown) {
                            throw new Error('down');
                        }

                        saved.push(value);
                    },
                },
            },
        });

        fake.deliver(...updatesOf(1));
        await connect();
        expect(connection.status()).toBe('disconnected');
        expect(errors).toMatchObject([{ code: 'telegram_connection' }]);

        // sent after the start: it counts
        fake.deliver(...updatesOf(2));
        isDown = false;
        await advance(2000);
        expect(offsets()).toEqual([-1, 2, 3]);
        expect(saved).toEqual([2, 3]);
        expect(batches).toEqual([[2]]);
    });

    it('does not poll while the offset cannot be read: a first start is not told from a restart', async () => {
        let isDown = true;
        const {
            connect,
            connection,
            offsets,
            errors,
            advance,
        } = createFixture({
            options: {
                state: {
                    get: async () => {
                        if (isDown) {
                            throw new Error('down');
                        }

                        return 42 as never;
                    },
                    set: async () => undefined,
                },
            },
        });

        await connect();
        await advance(MINUTE);
        expect(connection.status()).toBe('disconnected');
        expect(offsets()).toEqual([]);
        expect(errors).toMatchObject([{ code: 'telegram_connection' }]);

        isDown = false;
        await advance(30_000);
        expect(offsets()).toEqual([42, 42]);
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
        expect(await state.get(OFFSET_KEY)).toBe(0);
        expect(fake.callsOf('getUpdates')).toHaveLength(2);

        const closing = connection.close();

        expect(signals[0]?.aborted).toBe(true);
        handOver.resolve();
        await closing;
        await settle();

        expect(await state.get(OFFSET_KEY)).toBe(0);
        expect(fake.callsOf('getUpdates')).toHaveLength(2);

        // at least once: the next connect gets the batch again
        await connection.connect({ signal: new AbortController().signal, clock: new ControllableClock() });
        await settle();
        expect(signals).toHaveLength(2);
        expect(await state.get(OFFSET_KEY)).toBe(11);
    });

    it('names an unexpected error by its class, cut to 64 characters, never by its settable name', async () => {
        const LongError = { ['X'.repeat(100)]: class extends Error {} }['X'.repeat(100)]!;
        const value = createFixture({
            options: {
                random: () => {
                    throw Object.assign(new LongError('a secret'), { name: 'a secret' });
                },
            },
        });

        value.fake.fail('getMe', 500);
        await value.connect();

        expect(value.connection.status()).toBe('failed');
        expect(value.errors.at(-1)).toMatchObject({
            code: 'telegram_connection',
            message: `The Telegram poll ended on an unexpected error (${'X'.repeat(64)}).`,
        });
        expect(inspect(value.errors, { depth: 10 })).not.toContain('a secret');
        await value.connection.close();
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
                        throw Object.assign(new Error('hello, the content of a message'), { name: 'hello' });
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
        expect(offsets()).toEqual([undefined, undefined, 11, 12]);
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
        expect(offsets()).toEqual([undefined, undefined, 13]);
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
        expect(fake.callsOf('getUpdates')).toHaveLength(2);
    });

    it('reports a failing state.set once and keeps polling with the offset in memory', async () => {
        const {
            connect,
            fake,
            errors,
            offsets,
        } = createFixture({ options: { state: { get: async () => 0 as never, set: () => Promise.reject(new Error('down')) } } });

        await connect();
        fake.deliver(...updatesOf(10));
        await settle();
        fake.deliver(...updatesOf(11));
        await settle();

        expect(offsets()).toEqual([undefined, undefined, 11, 12]);
        expect(errors).toMatchObject([{ code: 'telegram_connection' }]);
    });

    it('a state that never settles is a failure at its deadline, and no close waits for it afterwards', async () => {
        const {
            connect,
            connection,
            fake,
            errors,
            advance,
        } = createFixture({ options: { state: { get: () => never(), set: async () => undefined } } });

        await connect();
        await advance(TELEGRAM_REQUEST_TIMEOUT_MS);
        expect(connection.status()).toBe('disconnected');
        expect(fake.callsOf('getUpdates')).toHaveLength(0);
        expect(errors).toHaveLength(1);
        // the clock stands still
        await expect(connection.close()).resolves.toBeUndefined();
    });

    it('bounds a hand-over that never settles: reported once, given up unsaved, handed over again after a wait', async () => {
        const signals: AbortSignal[] = [];
        const {
            connect,
            connection,
            fake,
            errors,
            state,
            advance,
            clock,
        } = createFixture({
            options: {
                onUpdates: (_updates, _bot, signal) => {
                    signals.push(signal);

                    return signals.length < 3 ? never() : Promise.resolve();
                },
            },
        });

        await connect();
        fake.deliver(...updatesOf(10));
        await settle();
        await advance(TELEGRAM_HAND_OVER_TIMEOUT_MS - 1000, 60_000);
        expect(connection.status()).toBe('connected');
        expect(signals[0]?.aborted).toBe(false);

        await advance(1000);
        expect(signals[0]?.aborted).toBe(true);
        expect(connection.status()).toBe('disconnected');
        expect(errors).toMatchObject([{ code: 'telegram_connection' }]);

        // it may still run: the same batch waits for it, bounded
        await advance(TELEGRAM_SHUTDOWN_TIMEOUT_MS - 1000);
        expect(signals).toHaveLength(1);
        await advance(1000 + 2000);
        expect(signals).toHaveLength(2);
        expect(await state.get(OFFSET_KEY)).toBe(0);

        await advance(TELEGRAM_HAND_OVER_TIMEOUT_MS + TELEGRAM_SHUTDOWN_TIMEOUT_MS + 3600, 1000);
        await advance(1000);
        expect(signals).toHaveLength(3);
        expect(await state.get(OFFSET_KEY)).toBe(11);
        expect(errors).toHaveLength(1);

        const closedAt = clock.now();

        // what was given up is not waited for again
        await connection.close();
        expect(clock.now()).toBe(closedAt);
    });

    it('a hand-over that settles because its bound aborted it is not confirmed either', async () => {
        let calls = 0;
        const {
            connect,
            fake,
            state,
            advance,
        } = createFixture({
            options: {
                onUpdates: (_updates, _bot, signal) => new Promise((resolve) => {
                    calls += 1;
                    signal.addEventListener('abort', () => resolve(), { once: true });
                }),
            },
        });

        await connect();
        fake.deliver(...updatesOf(10));
        await settle();
        await advance(TELEGRAM_HAND_OVER_TIMEOUT_MS, 60_000);
        expect(await state.get(OFFSET_KEY)).toBe(0);
        // nothing is left running: only the backoff
        await advance(2000);
        expect(calls).toBe(2);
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
        expect(fake.calls).toHaveLength(3);
    });

    it('a token provider that switches to another bot ends the poll before a request; a new token of the same bot goes on', async () => {
        const bots = createFakeBots();
        const rotated = '123456:rotated';
        const other = '654321:other-bot';
        let token = SENTINEL_TOKEN;
        const {
            connect,
            connection,
            errors,
            batches,
        } = createFixture({ token: async () => token, fetch: bots.fetch });

        await connect();
        token = rotated;
        bots.of(SENTINEL_TOKEN).deliver(...updatesOf(500));
        await settle();
        expect(bots.of(rotated).callsOf('getUpdates')).toHaveLength(1);
        expect(connection.status()).toBe('connected');

        token = other;
        bots.of(rotated).deliver(...updatesOf(501));
        await settle();
        expect(batches).toEqual([[500], [501]]);
        expect(bots.of(other).calls).toEqual([]);
        expect(connection.status()).toBe('failed');
        expect(errors).toMatchObject([{ code: 'telegram_auth', message: 'The Telegram bot token is of another bot; nothing was sent.' }]);
        await connection.close();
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

    it('on 409 is disconnected, reports telegram_connection once naming the other consumer and the webhook, retries with a capped backoff without an end, and is connected again when a poll succeeds', async () => {
        const fake = createFakeBotApi();
        const conflicts = 20;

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

        for (let seconds = 0; seconds < 900 && connection.status() !== 'connected'; seconds++) {
            await advance(1000);
        }

        expect(fake.callsOf('getUpdates')).toHaveLength(conflicts + 2);
        expect(errors).toMatchObject([{
            code: 'telegram_connection',
            message: 'Telegram refused getUpdates with a conflict: another process polls this bot, or a webhook is set for it.',
        }]);

        const polls = times.slice(1, conflicts + 2);

        for (let i = 1; i < polls.length; i++) {
            expect(polls[i]! - polls[i - 1]!).toBeGreaterThanOrEqual(2000);
            // the clock moves in seconds
            expect(polls[i]! - polls[i - 1]!).toBeLessThanOrEqual(TELEGRAM_RECONNECT.maxMs + 1000);
        }

        expect(statuses).toEqual(['connecting', 'disconnected', 'connected']);
    });

    it('the older poll of two gets the conflict and backs off', async () => {
        const fake = createFakeBotApi();
        const first = createFixture({ fake });
        const second = createFixture({ fake });

        await first.connect();
        await second.connect();

        expect(first.connection.status()).toBe('disconnected');
        expect(fake.callsOf('getUpdates')).toHaveLength(4);

        await first.advance(3000);
        expect(second.connection.status()).toBe('disconnected');
        expect(fake.callsOf('getUpdates')).toHaveLength(5);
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
        expect(fake.callsOf('getUpdates')).toHaveLength(2);
        await advance(1000);
        expect(fake.callsOf('getUpdates')).toHaveLength(3);

        // far beyond what a timer holds: a real one would fire at once
        fake.fail('getUpdates', 429, { parameters: { retry_after: 1e12 } });
        await settle();
        await advance(TELEGRAM_RETRY_AFTER_MAX_MS - MINUTE, MINUTE);
        expect(fake.callsOf('getUpdates')).toHaveLength(3);
        await advance(MINUTE);
        expect(fake.callsOf('getUpdates')).toHaveLength(4);

        expect(errors).toMatchObject([{ code: 'telegram_connection' }]);
    });

    it('retries network failures and 5xx answers for as long as an outage lasts, with a capped backoff and one report', async () => {
        const fake = createFakeBotApi();
        const outage = 60;

        for (let i = 0; i < outage; i++) {
            if (i % 2 === 0) {
                fake.drop('getMe');
            } else {
                fake.fail('getMe', 502, { description: 'Bad Gateway' });
            }
        }

        const {
            connect,
            connection,
            errors,
            statuses,
            times,
            advance,
        } = createFixture({ fake });

        await connect();
        expect(connection.status()).toBe('disconnected');

        for (let seconds = 0; seconds < outage * 30 && connection.status() !== 'connected'; seconds++) {
            await advance(1000);
        }


        expect(connection.status()).toBe('connected');
        expect(statuses).toEqual(['connecting', 'disconnected', 'connected']);
        expect(fake.callsOf('getMe')).toHaveLength(outage + 1);
        expect(errors).toMatchObject([{ code: 'telegram_connection', message: 'Telegram cannot be reached; the poll tries again.' }]);

        const waits = times.slice(1, outage).map((time, index) => time - times[index]!);

        expect(waits[0]).toBe(2000);
        expect(Math.max(...waits)).toBe(TELEGRAM_RECONNECT.maxMs);
    });

    it('a missed deadline is retried too', async () => {
        const {
            connect,
            connection,
            fake,
            errors,
            advance,
        } = createFixture();

        fake.hang('getUpdates');
        await connect();
        await advance(TELEGRAM_POLL_DEADLINE_MS - 1000);
        expect(connection.status()).toBe('connecting');
        await advance(1000);
        expect(connection.status()).toBe('disconnected');
        expect(errors).toMatchObject([{ message: 'Telegram cannot be reached; the poll tries again.' }]);
        expect(fake.callsOf('getUpdates')[0]?.signal?.aborted).toBe(true);
        await advance(2000);
        expect(connection.status()).toBe('connected');
    });

    it.each([400, 403, 451])('an answer with status %i is retried as an outage: only a refused token is failed', async (status) => {
        const fake = createFakeBotApi();

        // e.g. a proxy in front of the Bot API that refuses while the network is down
        for (let i = 0; i < 20; i++) {
            fake.fail('getMe', status);
        }

        const {
            connect,
            connection,
            errors,
            statuses,
            times,
            advance,
        } = createFixture({ fake });

        await connect();
        await advance(5 * MINUTE);
        expect(connection.status()).toBe('disconnected');
        expect(errors).toMatchObject([{
            code: 'telegram_connection',
            message: `Telegram answered getMe with status ${status}; the poll tries again.`,
        }]);
        expect(Math.max(...times.slice(1).map((time, index) => time - times[index]!))).toBeLessThanOrEqual(TELEGRAM_RECONNECT.maxMs);
        await advance(5 * MINUTE);
        // the fake never ends the long poll that follows, so it may be disconnected again by now
        expect(statuses.slice(0, 3)).toEqual(['connecting', 'disconnected', 'connected']);
    });

    it('scales a wait with the injected random source', async () => {
        for (const [random, wait] of [[0, 1500], [0.5, 2000], [1, 2500]] as const) {
            const fake = createFakeBotApi();

            fake.drop('getMe');

            const { connect, advance } = createFixture({ fake, options: { random: () => random } });

            await connect();
            await advance(wait - 1);
            expect(fake.calls).toHaveLength(1);
            await advance(1);
            expect(fake.calls.length).toBeGreaterThan(1);
        }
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

    it('a success resets the backoff and the report', async () => {
        const {
            connect,
            connection,
            fake,
            errors,
            advance,
        } = createFixture();

        await connect();

        for (let i = 1; i <= 5; i++) {
            fake.drop('getUpdates');
            await settle();
            expect(connection.status()).toBe('disconnected');
            await advance(2000);
            fake.idle();
            await settle();
            expect(connection.status()).toBe('connected');
            expect(errors).toHaveLength(i);
            await advance(1000);
        }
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
        expect(fake.callsOf('getUpdates')).toHaveLength(4);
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

        expect(fake.callsOf('getUpdates')[1]?.signal?.aborted).toBe(true);
        expect(connection.status()).toBe('stopped');
        await closing;
        expect(connection.close()).toBe(closing);

        await advance(10 * MINUTE, 10_000);
        expect(fake.calls).toHaveLength(3);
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
        expect(fake.callsOf('getUpdates')).toHaveLength(2);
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
        expect(fake.calls).toHaveLength(3);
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

            expect(errors.length).toBeGreaterThan(0);
            expect(inspect([errors, statuses, connection], { depth: 10, showHidden: true })).not.toContain('SENTINEL');
        }
    });
});
