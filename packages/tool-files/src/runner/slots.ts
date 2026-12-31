/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { FILES_MAX_PROCESSES } from '../tools/constants.ts';

let taken = 0;
const waiting: (() => void)[] = [];

/** Resolves once this caller holds a slot, first come first served; rejects when `signal` aborts first. */
function waitForSlot(signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
        const take = () => {
            signal.removeEventListener('abort', leave);
            resolve();
        };
        const leave = () => {
            waiting.splice(waiting.indexOf(take), 1);
            reject(signal.reason);
        };

        waiting.push(take);
        signal.addEventListener('abort', leave, { once: true });
    });
}

/** Runs `fn` in one of the `FILES_MAX_PROCESSES` slots of this host process. */
export async function withProcessSlot<T>(signal: AbortSignal, fn: () => Promise<T>): Promise<T> {
    signal.throwIfAborted();

    if (taken < FILES_MAX_PROCESSES) {
        taken += 1;
    } else {
        await waitForSlot(signal);
    }

    try {
        return await fn();
    } finally {
        const next = waiting.shift();

        // a slot handed over stays taken
        if (next) {
            next();
        } else {
            taken -= 1;
        }
    }
}
