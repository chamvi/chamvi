/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { fetchLatestWaWebVersion } from 'baileys';
import type { WAVersion } from 'baileys';
import type { ClockTimer, IClock } from '@chamvi/core';
import { InvalidRunStateError } from '@chamvi/core';
import type { WhatsAppChatOptions, WhatsAppVersionLookup, WhatsAppVersionOutcome } from '../types.ts';

/**
 * The default lookup: the live WhatsApp Web version from web.whatsapp.com,
 * undefined when Baileys could not read it. It goes through the HTTP agent
 * or dispatcher of the socket's own requests (`fetchAgent` wins over
 * `options.agent`, as in Baileys); nothing else of `options` is sent along.
 */
export function createWhatsAppVersionLookup(socketOptions: WhatsAppChatOptions['socketOptions'] = {}): WhatsAppVersionLookup {
    const { fetchAgent, options } = socketOptions;
    const agent = fetchAgent ?? options?.agent;
    const dispatcher: unknown = options?.dispatcher;

    return async (signal) => {
        // never throws: a failure (an abort included) is Baileys' built-in version with isLatest false
        const result = await fetchLatestWaWebVersion({
            signal,
            ...(agent ? { agent } : {}),
            ...(dispatcher ? { dispatcher } : {}),
        });

        return result.isLatest ? result.version : undefined;
    };
}

function isWhatsAppVersion(value: unknown): value is WAVersion {
    return Array.isArray(value) &&
        value.length === 3 &&
        value.every((part) => Number.isSafeInteger(part) && part >= 0);
}

/**
 * One lookup bounded by `timeoutMs` on the clock and by `signal`: it settles
 * at the first of the lookup, the deadline (its signal aborts) and the
 * abort, never rejects.
 */
export function lookupWhatsAppVersion(
    lookup: WhatsAppVersionLookup,
    clock: IClock,
    timeoutMs: number,
    signal: AbortSignal,
): Promise<WhatsAppVersionOutcome> {
    if (signal.aborted) {
        return Promise.resolve({ failed: false });
    }

    const deadline = new AbortController();
    const lookupSignal = AbortSignal.any([signal, deadline.signal]);
    let timer: ClockTimer | undefined;
    let onAbort: (() => void) | undefined;

    const outcomes: Promise<WhatsAppVersionOutcome>[] = [
        (async () => {
            const version = await lookup(lookupSignal);

            return isWhatsAppVersion(version) ? { version, failed: false } : { failed: true };
        })().catch(() => ({ failed: true })),
        new Promise((resolve) => {
            timer = clock.setTimeout(() => {
                deadline.abort(new InvalidRunStateError(`The WhatsApp Web version lookup did not finish within ${timeoutMs}ms.`));
                resolve({ failed: true });
            }, timeoutMs);
            timer.unref?.();
        }),
        new Promise((resolve) => {
            onAbort = () => resolve({ failed: false });
            signal.addEventListener('abort', onAbort, { once: true });
        }),
    ];

    return Promise.race(outcomes).then((outcome) => {
        timer?.clear();
        signal.removeEventListener('abort', onAbort!);

        // an abort that won the race: no version, nothing to report
        return signal.aborted ? { failed: false } : outcome;
    });
}
