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
    TELEGRAM_OFFSET_KEY_PREFIX,
    TELEGRAM_POLL_DEADLINE_MS,
    TELEGRAM_POLL_INTERVAL_MIN_MS,
    TELEGRAM_POLL_LIMIT,
    TELEGRAM_POLL_LOCK_PREFIX,
    TELEGRAM_POLL_LOCK_RETRY_MS,
    TELEGRAM_POLL_TIMEOUT_SECONDS,
    TELEGRAM_RECONNECT,
    TELEGRAM_REQUEST_TIMEOUT_MS,
    TELEGRAM_RETRY_AFTER_MAX_MS,
    TELEGRAM_TOKEN_REFUSED_STATUSES,
} from './constants.ts';
import {
    jitterTelegramDelay,
    telegramBackoffMs,
    telegramConnectionError,
    untilTelegramAborted,
    waitTelegramDelay,
    withTelegramDeadline,
} from './helpers.ts';
import { TelegramPollLease } from './lease.ts';
import type { TelegramBot, TelegramPollContext } from './types.ts';

/**
 * (verify) 409 is not in the Bot API documentation. Telegram's server
 * (tdlib/telegram-bot-api, Client.cpp) answers it to the older of two
 * getUpdates calls and to any call while a webhook is set. Either side may
 * get it here, so it always backs off and never gives up.
 */
const CONFLICT_STATUS = 409;

const RATE_LIMIT_STATUS = 429;

const CONFLICT = 'Telegram refused getUpdates with a conflict: another process polls this bot, or a webhook is set for it.';

/** The updates with an id, in its order; undefined when the answer is no list, or a list without one of them. */
function readTelegramBatch(answer: unknown): TelegramUpdate[] | undefined {
    if (!Array.isArray(answer)) {
        return undefined;
    }

    const batch = answer
        .filter((update: unknown): update is TelegramUpdate => isObject(update) && Number.isSafeInteger(update.update_id))
        .sort((a, b) => a.update_id - b.update_id);

    return batch.length === 0 && answer.length > 0 ? undefined : batch;
}

/**
 * The getUpdates loop of one connect. The offset rule: a batch is handed
 * over, then `highest update_id + 1` is saved, and the next getUpdates carries
 * it, which confirms the batch at Telegram. A stop or a crash before that call
 * gets the batch again (at least once; intake's idempotency key drops what was
 * accepted). A hand-over that failed is reported and passed, so no update
 * blocks the ones behind it.
 *
 * With `lock` it polls only while it holds the bot's lock. A lost lease ends
 * the call in flight and gives the batch up unsaved; the loop then acquires
 * anew and reads the offset again, which another replica may have moved.
 */
export class TelegramPoll {
    protected ctx: TelegramPollContext;

    /** The lease of the last acquire; undefined without `lock`. */
    protected lease?: TelegramPollLease;

    /** Calls and hand-overs that did not settle yet, also those the loop gave up on. */
    protected pending = new Set<Promise<unknown>>();

    /** Failed calls of any kind since the last success: the backoff's attempt. */
    protected streak = 0;

    /** Failures in a row that count towards giving up. */
    protected failures = 0;

    /** What was reported since it last worked. */
    protected reported = new Set<string>();

    constructor(ctx: TelegramPollContext) {
        this.ctx = ctx;
    }

    /** Runs until the signal aborts or nothing retries, and until what it called settled; never rejects. */
    async run(): Promise<void> {
        try {
            const bot = await this.identify();

            if (bot) {
                await (this.ctx.lock ? this.pollUnderLock(bot, this.ctx.lock) : this.poll(bot, this.ctx.signal));
            }
        } catch (error) {
            if (!this.ctx.signal.aborted) {
                this.fail(telegramConnectionError(`The Telegram poll ended on an unexpected error (${Error.isError(error) ? error.name : typeof error}).`));
            }
        }

        // the lock covers what is still running: no other replica gets the batch meanwhile
        await this.settled();
        await this.lease?.release();
    }

    /** Releases the lock without waiting for what ignores the abort. */
    abandon(): void {
        void this.lease?.release();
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

    protected bounded<T>(signal: AbortSignal, ms: number, work: (signal: AbortSignal) => Promise<T>): Promise<T> {
        return withTelegramDeadline(this.ctx.clock, signal, ms, (inner) => this.track(work(inner)));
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
        this.failures = 0;
        this.reported.delete('conflict');
        this.reported.delete('rate');
    }

    /** The bot of getMe, retried; undefined when nothing retries. */
    protected async identify(): Promise<TelegramBot | undefined> {
        const { signal, options: { api } } = this.ctx;

        for (;;) {
            try {
                const me = await this.bounded(signal, TELEGRAM_REQUEST_TIMEOUT_MS, (inner) => api.call<unknown>('getMe', undefined, inner));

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

    protected async pollUnderLock(bot: TelegramBot, lock: NonNullable<TelegramPollContext['lock']>): Promise<void> {
        const { clock, signal } = this.ctx;

        for (;;) {
            const lease = await this.hold(bot, lock);

            this.ctx.onStatus('connecting');

            try {
                await this.poll(bot, AbortSignal.any([signal, lease.lost]));

                return;
            } catch (error) {
                signal.throwIfAborted();

                if (!lease.lost.aborted) {
                    throw error;
                }
            }

            this.ctx.onStatus('held-elsewhere');
            this.ctx.report(telegramConnectionError('The Telegram poll lock was lost; the poll ends and waits for the lock again.'));

            try {
                // after a renewal without an answer the lease may still be this owner's, and block its own acquire
                await withTelegramDeadline(clock, signal, TELEGRAM_REQUEST_TIMEOUT_MS, () => lease.release());
            } catch {
                signal.throwIfAborted();
            }
        }
    }

    /** Acquires the bot's lock, however long that takes; rejects once the signal aborts. */
    protected async hold(bot: TelegramBot, lock: NonNullable<TelegramPollContext['lock']>): Promise<TelegramPollLease> {
        const {
            clock, 
            signal, 
            report, 
        } = this.ctx;

        for (;;) {
            this.lease = new TelegramPollLease({
                ...lock,
                key: `${TELEGRAM_POLL_LOCK_PREFIX}${bot.id}`,
                clock,
                report,
            });

            try {
                const isHeld = await untilTelegramAborted(this.lease.acquire(), signal);

                this.reported.delete('lock');

                if (isHeld) {
                    return this.lease;
                }

                this.ctx.onStatus('held-elsewhere');
            } catch (error) {
                signal.throwIfAborted();
                this.ctx.onStatus('disconnected');
                this.reportOnce('lock', telegramConnectionError('Acquiring the Telegram poll lock failed; it is tried again.', error));
            }

            await waitTelegramDelay(clock, signal, jitterTelegramDelay(TELEGRAM_POLL_LOCK_RETRY_MS));
        }
    }

    /** Rejects once `signal` aborted, or the lease ran out without anyone noticing. */
    protected assertPolling(signal: AbortSignal) {
        this.lease?.check();
        signal.throwIfAborted();
    }

    /** Polls until `signal` aborts (rejects with its reason) or nothing retries (resolves). */
    protected async poll(bot: TelegramBot, signal: AbortSignal): Promise<void> {
        let offset = await this.readOffset(bot, signal);

        for (;;) {
            this.assertPolling(signal);

            const startedAt = this.ctx.clock.now();
            let batch: TelegramUpdate[];

            try {
                batch = await this.getUpdates(offset, signal);
            } catch (error) {
                signal.throwIfAborted();

                if (!await this.recover(error, signal)) {
                    return;
                }

                continue;
            }

            this.assertPolling(signal);
            this.succeed();
            this.ctx.onStatus('connected');

            if (batch.length === 0) {
                const early = startedAt + TELEGRAM_POLL_INTERVAL_MIN_MS - this.ctx.clock.now();

                if (early > 0) {
                    await waitTelegramDelay(this.ctx.clock, signal, early);
                }

                continue;
            }

            await this.handOver(batch, bot, signal);

            // not the maximum with the previous one: after a week without updates Telegram picks a new id, also a lower one
            offset = batch.at(-1)!.update_id + 1;
            await this.saveOffset(bot, offset, signal);
        }
    }

    protected async getUpdates(offset: number | undefined, signal: AbortSignal): Promise<TelegramUpdate[]> {
        const answer = await this.bounded(signal, TELEGRAM_POLL_DEADLINE_MS, (inner) => this.ctx.options.api.call<unknown>('getUpdates', {
            ...(offset === undefined ? {} : { offset }),
            limit: TELEGRAM_POLL_LIMIT,
            timeout: TELEGRAM_POLL_TIMEOUT_SECONDS,
            allowed_updates: ['message'],
        }, inner));
        const batch = readTelegramBatch(answer);

        if (!batch) {
            // nothing in it moves the offset: asking at once would get the same again
            throw telegramConnectionError('Telegram answered getUpdates without a usable update.');
        }

        return batch;
    }

    /** Resolves when the batch was handed over or passed; rejects with the signal's reason, also when it settled as that aborted. */
    protected async handOver(batch: TelegramUpdate[], bot: TelegramBot, signal: AbortSignal): Promise<void> {
        try {
            await untilTelegramAborted(this.track((async () => this.ctx.options.onUpdates(batch, bot, signal))()), signal);
        } catch (error) {
            signal.throwIfAborted();
            // its text could repeat a message
            this.ctx.report(telegramConnectionError(`Handing over ${batch.length} Telegram update(s) failed (${Error.isError(error) ? error.name : typeof error}); they are passed.`));
        }

        this.assertPolling(signal);
    }

    /** The saved offset; none when absent, malformed or unreadable (Telegram then starts at the earliest unconfirmed update). */
    protected async readOffset(bot: TelegramBot, signal: AbortSignal): Promise<number | undefined> {
        try {
            const offset = await this.bounded(signal, TELEGRAM_REQUEST_TIMEOUT_MS, async () => this.ctx.options.state.get<unknown>(`${TELEGRAM_OFFSET_KEY_PREFIX}${bot.id}`));

            return Number.isSafeInteger(offset) ? offset as number : undefined;
        } catch (error) {
            signal.throwIfAborted();
            this.reportOnce('offset', telegramConnectionError('Reading the Telegram offset failed; the poll starts without it.', error));

            return undefined;
        }
    }

    /** A failure leaves the offset in memory: the next getUpdates confirms the batch all the same. */
    protected async saveOffset(bot: TelegramBot, offset: number, signal: AbortSignal): Promise<void> {
        try {
            await this.bounded(signal, TELEGRAM_REQUEST_TIMEOUT_MS, async () => this.ctx.options.state.set(`${TELEGRAM_OFFSET_KEY_PREFIX}${bot.id}`, offset));
            this.reported.delete('offset');
        } catch (error) {
            signal.throwIfAborted();
            this.reportOnce('offset', telegramConnectionError('Saving the Telegram offset failed; the poll goes on with it in memory.', error));
        }
    }

    /** After a failed call: false when nothing retries, else true once the wait is over. */
    protected async recover(error: unknown, signal: AbortSignal): Promise<boolean> {
        const refusal = error instanceof TelegramRequestError ? error : undefined;

        if (refusal?.code === TELEGRAM_AUTH_ERROR_CODE || TELEGRAM_TOKEN_REFUSED_STATUSES.includes(refusal?.status)) {
            this.fail(new ChamviError({
                code: TELEGRAM_AUTH_ERROR_CODE,
                message: refusal?.code === TELEGRAM_AUTH_ERROR_CODE ? refusal.message : 'Telegram refused the bot token.',
            }));

            return false;
        }

        let delay = telegramBackoffMs(this.streak);

        this.streak += 1;

        if (refusal?.status === CONFLICT_STATUS) {
            this.failures = 0;
            this.ctx.onStatus('disconnected');
            this.reportOnce('conflict', telegramConnectionError(CONFLICT));
        } else if (refusal?.status === RATE_LIMIT_STATUS) {
            this.failures = 0;
            this.ctx.onStatus('disconnected');
            this.reportOnce('rate', telegramConnectionError('Telegram limits the rate of the bot (429); the poll waits as long as it asks.'));
            delay = Math.max(delay, Math.min(TELEGRAM_RETRY_AFTER_MAX_MS, (refusal.retryAfterSeconds ?? 0) * 1000));
        } else {
            this.failures += 1;

            if (this.failures >= TELEGRAM_RECONNECT.maxAttempts) {
                const reason = error instanceof ChamviError ? ` The last failure: ${error.message}` : '';

                this.fail(telegramConnectionError(`Telegram failed ${this.failures} times in a row; save the connection or restart the channel to try again.${reason}`));

                return false;
            }

            this.ctx.onStatus('disconnected');
        }

        await waitTelegramDelay(this.ctx.clock, signal, delay);

        return true;
    }
}
