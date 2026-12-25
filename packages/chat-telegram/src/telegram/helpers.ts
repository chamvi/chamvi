/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ChamviError } from '@chamvi/errors';
import type { ClockTimer, IClock } from '@chamvi/core';
import { TELEGRAM_CONNECTION_ERROR_CODE, TELEGRAM_RECONNECT } from './constants.ts';

export function telegramConnectionError(message: string, cause?: unknown): ChamviError {
    return new ChamviError({
        code: TELEGRAM_CONNECTION_ERROR_CODE,
        message,
        ...(cause !== undefined ? { cause } : {}),
    });
}

/** `ms` scaled by a random factor in `1 ± TELEGRAM_RECONNECT.jitter`. */
export function jitterTelegramDelay(ms: number): number {
    return Math.max(1, Math.round(ms * (1 + TELEGRAM_RECONNECT.jitter * (2 * Math.random() - 1))));
}

/** The wait before retry `attempt` (0-based), see TELEGRAM_RECONNECT. */
export function telegramBackoffMs(attempt: number): number {
    const {
        initialMs,
        factor,
        maxMs,
    } = TELEGRAM_RECONNECT;

    return Math.min(maxMs, jitterTelegramDelay(Math.min(maxMs, initialMs * factor ** attempt)));
}

/** `promise`, or the signal's reason once it aborts first; a promise left behind is never unhandled. */
export function untilTelegramAborted<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        const onAbort = () => reject(signal.reason);

        if (signal.aborted) {
            onAbort();
        }

        signal.addEventListener('abort', onAbort, { once: true });
        promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
    });
}

/**
 * `work` bounded by `ms` on the clock and by `signal`: its own signal aborts
 * at either, and the result rejects at once, also when the work ignores the
 * abort (a token provider that never settles).
 */
export async function withTelegramDeadline<T>(
    clock: IClock,
    signal: AbortSignal,
    ms: number,
    work: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
    signal.throwIfAborted();

    const controller = new AbortController();
    const bounded = AbortSignal.any([signal, controller.signal]);
    const timer = clock.setTimeout(() => {
        controller.abort(telegramConnectionError(`No answer within ${ms}ms.`));
    }, ms);

    timer.unref?.();

    try {
        return await untilTelegramAborted(work(bounded), bounded);
    } finally {
        timer.clear();
    }
}

/** Waits `ms` on the clock; rejects with the signal's reason once it aborts. */
export async function waitTelegramDelay(clock: IClock, signal: AbortSignal, ms: number): Promise<void> {
    signal.throwIfAborted();

    let timer: ClockTimer | undefined;

    try {
        await untilTelegramAborted(new Promise<void>((resolve) => {
            timer = clock.setTimeout(resolve, ms);
            timer.unref?.();
        }), signal);
    } finally {
        timer?.clear();
    }
}
