/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { isObject } from 'smob';
import type { IClock } from '../../../clock/types.ts';
import { TimeoutError } from '../../../errors/index.ts';
import { PEER_REQUEST_TIMEOUT_MS } from '../../../peer/constants.ts';
import { untilAborted } from '../../../run/helpers.ts';

/** The `retryAfterMs` a peer rejection carries (0 without one). */
export function peerRetryAfterOf(error: unknown): number {
    if (!isObject(error) || typeof error.retryAfterMs !== 'number' || !Number.isFinite(error.retryAfterMs)) {
        return 0;
    }

    return Math.max(0, error.retryAfterMs);
}

/** Resolves after `ms` on `clock`; rejects with the abort reason once `signal` aborts. */
export async function waitPeerDelay(clock: IClock, signal: AbortSignal, ms: number): Promise<void> {
    if (ms <= 0) {
        return;
    }

    const { promise, resolve } = Promise.withResolvers<void>();
    const timer = clock.setTimeout(resolve, ms);

    timer.unref?.();

    try {
        await untilAborted(promise, signal);
    } finally {
        timer.clear();
    }
}

/**
 * `call` under `signal` and the deadline of `timeout` on `clock`. A call that
 * ignores its signal does not hold the caller: it is raced against it.
 */
export async function withDeadline<T>(
    clock: IClock,
    signal: AbortSignal,
    timeout: { ms: number; message: string },
    call: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
    const deadline = new AbortController();
    const timer = clock.setTimeout(() => deadline.abort(new TimeoutError(timeout.ms, timeout.message)), timeout.ms);

    timer.unref?.();

    const combined = AbortSignal.any([signal, deadline.signal]);

    try {
        combined.throwIfAborted();

        const aborted = new Promise<never>((_, reject) => {
            combined.addEventListener('abort', () => reject(combined.reason), { once: true });
        });

        // Promise.try: a synchronous throw (a transport() for an unconfigured peer) still subscribes `aborted`
        return await Promise.race([Promise.try(() => call(combined)), aborted]);
    } finally {
        timer.clear();
    }
}

/** One request to a peer under `signal` and the request deadline PEER_REQUEST_TIMEOUT_MS on `clock` (a TimeoutError). */
export function peerRequest<T>(
    clock: IClock,
    signal: AbortSignal,
    call: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
    return withDeadline(clock, signal, {
        ms: PEER_REQUEST_TIMEOUT_MS,
        message: `The peer did not answer within ${PEER_REQUEST_TIMEOUT_MS}ms.`,
    }, call);
}
