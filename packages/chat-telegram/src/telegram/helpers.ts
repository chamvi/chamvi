/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { TelegramUpdate } from '@chat-adapter/telegram';
import { ChamviError } from '@chamvi/errors';
import type { ClockTimer, IClock } from '@chamvi/core';
import { isObject } from 'smob';
import { TelegramRequestError } from '../errors/index.ts';
import { TELEGRAM_CONNECTION_ERROR_CODE, TELEGRAM_RECONNECT } from './constants.ts';

export function telegramConnectionError(message: string, cause?: unknown): ChamviError {
    return new ChamviError({
        code: TELEGRAM_CONNECTION_ERROR_CODE,
        message,
        ...(cause !== undefined ? { cause } : {}),
    });
}

/** `ms` scaled by a factor in `1 ± TELEGRAM_RECONNECT.jitter`; `random` yields 0 to 1. */
export function jitterTelegramDelay(ms: number, random: () => number): number {
    return Math.max(1, Math.round(ms * (1 + TELEGRAM_RECONNECT.jitter * (2 * random() - 1))));
}

/** The wait before retry `attempt` (0-based), see TELEGRAM_RECONNECT. */
export function telegramBackoffMs(attempt: number, random: () => number): number {
    const {
        initialMs,
        factor,
        maxMs,
    } = TELEGRAM_RECONNECT;

    return Math.min(maxMs, jitterTelegramDelay(Math.min(maxMs, initialMs * factor ** attempt), random));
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
 * abort (a store that never answers).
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

/** The fixed reason of what is retried: never Telegram's text or a fetch error's. */
export function describeTelegramFailure(error: unknown): ChamviError {
    if (error instanceof TelegramRequestError && error.status !== undefined) {
        return telegramConnectionError(`Telegram answered ${error.method} with status ${error.status}; the poll tries again.`);
    }

    // the loop's own: the state failed, or nothing can be read from an answer
    if (error instanceof ChamviError && !(error instanceof TelegramRequestError)) {
        return error;
    }

    return telegramConnectionError('Telegram cannot be reached; the poll tries again.');
}

/** The updates with an id, in its order; undefined when the answer is no list, or a list without one of them. */
export function readTelegramBatch(answer: unknown): TelegramUpdate[] | undefined {
    if (!Array.isArray(answer)) {
        return undefined;
    }

    const batch = answer
        .filter((update: unknown): update is TelegramUpdate => isObject(update) && Number.isSafeInteger(update.update_id))
        .sort((a, b) => a.update_id - b.update_id);

    return batch.length === 0 && answer.length > 0 ? undefined : batch;
}
