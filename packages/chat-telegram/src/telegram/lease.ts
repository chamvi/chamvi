/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { randomUUID } from 'node:crypto';
import type { ClockTimer } from '@chamvi/core';
import { TELEGRAM_POLL_LOCK_TTL_MS } from './constants.ts';
import { telegramConnectionError, withTelegramDeadline } from './helpers.ts';
import type { TelegramPollLeaseContext } from './types.ts';

/** How often a held lease is renewed, and how long one renewal may take: two of them fit before it expires. */
const RENEW_MS = TELEGRAM_POLL_LOCK_TTL_MS / 3;

/**
 * One acquire of a bot's poll lock and, when it succeeded, the lease until its
 * release. `lost` aborts as soon as the lease cannot be relied on: a renewal
 * was refused, failed or got no answer in time, or `check()` found it expired.
 */
export class TelegramPollLease {
    protected ctx: TelegramPollLeaseContext;

    /** Of this lease only: a release that ends late never frees a later lease of the same process. */
    protected owner: string;

    protected loss = new AbortController();

    protected stop = new AbortController();

    protected acquiring?: Promise<boolean>;

    protected releasing?: Promise<void>;

    protected timer?: ClockTimer;

    /** By this clock, counted from before the call that extended it: never later than the store's. */
    protected expiresAt = 0;

    constructor(ctx: TelegramPollLeaseContext) {
        this.ctx = ctx;
        this.owner = `${ctx.owner}:${randomUUID()}`;
    }

    get lost(): AbortSignal {
        return this.loss.signal;
    }

    /** Resolves false while another owner holds the lock. A lease that arrives after `release()` is given back by it. */
    acquire(): Promise<boolean> {
        this.acquiring ??= this.take();

        return this.acquiring;
    }

    /** Aborts `lost` when the lease ran out without a renewal noticing (a suspended process). */
    check(): void {
        if (this.ctx.clock.now() >= this.expiresAt) {
            this.loss.abort(telegramConnectionError('The Telegram poll lock was lost.'));
        }
    }

    /** Ends the renewals and the lease, once per lease; never rejects, a failure is reported and the lease expires. */
    release(): Promise<void> {
        this.releasing ??= this.giveBack();

        return this.releasing;
    }

    protected async take(): Promise<boolean> {
        const at = this.ctx.clock.now();
        const token = await this.ctx.service.acquire(this.ctx.key, this.owner, TELEGRAM_POLL_LOCK_TTL_MS);

        if (token === undefined) {
            return false;
        }

        this.expiresAt = at + TELEGRAM_POLL_LOCK_TTL_MS;
        this.scheduleRenewal();

        return true;
    }

    protected async giveBack(): Promise<void> {
        this.stop.abort();
        this.timer?.clear();

        try {
            if (await this.acquiring?.catch(() => false)) {
                await this.ctx.service.release(this.ctx.key, this.owner);
            }
        } catch (error) {
            this.ctx.report(telegramConnectionError('Releasing the Telegram poll lock failed; it expires by itself.', error));
        }
    }

    protected scheduleRenewal() {
        if (this.stop.signal.aborted) {
            return;
        }

        this.timer = this.ctx.clock.setTimeout(() => {
            void this.renew();
        }, RENEW_MS);
        this.timer.unref?.();
    }

    protected async renew(): Promise<void> {
        const at = this.ctx.clock.now();
        let isRenewed = false;

        try {
            isRenewed = await withTelegramDeadline(
                this.ctx.clock,
                this.stop.signal,
                RENEW_MS,
                async () => this.ctx.service.renew(this.ctx.key, this.owner, TELEGRAM_POLL_LOCK_TTL_MS),
            );
        } catch {
            // as a refusal: whether the lease was extended is unknown
        }

        if (isRenewed) {
            this.expiresAt = at + TELEGRAM_POLL_LOCK_TTL_MS;
            this.scheduleRenewal();
        } else {
            this.loss.abort(telegramConnectionError('The Telegram poll lock was lost.'));
        }
    }
}
