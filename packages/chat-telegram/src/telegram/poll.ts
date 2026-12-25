/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { TelegramUpdate } from '@chat-adapter/telegram';
import { ChamviError } from '@chamvi/errors';
import { isObject } from 'smob';
import { TelegramRequestError } from '../errors/index.ts';
import {
    TELEGRAM_AUTH_ERROR_CODE,
    TELEGRAM_HAND_OVER_TIMEOUT_MS,
    TELEGRAM_OFFSET_KEY_PREFIX,
    TELEGRAM_POLL_DEADLINE_MS,
    TELEGRAM_POLL_INTERVAL_MIN_MS,
    TELEGRAM_POLL_LIMIT,
    TELEGRAM_POLL_LOCK_PREFIX,
    TELEGRAM_POLL_LOCK_RETRY_MS,
    TELEGRAM_POLL_TIMEOUT_SECONDS,
    TELEGRAM_REQUEST_TIMEOUT_MS,
    TELEGRAM_RETRY_AFTER_MAX_MS,
    TELEGRAM_SHUTDOWN_TIMEOUT_MS,
    TELEGRAM_TOKEN_REFUSED_STATUSES,
} from './constants.ts';
import {
    describeTelegramFailure,
    jitterTelegramDelay,
    readTelegramBatch,
    telegramBackoffMs,
    telegramConnectionError,
    waitTelegramDelay,
    withTelegramDeadline,
} from './helpers.ts';
import { TelegramPollLease } from './lease.ts';
import type { ITelegramApi, TelegramBot, TelegramPollContext } from './types.ts';

/**
 * (verify) 409 is not in the Bot API documentation. Telegram's server
 * (tdlib/telegram-bot-api, Client.cpp) answers it to the older of two
 * getUpdates calls and to any call while a webhook is set. Either side may
 * get it here, so it always backs off and never gives up.
 */
const CONFLICT_STATUS = 409;

const RATE_LIMIT_STATUS = 429;

const CONFLICT = 'Telegram refused getUpdates with a conflict: another process polls this bot, or a webhook is set for it.';

/**
 * The getUpdates loop of one connect. The offset rule: a batch is handed
 * over, then `highest update_id + 1` is saved, and the next getUpdates carries
 * it, which confirms the batch at Telegram. A stop or a crash before that call
 * gets the batch again (at least once; intake's idempotency key drops what was
 * accepted). A hand-over that failed is reported and passed, so no update
 * blocks the ones behind it; one that did not settle in time is not known to
 * have failed, so it is given up unsaved, with the lock.
 *
 * A bot without a saved offset starts for the first time: it skips what was
 * sent before (see skipBacklog()) and saves where that ends.
 *
 * With `lock` it polls only while it holds the bot's lock. A lost lease ends
 * the call in flight and gives the batch up unsaved; the loop then acquires
 * anew and reads the offset again, which another replica may have moved.
 */
export class TelegramPoll {
    protected ctx: TelegramPollContext;

    /** Pinned to the bot of getMe: a poll with another bot's token would confirm its updates by this one's offset. */
    protected api: ITelegramApi;

    /** The lease to release at the end; undefined without `lock`, and once it was given up. */
    protected lease?: TelegramPollLease;

    /** Calls and hand-overs that did not settle yet, also those the loop gave up on. */
    protected pending = new Set<Promise<unknown>>();

    /** Failed calls in a row, of any kind: the backoff's attempt. */
    protected streak = 0;

    /** Hand-overs in a row that did not settle: their own backoff, as polls succeed in between. */
    protected hangs = 0;

    /** What was reported since it last worked. */
    protected reported = new Set<string>();

    constructor(ctx: TelegramPollContext) {
        this.ctx = ctx;
        this.api = ctx.options.api.pinned();
    }

    /** Runs until the signal aborts or nothing retries, and until what it called settled; never rejects. */
    async run(): Promise<void> {
        try {
            const bot = await this.identify();

            if (bot) {
                await this.serve(bot);
            }
        } catch (error) {
            if (!this.ctx.signal.aborted) {
                this.fail(telegramConnectionError(`The Telegram poll ended on an unexpected error (${Error.isError(error) ? error.name : typeof error}).`));
            }
        }

        // the lock covers what is still running: no other replica gets the batch meanwhile
        await this.settled();
        await this.release();
    }

    /** Releases the lock, also while something that ignores the abort is running. */
    async release(): Promise<void> {
        await this.lease?.release();
    }

    /** Resolves once no call and no hand-over is running. */
    protected async settled(): Promise<void> {
        await Promise.allSettled(this.pending);
    }

    protected track<T>(work: Promise<T>): Promise<T> {
        const forget = () => {
            this.pending.delete(work);
        };

        this.pending.add(work);
        work.then(forget, forget);

        return work;
    }

    /** Work past its bound had its time: it is not waited for again when the loop ends. */
    protected async bounded<T>(signal: AbortSignal, ms: number, work: (signal: AbortSignal) => Promise<T>): Promise<T> {
        let tracked: Promise<T> | undefined;

        try {
            return await withTelegramDeadline(this.ctx.clock, signal, ms, (inner) => {
                tracked = this.track(work(inner));

                return tracked;
            });
        } catch (error) {
            if (tracked && !signal.aborted) {
                this.pending.delete(tracked);
            }

            throw error;
        }
    }

    /** A Bot API call; a missed deadline is a call without an answer. */
    protected async call(method: string, payload: Record<string, unknown> | undefined, ms: number, signal: AbortSignal): Promise<unknown> {
        try {
            return await this.bounded(signal, ms, (inner) => this.api.call<unknown>(method, payload, inner));
        } catch (error) {
            signal.throwIfAborted();

            throw error instanceof TelegramRequestError ?
                error :
                new TelegramRequestError({ message: `Telegram did not answer ${method} within ${ms}ms.`, method });
        }
    }

    /** Waits for an abandoned hand-over, so its batch is not handed over twice at a time; past the bound it is forgotten. */
    protected async settleAbandoned(): Promise<void> {
        const { clock, signal } = this.ctx;

        try {
            await withTelegramDeadline(clock, signal, TELEGRAM_SHUTDOWN_TIMEOUT_MS, () => this.settled());
        } catch {
            signal.throwIfAborted();
            this.pending.clear();
        }
    }

    protected reportOnce(key: string, error: ChamviError) {
        if (this.reported.has(key)) {
            return;
        }

        this.reported.add(key);
        this.ctx.report(error);
    }

    protected fail(error: ChamviError) {
        this.ctx.onStatus('failed');
        this.ctx.report(error);
    }

    protected succeed() {
        this.streak = 0;
        this.reported.delete('call');
        this.reported.delete('conflict');
        this.reported.delete('rate');
    }

    /** The bot of getMe, retried; undefined when nothing retries. */
    protected async identify(): Promise<TelegramBot | undefined> {
        const { signal } = this.ctx;

        for (;;) {
            // no bot is known yet: each attempt takes the token's
            this.api = this.ctx.options.api.pinned();

            try {
                const me = await this.call('getMe', undefined, TELEGRAM_REQUEST_TIMEOUT_MS, signal);

                if (!isObject(me) || !Number.isSafeInteger(me.id) || typeof me.username !== 'string' || me.username.length === 0) {
                    throw telegramConnectionError('Telegram answered getMe without a bot id and username.');
                }

                const bot = { id: String(me.id), username: me.username };

                this.succeed();
                this.ctx.onBot(bot);

                return bot;
            } catch (error) {
                signal.throwIfAborted();

                if (!await this.recover(error, signal)) {
                    return undefined;
                }
            }
        }
    }

    /** Polls, under the lock if there is one, until the signal aborts (rejects) or nothing retries. */
    protected async serve(bot: TelegramBot): Promise<void> {
        const {
            clock,
            lock,
            random,
            signal,
        } = this.ctx;

        for (;;) {
            const lease = lock && await this.hold(bot, lock);
            let isGivenUp = false;

            if (lease) {
                this.ctx.onStatus('connecting');
            }

            try {
                isGivenUp = await this.poll(bot, lease ? AbortSignal.any([signal, lease.lost]) : signal);

                if (!isGivenUp) {
                    return;
                }
            } catch (error) {
                signal.throwIfAborted();

                if (!lease?.lost.aborted) {
                    throw error;
                }

                this.ctx.onStatus('held-elsewhere');
                this.ctx.report(telegramConnectionError('The Telegram poll lock was lost; the poll ends and waits for the lock again.'));
            }

            await this.settleAbandoned();

            try {
                // also a lost one: after a renewal without an answer it may still be held, and block the next acquire
                await withTelegramDeadline(clock, signal, TELEGRAM_REQUEST_TIMEOUT_MS, () => this.release());
            } catch {
                signal.throwIfAborted();
            }

            delete this.lease;

            if (isGivenUp) {
                const delay = telegramBackoffMs(this.hangs - 1, random);

                // with a lock longer than the others wait between two acquires, so one of them gets it first
                await waitTelegramDelay(clock, signal, lease ? Math.max(delay, 2 * TELEGRAM_POLL_LOCK_RETRY_MS) : delay);
            }
        }
    }

    /** Acquires the bot's lock, however long that takes; rejects once the signal aborts. */
    protected async hold(bot: TelegramBot, lock: NonNullable<TelegramPollContext['lock']>): Promise<TelegramPollLease> {
        const {
            clock,
            random,
            report,
            signal,
        } = this.ctx;

        for (;;) {
            const lease = new TelegramPollLease({
                ...lock,
                key: `${TELEGRAM_POLL_LOCK_PREFIX}${bot.id}`,
                clock,
                report,
            });

            this.lease = lease;

            try {
                const isHeld = await withTelegramDeadline(clock, signal, TELEGRAM_REQUEST_TIMEOUT_MS, () => lease.acquire());

                this.reported.delete('lock');

                if (isHeld) {
                    return lease;
                }

                this.ctx.onStatus('held-elsewhere');
            } catch (error) {
                signal.throwIfAborted();
                // not awaited: it gives back what an acquire without an answer is granted late
                void lease.release();
                delete this.lease;
                this.ctx.onStatus('disconnected');
                this.reportOnce('lock', telegramConnectionError('Acquiring the Telegram poll lock failed; it is tried again.', error));
            }

            await waitTelegramDelay(clock, signal, jitterTelegramDelay(TELEGRAM_POLL_LOCK_RETRY_MS, random));
        }
    }

    /** Rejects once `signal` aborted, or the lease ran out without anyone noticing. */
    protected assertPolling(signal: AbortSignal) {
        this.lease?.check();
        signal.throwIfAborted();
    }

    /**
     * Polls until `signal` aborts (rejects with its reason). Resolves false
     * when nothing retries, true when a hand-over was given up.
     */
    protected async poll(bot: TelegramBot, signal: AbortSignal): Promise<boolean> {
        let offset = await this.begin(bot, signal);

        if (offset === undefined) {
            return false;
        }

        // Until this loop's first success every poll is answered at once: the status waits for no long poll. After it
        // none is, also not the one after a failure: answered at once, that would reset the backoff of two processes
        // that keep ending each other's poll.
        let isShort = true;

        for (;;) {
            this.assertPolling(signal);

            const startedAt = this.ctx.clock.now();
            let batch: TelegramUpdate[];

            try {
                batch = await this.getUpdates({
                    // 0: no update was received yet
                    ...(offset > 0 ? { offset } : {}),
                    limit: TELEGRAM_POLL_LIMIT,
                    timeout: isShort ? 0 : TELEGRAM_POLL_TIMEOUT_SECONDS,
                }, signal);
            } catch (error) {
                signal.throwIfAborted();

                if (!await this.recover(error, signal)) {
                    return false;
                }

                continue;
            }

            this.assertPolling(signal);
            this.succeed();
            this.ctx.onStatus('connected');

            if (batch.length === 0) {
                const early = isShort ? 0 : startedAt + TELEGRAM_POLL_INTERVAL_MIN_MS - this.ctx.clock.now();

                isShort = false;

                if (early > 0) {
                    await waitTelegramDelay(this.ctx.clock, signal, early);
                }

                continue;
            }

            isShort = false;

            if (!await this.handOver(batch, bot, signal)) {
                return true;
            }

            // not the maximum with the previous one: after a week without updates Telegram picks a new id, also a lower one
            offset = batch.at(-1)!.update_id + 1;

            try {
                await this.writeOffset(bot, offset, signal);
                this.reported.delete('offset');
            } catch (error) {
                signal.throwIfAborted();
                // the next getUpdates confirms the batch all the same
                this.reportOnce('offset', telegramConnectionError('Saving the Telegram offset failed; the poll goes on with it in memory.', error));
            }
        }
    }

    /**
     * The offset to start from, 0 for none; undefined when nothing retries.
     * It waits for the state: without it a first start (skip what is there)
     * is not told from a restart (hand it over).
     */
    protected async begin(bot: TelegramBot, signal: AbortSignal): Promise<number | undefined> {
        let first: number | undefined;

        for (;;) {
            this.assertPolling(signal);

            try {
                if (first === undefined) {
                    const stored = await this.readOffset(bot, signal);

                    if (stored !== undefined) {
                        return stored;
                    }

                    first = await this.skipBacklog(signal);
                    this.assertPolling(signal);
                }

                try {
                    await this.writeOffset(bot, first, signal);
                } catch (error) {
                    throw telegramConnectionError('Saving the first Telegram offset failed; it is tried again.', error);
                }

                return first;
            } catch (error) {
                signal.throwIfAborted();

                if (!await this.recover(error, signal)) {
                    return undefined;
                }
            }
        }
    }

    /**
     * One past the newest pending update, 0 when there is none. A negative
     * offset starts that many updates from the end, and "all previous updates
     * will be forgotten" (getUpdates in the Bot API documentation). The newest
     * one is confirmed by the next poll, as any other.
     */
    protected async skipBacklog(signal: AbortSignal): Promise<number> {
        const [newest] = await this.getUpdates({
            offset: -1,
            limit: 1,
            timeout: 0,
        }, signal);

        this.succeed();
        this.ctx.onStatus('connected');

        return newest ? newest.update_id + 1 : 0;
    }

    protected async getUpdates(
        payload: {
            offset?: number;
            limit: number;
            timeout: number
        },
        signal: AbortSignal,
    ): Promise<TelegramUpdate[]> {
        const answer = await this.call('getUpdates', { ...payload, allowed_updates: ['message'] }, TELEGRAM_POLL_DEADLINE_MS, signal);
        const batch = readTelegramBatch(answer);

        if (!batch) {
            // nothing in it moves the offset: asking at once would get the same again
            throw telegramConnectionError('Telegram answered getUpdates without a usable update.');
        }

        return batch;
    }

    /**
     * True when the batch was handed over or passed, false when it was given
     * up at its bound (then it may still run). Rejects with the signal's
     * reason, also when it settled as that aborted.
     */
    protected async handOver(batch: TelegramUpdate[], bot: TelegramBot, signal: AbortSignal): Promise<boolean> {
        let inner = signal;

        try {
            await withTelegramDeadline(this.ctx.clock, signal, TELEGRAM_HAND_OVER_TIMEOUT_MS, (bounded) => {
                inner = bounded;

                return this.track((async () => this.ctx.options.onUpdates(batch, bot, bounded))());
            });
        } catch (error) {
            signal.throwIfAborted();

            if (!inner.aborted) {
                // its text could repeat a message
                this.ctx.report(telegramConnectionError(`Handing over ${batch.length} Telegram update(s) failed (${Error.isError(error) ? error.name : typeof error}); they are passed.`));
            }
        }

        this.assertPolling(signal);

        if (inner.aborted) {
            this.hangs += 1;
            this.ctx.onStatus('disconnected');
            this.reportOnce('hand-over', telegramConnectionError(`Handing over Telegram updates did not end within ${TELEGRAM_HAND_OVER_TIMEOUT_MS}ms; they are given up and fetched again.`));

            return false;
        }

        this.hangs = 0;
        this.reported.delete('hand-over');

        return true;
    }

    /** The saved offset, undefined on a first start; a malformed one counts as 0, so nothing is skipped for it. */
    protected async readOffset(bot: TelegramBot, signal: AbortSignal): Promise<number | undefined> {
        let offset: unknown;

        try {
            offset = await this.bounded(signal, TELEGRAM_REQUEST_TIMEOUT_MS, async () => this.ctx.options.state.get<unknown>(`${TELEGRAM_OFFSET_KEY_PREFIX}${bot.id}`));
        } catch (error) {
            throw telegramConnectionError('Reading the Telegram offset failed; it is tried again.', error);
        }

        if (offset === null || offset === undefined) {
            return undefined;
        }

        return Number.isSafeInteger(offset) && offset as number > 0 ? offset as number : 0;
    }

    protected async writeOffset(bot: TelegramBot, offset: number, signal: AbortSignal): Promise<void> {
        await this.bounded(signal, TELEGRAM_REQUEST_TIMEOUT_MS, async () => this.ctx.options.state.set(`${TELEGRAM_OFFSET_KEY_PREFIX}${bot.id}`, offset));
    }

    /**
     * After a failed call: false for a refused token, which nothing retries,
     * else true once the wait is over. Any other status is retried, also a
     * 4xx: a proxy may answer it during an outage.
     */
    protected async recover(error: unknown, signal: AbortSignal): Promise<boolean> {
        const refusal = error instanceof TelegramRequestError ? error : undefined;

        if (refusal?.code === TELEGRAM_AUTH_ERROR_CODE || TELEGRAM_TOKEN_REFUSED_STATUSES.includes(refusal?.status)) {
            this.fail(new ChamviError({
                code: TELEGRAM_AUTH_ERROR_CODE,
                message: refusal?.code === TELEGRAM_AUTH_ERROR_CODE ? refusal.message : 'Telegram refused the bot token.',
            }));

            return false;
        }

        const status = refusal?.status;

        let delay = telegramBackoffMs(this.streak, this.ctx.random);

        this.streak += 1;

        this.ctx.onStatus('disconnected');

        if (status === CONFLICT_STATUS) {
            this.reportOnce('conflict', telegramConnectionError(CONFLICT));
        } else if (status === RATE_LIMIT_STATUS) {
            this.reportOnce('rate', telegramConnectionError('Telegram limits the rate of the bot (429); the poll waits as long as it asks.'));
            delay = Math.max(delay, Math.min(TELEGRAM_RETRY_AFTER_MAX_MS, (refusal?.retryAfterSeconds ?? 0) * 1000));
        } else {
            this.reportOnce('call', describeTelegramFailure(error));
        }

        await waitTelegramDelay(this.ctx.clock, signal, delay);

        return true;
    }
}
