/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { StateAdapter } from 'chat';
import { LockService } from '@chamvi/core';
import type { ILockService } from '@chamvi/core';
import { MemoryLockRepository, MemoryRegistry } from '@chamvi/store-memory';
import { ControllableClock } from '@chamvi/test-kit';
import { describe, expect, it } from 'vitest';
import { createTelegramApi } from '../../../src/telegram/api.ts';
import { createTelegramConnection } from '../../../src/telegram/connection.ts';
import {
    TELEGRAM_API_URL,
    TELEGRAM_HAND_OVER_TIMEOUT_MS,
    TELEGRAM_POLL_LOCK_PREFIX,
    TELEGRAM_POLL_LOCK_RETRY_MS,
    TELEGRAM_POLL_LOCK_TTL_MS,
    TELEGRAM_RELEASE_TIMEOUT_MS,
    TELEGRAM_REQUEST_TIMEOUT_MS,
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

const KEY = `telegram-poll:${BOT.id}`;

const OFFSET_KEY = `chamvi:telegram:offset:${BOT.id}`;

const MINUTE = 60_000;

type LockCall = {
    method: 'acquire' | 'renew' | 'release';
    key: string;
    owner: string
};

/** The replicas of one deployment: one clock, one store, one Chat state. */
function createDeployment() {
    const clock = new ControllableClock();
    const service = new LockService({ repository: new MemoryLockRepository({ registry: new MemoryRegistry() }), clock });
    const state: StateAdapter = createMemoryState();

    // started before, nothing received
    void state.set(OFFSET_KEY, 0);

    const createReplica = (input: {
        /** Its own fetch to the shared Bot API, so its calls are told apart. */
        fake: FakeBotApi;
        token?: string;
        lock?: Partial<ILockService>;
        options?: Partial<TelegramConnectionOptions>;
    }) => {
        const methods: string[] = [];
        const lockCalls: LockCall[] = [];
        const errors: { code?: string; message: string }[] = [];
        const statuses: TelegramConnectionStatus[] = [];
        const batches: number[][] = [];
        const lockOf = <K extends LockCall['method']>(method: K): ILockService[K] => ((key: string, owner: string, ttlMs: number) => {
            lockCalls.push({
                method,
                key,
                owner,
            });

            const target = input.lock?.[method] ?? service[method].bind(service);

            return (target as (...args: unknown[]) => unknown)(key, owner, ttlMs);
        }) as ILockService[K];
        const connection = createTelegramConnection({
            api: createTelegramApi({
                apiUrl: TELEGRAM_API_URL,
                token: async () => input.token ?? SENTINEL_TOKEN,
                fetch: ((url: string, init?: RequestInit) => {
                    methods.push(url.split('/').at(-1)!);

                    return input.fake.fetch(url, init);
                }) as typeof fetch,
            }),
            state,
            // no jitter
            random: () => 0.5,
            lock: {
                service: {
                    acquire: lockOf('acquire'),
                    renew: lockOf('renew'),
                    release: lockOf('release'),
                },
            },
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

        return {
            connection,
            methods,
            lockCalls,
            errors,
            statuses,
            batches,
            polls: () => methods.filter((method) => method === 'getUpdates').length,
            connect: async () => {
                await connection.connect({ signal: new AbortController().signal, clock });
                await settle();
            },
        };
    };

    return {
        clock,
        service,
        state,
        createReplica,
        /** Moves the clock in steps, so what a timer starts runs before the next one. */
        advance: async (ms: number, step = 1000) => {
            for (let left = ms; left > 0; left -= step) {
                clock.advance(Math.min(step, left));
                await settle(3);
            }
        },
    };
}

function updateOf(id: number) {
    return telegramUpdate(id, telegramMessage({ message_id: id }));
}

describe('the poll lock', () => {
    it('pins the lock prefix, TTL and retry values', () => {
        expect(TELEGRAM_POLL_LOCK_PREFIX).toBe('telegram-poll:');
        expect(TELEGRAM_POLL_LOCK_TTL_MS).toBe(90_000);
        expect(TELEGRAM_POLL_LOCK_RETRY_MS).toBe(10_000);
    });

    it('takes telegram-poll:<bot id> before the first getUpdates and never a key starting with connection:', async () => {
        const acquired = Promise.withResolvers<number | undefined>();
        const { createReplica } = createDeployment();
        const replica = createReplica({ fake: createFakeBotApi(), lock: { acquire: () => acquired.promise } });

        await replica.connect();
        expect(replica.methods).toEqual(['getMe']);
        expect(replica.lockCalls).toMatchObject([{ method: 'acquire', key: KEY }]);

        acquired.resolve(1);
        await settle();
        expect(replica.methods).toEqual(['getMe', 'getUpdates', 'getUpdates']);
        expect(replica.lockCalls.every((call) => call.key === KEY)).toBe(true);
    });

    it('a second connection of the same bot is held-elsewhere, calls getMe only, and keeps retrying every 10 s past any attempt cap', async () => {
        const { createReplica, advance } = createDeployment();
        const fake = createFakeBotApi();
        const a = createReplica({ fake });
        const b = createReplica({ fake });

        await a.connect();
        await b.connect();
        expect(b.connection.status()).toBe('held-elsewhere');

        for (let i = 0; i < 60; i++) {
            await advance(30_000);
            // Telegram ends a long poll after its 30 s
            fake.idle();
        }

        expect(a.connection.status()).toBe('connected');
        expect(b.methods).toEqual(['getMe']);
        expect(b.statuses).toEqual(['connecting', 'held-elsewhere']);
        expect(b.errors).toEqual([]);

        const attempts = b.lockCalls.filter((call) => call.method === 'acquire').length;

        // 30 min at 10 s
        expect(attempts).toBe(181);
    });

    it('two connections with different tokens both poll', async () => {
        const { createReplica } = createDeployment();
        const other = {
            ...BOT,
            id: 654321,
            username: 'other_bot',
        };
        const a = createReplica({ fake: createFakeBotApi() });
        const b = createReplica({ fake: createFakeBotApi({ token: '654321:other', me: other }), token: '654321:other' });

        await a.connect();
        await b.connect();
        expect([a.connection.status(), b.connection.status()]).toEqual(['connected', 'connected']);
    });

    it('renews every 30 s while polling and during a long hand-over', async () => {
        const handOver = Promise.withResolvers<void>();
        const {
            createReplica,
            advance,
            service,
            state,
        } = createDeployment();
        const fake = createFakeBotApi();
        const a = createReplica({ fake, options: { onUpdates: () => handOver.promise } });
        const b = createReplica({ fake });

        await a.connect();
        await b.connect();
        await advance(30_000);
        expect(a.lockCalls.filter((call) => call.method === 'renew')).toHaveLength(1);

        fake.deliver(updateOf(10));
        await settle();

        for (let i = 0; i < 18; i++) {
            await advance(10_000);
            expect(await service.holds(KEY, a.lockCalls[0]!.owner)).toBe(true);
        }

        expect(a.lockCalls.filter((call) => call.method === 'renew')).toHaveLength(7);
        expect(b.connection.status()).toBe('held-elsewhere');

        handOver.resolve();
        await settle();
        expect(await state.get(OFFSET_KEY)).toBe(11);
    });

    it.each([
        ['is refused', async () => false],
        ['throws', () => Promise.reject(new Error('down'))],
        ['never settles', () => Promise.withResolvers<boolean>().promise],
    ])('a failed renew aborts the poll, is held-elsewhere, and polls again once it holds the lock (the renew %s)', async (_name, failing) => {
        const {
            createReplica,
            advance,
            service,
            state,
        } = createDeployment();
        const fake = createFakeBotApi();
        let isFailing = true;
        const signals: AbortSignal[] = [];
        const a = createReplica({
            fake,
            lock: { renew: (...args) => (isFailing ? failing() : service.renew(...args)) },
            options: {
                onUpdates: (_updates, _bot, signal) => {
                    signals.push(signal);

                    return signals.length === 1 ? Promise.withResolvers<void>().promise : Promise.resolve();
                },
            },
        });

        await a.connect();
        fake.deliver(updateOf(10));
        await settle();
        await advance(30_000);
        // a renew without an answer is given up well before the lease expires
        await advance(30_000);
        isFailing = false;

        expect(signals[0]?.aborted).toBe(true);
        expect(a.statuses.slice(0, 3)).toEqual(['connecting', 'connected', 'held-elsewhere']);
        expect(a.errors[0]).toMatchObject({ code: 'telegram_connection' });

        for (let i = 0; i < 5; i++) {
            await advance(30_000);
            fake.idle();
            await settle();
        }

        // the batch in hand-over was not saved: it came again
        expect(signals.length).toBeGreaterThan(1);
        expect(a.connection.status()).toBe('connected');
        expect(await state.get(OFFSET_KEY)).toBe(11);
        expect(await service.holds(KEY, a.lockCalls.at(-1)!.owner)).toBe(true);
    });

    it('a holder whose lease ran out unnoticed (a suspended process) saves no offset and polls no more', async () => {
        const handOver = Promise.withResolvers<void>();
        const {
            createReplica,
            clock,
            state,
            service,
        } = createDeployment();
        const fake = createFakeBotApi();
        const a = createReplica({
            fake,
            lock: { renew: () => Promise.withResolvers<boolean>().promise },
            options: { onUpdates: () => handOver.promise },
        });

        await a.connect();
        fake.deliver(updateOf(10));
        await settle();

        // one jump: the lease is over before anything of the poll ran
        clock.advance(TELEGRAM_POLL_LOCK_TTL_MS);
        await expect(service.acquire(KEY, 'other', TELEGRAM_POLL_LOCK_TTL_MS)).resolves.toBeDefined();
        handOver.resolve();
        await settle();

        expect(await state.get(OFFSET_KEY)).toBe(0);
        expect(a.polls()).toBe(2);
        expect(a.connection.status()).toBe('held-elsewhere');
    });

    it('the waiting connection takes over within a retry after the holder closed, and starts from the offset the holder saved', async () => {
        const { createReplica, advance } = createDeployment();
        const fake = createFakeBotApi();
        const a = createReplica({ fake });
        const b = createReplica({ fake });

        await a.connect();
        await b.connect();
        fake.deliver(updateOf(10));
        await settle();
        await a.connection.close();
        await advance(12_500, 500);

        expect(b.polls()).toBe(2);
        expect(fake.callsOf('getUpdates').at(-1)?.payload.offset).toBe(11);
        expect(b.statuses).toEqual(['connecting', 'held-elsewhere', 'connecting', 'connected']);

        fake.deliver(updateOf(11));
        await settle();
        expect(a.batches).toEqual([[10]]);
        expect(b.batches).toEqual([[11]]);
    });

    it('takes over after the holder died without a release, once the TTL passed', async () => {
        const {
            createReplica,
            advance,
            service,
        } = createDeployment();
        const fake = createFakeBotApi();
        const b = createReplica({ fake });

        // the lease a dead process left
        await service.acquire(KEY, 'dead', TELEGRAM_POLL_LOCK_TTL_MS);
        await b.connect();
        await advance(TELEGRAM_POLL_LOCK_TTL_MS - 1000);
        expect(b.polls()).toBe(0);
        await advance(1000 + 12_500, 500);
        expect(b.polls()).toBe(2);
    });

    it('close releases the lock; a failing release is reported and close still resolves', async () => {
        const { createReplica, service } = createDeployment();
        const a = createReplica({ fake: createFakeBotApi() });

        await a.connect();
        await a.connection.close();
        expect(await service.holds(KEY, a.lockCalls[0]!.owner)).toBe(false);
        expect(a.errors).toEqual([]);

        const b = createReplica({ fake: createFakeBotApi(), lock: { release: () => Promise.reject(new Error('down')) } });

        await b.connect();
        await expect(b.connection.close()).resolves.toBeUndefined();
        expect(b.errors).toMatchObject([{ code: 'telegram_connection' }]);
    });

    it('close releases the lock at its bound when a hand-over ignores the abort, and resolves there when the release hangs', async () => {
        const {
            createReplica,
            clock,
            service,
        } = createDeployment();
        const fake = createFakeBotApi();
        const a = createReplica({ fake, options: { onUpdates: () => Promise.withResolvers<void>().promise } });

        await a.connect();
        fake.deliver(updateOf(10));
        await settle();

        const closing = a.connection.close();

        await settle();
        // the batch may still be starting runs: no other replica gets it yet
        expect(await service.holds(KEY, a.lockCalls[0]!.owner)).toBe(true);
        clock.advance(TELEGRAM_SHUTDOWN_TIMEOUT_MS);
        await closing;
        // already released: the next chat finds it free
        expect(await service.holds(KEY, a.lockCalls[0]!.owner)).toBe(false);

        const b = createReplica({ fake, lock: { release: () => Promise.withResolvers<void>().promise } });

        await b.connect();

        const closingB = b.connection.close();

        await settle();
        clock.advance(TELEGRAM_SHUTDOWN_TIMEOUT_MS);
        await settle();
        clock.advance(TELEGRAM_RELEASE_TIMEOUT_MS);
        await expect(closingB).resolves.toBeUndefined();
    });

    it('gives a lease that arrives after the close back', async () => {
        const acquired = Promise.withResolvers<number | undefined>();
        const { createReplica, service } = createDeployment();
        const a = createReplica({
            fake: createFakeBotApi(),
            lock: {
                acquire: async (...args) => {
                    await acquired.promise;

                    return service.acquire(...args);
                },
            },
        });

        await a.connect();

        const closing = a.connection.close();

        acquired.resolve(undefined);
        await closing;
        await settle();
        expect(await service.holds(KEY, a.lockCalls[0]!.owner)).toBe(false);
        expect(a.lockCalls.map((call) => call.method)).toEqual(['acquire', 'release']);
        expect(a.polls()).toBe(0);
    });

    it('a bot that gave up releases the lock', async () => {
        const { createReplica, service } = createDeployment();
        const fake = createFakeBotApi();
        const a = createReplica({ fake });

        await a.connect();
        fake.fail('getUpdates', 401);
        await settle();
        expect(a.connection.status()).toBe('failed');
        expect(await service.holds(KEY, a.lockCalls[0]!.owner)).toBe(false);
    });

    it('a throwing lock service is reported once and retried', async () => {
        const {
            createReplica,
            advance,
            service,
        } = createDeployment();
        let isDown = true;
        const a = createReplica({
            fake: createFakeBotApi(),
            lock: { acquire: (...args) => (isDown ? Promise.reject(new Error('down')) : service.acquire(...args)) },
        });

        await a.connect();
        await advance(MINUTE);
        expect(a.connection.status()).toBe('disconnected');
        expect(a.errors).toMatchObject([{ code: 'telegram_connection' }]);
        expect(a.lockCalls.length).toBeGreaterThan(3);
        expect(a.polls()).toBe(0);

        isDown = false;
        await advance(12_500, 500);
        expect(a.polls()).toBe(2);
        expect(a.errors).toHaveLength(1);
    });

    it('an acquire that never answers is reported and retried, and its late grant given back', async () => {
        const late = Promise.withResolvers<void>();
        const {
            createReplica,
            advance,
            service,
        } = createDeployment();
        let calls = 0;
        const a = createReplica({
            fake: createFakeBotApi(),
            lock: {
                acquire: async (...args) => {
                    calls += 1;

                    if (calls === 1) {
                        await late.promise;
                    }

                    return service.acquire(...args);
                },
            },
        });

        await a.connect();
        await advance(TELEGRAM_REQUEST_TIMEOUT_MS);
        expect(a.connection.status()).toBe('disconnected');
        expect(a.errors).toMatchObject([{ code: 'telegram_connection' }]);

        late.resolve();
        await settle();
        expect(await service.holds(KEY, a.lockCalls[0]!.owner)).toBe(false);
        expect(a.lockCalls.at(-1)).toEqual({
            method: 'release',
            key: KEY,
            owner: a.lockCalls[0]!.owner,
        });

        await advance(TELEGRAM_POLL_LOCK_RETRY_MS);
        expect(a.connection.status()).toBe('connected');

        // no renewal chain of the late lease
        await advance(35_000);
        expect(a.lockCalls.filter((call) => call.method === 'renew' && call.owner === a.lockCalls[0]!.owner)).toEqual([]);
        expect(a.errors).toHaveLength(1);
    });

    it('a close while an acquire hangs ends within the stop bound', async () => {
        const { createReplica, clock } = createDeployment();
        const a = createReplica({ fake: createFakeBotApi(), lock: { acquire: () => Promise.withResolvers<number>().promise } });

        await a.connect();
        expect(a.lockCalls.map((call) => call.method)).toEqual(['acquire']);

        let isClosed = false;

        void a.connection.close().then(() => {
            isClosed = true;
        });
        await settle();
        // a grant may still arrive and would have to be given back
        expect(isClosed).toBe(false);

        clock.advance(TELEGRAM_SHUTDOWN_TIMEOUT_MS);
        await settle();
        clock.advance(TELEGRAM_RELEASE_TIMEOUT_MS);
        await settle();
        expect(isClosed).toBe(true);
        expect(a.connection.status()).toBe('stopped');
        expect(a.polls()).toBe(0);
    });

    it('a close does not wait for an acquire that was given up', async () => {
        const { createReplica, advance } = createDeployment();
        const a = createReplica({ fake: createFakeBotApi(), lock: { acquire: () => Promise.withResolvers<number>().promise } });

        await a.connect();
        await advance(TELEGRAM_REQUEST_TIMEOUT_MS);

        let isClosed = false;

        void a.connection.close().then(() => {
            isClosed = true;
        });
        // the clock stands still
        await settle();
        expect(isClosed).toBe(true);
    });

    it('a hand-over that never settles gives the lock up, and another replica hands the batch over', async () => {
        const {
            createReplica,
            advance,
            state,
        } = createDeployment();
        const fake = createFakeBotApi();
        const a = createReplica({ fake, options: { onUpdates: () => Promise.withResolvers<void>().promise } });
        const b = createReplica({ fake });

        await a.connect();
        await b.connect();
        fake.deliver(updateOf(10));
        await settle();
        await advance(TELEGRAM_HAND_OVER_TIMEOUT_MS);
        expect(a.connection.status()).toBe('disconnected');
        expect(a.errors).toMatchObject([{ code: 'telegram_connection' }]);
        // still held while the hand-over may end
        expect(b.connection.status()).toBe('held-elsewhere');

        // the wait for it, then b's next acquire; a backs off longer than that
        await advance(TELEGRAM_SHUTDOWN_TIMEOUT_MS + TELEGRAM_POLL_LOCK_RETRY_MS);
        await settle();
        expect(b.batches).toEqual([[10]]);
        expect(await state.get(OFFSET_KEY)).toBe(11);
        await advance(TELEGRAM_POLL_LOCK_RETRY_MS + 1000);
        expect(a.connection.status()).toBe('held-elsewhere');
    });

    it('after a lost lock the batch is handed over again only once the abandoned hand-over ended', async () => {
        const first = Promise.withResolvers<void>();
        const {
            createReplica,
            advance,
            service,
        } = createDeployment();
        const fake = createFakeBotApi();
        let renewals = 0;
        let calls = 0;
        const a = createReplica({
            fake,
            lock: {
                renew: async (...args) => {
                    renewals += 1;

                    return renewals === 1 ? false : service.renew(...args);
                },
            },
            options: {
                onUpdates: () => {
                    calls += 1;

                    return calls === 1 ? first.promise : Promise.resolve();
                },
            },
        });

        await a.connect();
        fake.deliver(updateOf(10));
        await settle();
        await advance(30_000 + 10_000);
        expect(a.connection.status()).toBe('held-elsewhere');
        expect(calls).toBe(1);

        first.resolve();
        await settle();
        expect(calls).toBe(2);
        expect(a.connection.status()).toBe('connected');
    });

    it('every acquire has its own owner, so a release that ends late never frees a later lease', async () => {
        const stuck = Promise.withResolvers<void>();
        const {
            createReplica,
            clock,
            service,
        } = createDeployment();
        const fake = createFakeBotApi();
        let releases = 0;
        const a = createReplica({
            fake,
            lock: {
                release: async (...args) => {
                    releases += 1;

                    if (releases === 1) {
                        await stuck.promise;
                    }

                    await service.release(...args);
                },
            },
        });

        await a.connect();

        const closing = a.connection.close();

        await settle();
        clock.advance(TELEGRAM_SHUTDOWN_TIMEOUT_MS);
        await settle();
        clock.advance(TELEGRAM_RELEASE_TIMEOUT_MS);
        await closing;

        // the first lease ran out, the same connection holds the lock again
        clock.advance(TELEGRAM_POLL_LOCK_TTL_MS);
        await a.connect();

        const { owner } = a.lockCalls.findLast((call) => call.method === 'acquire')!;

        expect(await service.holds(KEY, owner)).toBe(true);
        stuck.resolve();
        await settle();
        expect(await service.holds(KEY, owner)).toBe(true);
    });

    it('names the given owner in the lease', async () => {
        const { createReplica, service } = createDeployment();
        const owners: string[] = [];
        const a = createReplica({
            fake: createFakeBotApi(),
            options: {
                lock: {
                    owner: 'replica-1',
                    service: {
                        acquire: (key, owner, ttlMs) => {
                            owners.push(owner);

                            return service.acquire(key, owner, ttlMs);
                        },
                        renew: service.renew.bind(service),
                        release: service.release.bind(service),
                    },
                },
            },
        });

        await a.connect();
        expect(owners).toEqual([expect.stringMatching(/^replica-1:./)]);
    });
});
