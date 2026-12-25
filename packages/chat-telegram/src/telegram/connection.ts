/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { randomUUID } from 'node:crypto';
import { InvalidRunStateError } from '@chamvi/core';
import type { IClock } from '@chamvi/core';
import { TELEGRAM_RELEASE_TIMEOUT_MS, TELEGRAM_SHUTDOWN_TIMEOUT_MS } from './constants.ts';
import { withTelegramDeadline } from './helpers.ts';
import { TelegramPoll } from './poll.ts';
import type {
    ITelegramConnection,
    TelegramBot,
    TelegramConnectionOptions,
    TelegramConnectionStatus,
} from './types.ts';

/** One connect: its loop and its close. */
type Generation = {
    readonly clock: IClock;
    /** Aborts the loop. */
    readonly controller: AbortController;
    poll?: TelegramPoll;
    running: Promise<void>;
    unlisten?: () => void;
    closing?: Promise<void>;
};

/**
 * The connection of a bot: `connect` starts one getUpdates loop
 * (TelegramPoll) and does not wait for Telegram; its failures set the status
 * and go to `onError`. `close` (idempotent per connect, also run by the
 * connect's abort) aborts the call in flight and waits at most
 * TELEGRAM_SHUTDOWN_TIMEOUT_MS for what ignores the abort. The lock is
 * released before it resolves, unless the store takes longer than
 * TELEGRAM_RELEASE_TIMEOUT_MS more.
 */
export function createTelegramConnection(options: TelegramConnectionOptions): ITelegramConnection {
    let current: Generation | undefined;
    let status: TelegramConnectionStatus = 'stopped';
    let bot: TelegramBot | undefined;
    const lock = options.lock ? { service: options.lock.service, owner: options.lock.owner ?? randomUUID() } : undefined;

    const report = (error: unknown) => {
        try {
            options.onError(error);
        } catch {
            // a throwing onError must not end the loop
        }
    };

    const changeStatus = (next: TelegramConnectionStatus) => {
        if (status === next) {
            return;
        }

        status = next;

        try {
            options.onStatusChange?.();
        } catch (error) {
            report(error);
        }
    };

    const closeGeneration = async (generation: Generation): Promise<void> => {
        generation.unlisten?.();
        generation.controller.abort(new InvalidRunStateError('The Telegram connection closed.'));
        changeStatus('stopped');

        const within = (ms: number, work: () => Promise<void>) => withTelegramDeadline(
            generation.clock,
            new AbortController().signal,
            ms,
            work,
        ).then(() => true, () => false);

        // neither work rejects: false is the bound, and what is left was aborted
        if (!await within(TELEGRAM_SHUTDOWN_TIMEOUT_MS, () => generation.running)) {
            await within(TELEGRAM_RELEASE_TIMEOUT_MS, async () => generation.poll?.release());
        }
    };

    const closeOf = (generation: Generation): Promise<void> => {
        generation.closing ??= closeGeneration(generation);

        return generation.closing;
    };

    const assertNotConnected = () => {
        if (current && !current.closing) {
            throw new InvalidRunStateError('The Telegram connection is already connected.');
        }
    };

    return {
        status: () => status,
        bot: () => bot,
        async connect({ signal, clock }) {
            assertNotConnected();
            await current?.closing;
            // another connect may have waited for the same close
            assertNotConnected();
            signal.throwIfAborted();

            const controller = new AbortController();
            const generation: Generation = {
                clock,
                controller,
                running: Promise.resolve(),
            };
            const isCurrent = () => current === generation && !generation.closing;
            const onAbort = () => {
                void closeOf(generation);
            };

            current = generation;
            signal.addEventListener('abort', onAbort, { once: true });
            generation.unlisten = () => signal.removeEventListener('abort', onAbort);
            changeStatus('connecting');

            // an onStatusChange that closed the connection just now
            if (generation.closing) {
                return;
            }

            generation.poll = new TelegramPoll({
                options,
                ...(lock ? { lock } : {}),
                random: options.random ?? Math.random,
                clock,
                signal: controller.signal,
                onStatus: (next) => {
                    if (isCurrent()) {
                        changeStatus(next);
                    }
                },
                onBot: (next) => {
                    bot = next;
                },
                report,
            });
            generation.running = generation.poll.run();
        },
        close: () => (current ? closeOf(current) : Promise.resolve()),
    };
}
