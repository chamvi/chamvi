/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { TelegramUpdate } from '@chat-adapter/telegram';
import type { ChamviError } from '@chamvi/errors';
import type { Message } from 'chat';
import {
    TELEGRAM_ACCEPTED_KEY_PREFIX,
    TELEGRAM_ACCEPTED_TTL_MS,
    TELEGRAM_ACCEPT_TIMEOUT_MS,
    TELEGRAM_REQUEST_TIMEOUT_MS,
    TELEGRAM_VOICE_CONCURRENCY,
} from './constants.ts';
import { telegramConnectionError, withTelegramDeadline } from './helpers.ts';
import { identityOf, isAllowed } from './policy.ts';
import type {
    TelegramBot,
    TelegramHandOver,
    TelegramIncoming,
    TelegramIntakeContext,
} from './types.ts';

function nameTelegramFailure(error: unknown): string {
    return Error.isError(error) ? error.name : typeof error;
}

/** A signal that never aborts: what was begun is waited for, also after a stop. */
function unabortedSignal(): AbortSignal {
    return new AbortController().signal;
}

/**
 * Hands a batch of the poll to the channel, one after another per chat, chats
 * side by side. The policy decides on the raw message before anything else.
 *
 * The offset confirms a whole batch, so a batch that is given up (a stop, a
 * lost lock, TELEGRAM_HAND_OVER_TIMEOUT_MS) comes again whole. Each update is
 * therefore marked in the Chat state once its accept ended, and a marked one
 * is dropped before it is parsed, so a voice note is not downloaded and
 * transcribed again (that runs before intake's deduplication). As one accept is
 * bounded well below the hand-over, every hand-over marks at least one more
 * update of each chat it reached: a batch always gets through. What a crash
 * means:
 * - before the run is stored: the update comes again and is accepted anew;
 * - after it, before the mark: accepted anew, intake's idempotency key
 *   (channel, thread, sender, message id) finds the run;
 * - after the mark: dropped.
 *
 * Marked too, as the offset passes them: a message the channel refused or
 * failed to accept after its own retries (it reported that), and one whose
 * accept did not end within TELEGRAM_ACCEPT_TIMEOUT_MS. The latter is aborted
 * and reported here, so one message that hangs cannot block the bot; a store
 * write already in flight may still create its run. Not marked, so it comes
 * again: one whose accept was running when the channel stopped, however that
 * ended.
 */
export class TelegramIntake {
    protected ctx: TelegramIntakeContext;

    /** The voice notes being accepted, over all hand-overs. */
    protected voices = new Set<Promise<void>>();

    /** The state failed since it last worked, and that was reported. */
    protected isStateReported = false;

    constructor(ctx: TelegramIntakeContext) {
        this.ctx = ctx;
    }

    /** Resolves once what it began ended; starts nothing after an abort and never rejects. */
    async accept(updates: TelegramUpdate[], run: TelegramHandOver): Promise<void> {
        const chats = new Map<string, TelegramIncoming[]>();

        for (const update of updates) {
            const incoming = this.admit(update, run.bot);

            if (incoming) {
                const { chatId } = incoming.identity;

                chats.set(chatId, [...chats.get(chatId) ?? [], incoming]);
            }
        }

        await Promise.all(Array.from(chats.values(), (queue) => this.drain(queue, run)));
    }

    /** What the policy lets in, by ids, flags and entities of the raw message; a refusal leaves no trace. */
    protected admit(update: TelegramUpdate, bot: TelegramBot): TelegramIncoming | undefined {
        // other kinds may still arrive that were queued before `allowed_updates` applied
        const { message, update_id: updateId } = update;

        if (!message) {
            return undefined;
        }

        try {
            const identity = identityOf(message, { account: this.ctx.account, bot });

            // identityOf() lets in texts and voice notes only
            const isTaken = this.ctx.hasVoice || typeof message.text === 'string';

            if (!identity || !isTaken || !isAllowed(this.ctx.policy, identity)) {
                return undefined;
            }

            return {
                updateId,
                message,
                identity,
            };
        } catch (error) {
            this.reportUnreadable(error);

            return undefined;
        }
    }

    protected report(error: ChamviError) {
        try {
            this.ctx.report(error);
        } catch {
            // a throwing onError must not hold back the other messages
        }
    }

    protected reportUnreadable(error: unknown) {
        // its text could repeat the message
        this.report(telegramConnectionError(`A Telegram message could not be read (${nameTelegramFailure(error)}); it is passed.`));
    }

    protected async drain(queue: TelegramIncoming[], run: TelegramHandOver): Promise<void> {
        for (const incoming of queue) {
            const isVoice = typeof incoming.message.text !== 'string';

            while (isVoice && this.voices.size >= TELEGRAM_VOICE_CONCURRENCY) {
                await Promise.race(this.voices);
            }

            if (run.signal.aborted) {
                return;
            }

            const accepting = this.acceptOne(incoming, run);

            if (isVoice) {
                this.voices.add(accepting);
            }

            await accepting;
            this.voices.delete(accepting);
        }
    }

    protected async acceptOne(incoming: TelegramIncoming, run: TelegramHandOver): Promise<void> {
        const key = `${TELEGRAM_ACCEPTED_KEY_PREFIX}${run.bot.id}:${incoming.updateId}`;

        // the abort may come while the mark is read
        if (await this.isAccepted(key, run) || run.signal.aborted) {
            return;
        }

        if (await this.process(incoming, run)) {
            await this.markAccepted(key, run);
        }
    }

    /** False when the channel stopped meanwhile, so it has to come again: also a refusal may be the stop's doing. */
    protected async process(incoming: TelegramIncoming, run: TelegramHandOver): Promise<boolean> {
        let message: Message;

        try {
            message = this.ctx.parse(incoming, run);
        } catch (error) {
            this.reportUnreadable(error);

            return !run.stopped.aborted;
        }

        let accepting = unabortedSignal();

        try {
            await withTelegramDeadline(run.clock, unabortedSignal(), TELEGRAM_ACCEPT_TIMEOUT_MS, (signal) => {
                accepting = signal;

                return this.ctx.process(message, incoming.identity, signal);
            });
        } catch {
            // any other rejection is the channel's to report
            if (accepting.aborted && !run.stopped.aborted) {
                this.report(telegramConnectionError(`Accepting a Telegram message did not end within ${TELEGRAM_ACCEPT_TIMEOUT_MS}ms; it is given up and not delivered again.`));
            }
        }

        return !run.stopped.aborted;
    }

    /** False also when the state does not tell: accepted twice is found out later, dropped is not. */
    protected async isAccepted(key: string, run: TelegramHandOver): Promise<boolean> {
        try {
            const mark = await withTelegramDeadline(
                run.clock,
                run.signal,
                TELEGRAM_REQUEST_TIMEOUT_MS,
                async () => this.ctx.state.get<unknown>(key),
            );

            return mark !== null && mark !== undefined;
        } catch (error) {
            this.reportState(error, run);

            return false;
        }
    }

    protected async markAccepted(key: string, run: TelegramHandOver): Promise<void> {
        try {
            await withTelegramDeadline(
                run.clock,
                unabortedSignal(),
                TELEGRAM_REQUEST_TIMEOUT_MS,
                async () => this.ctx.state.set(key, true, TELEGRAM_ACCEPTED_TTL_MS),
            );
            this.isStateReported = false;
        } catch (error) {
            this.reportState(error, run);
        }
    }

    protected reportState(error: unknown, run: TelegramHandOver) {
        if (this.isStateReported || run.signal.aborted) {
            return;
        }

        this.isStateReported = true;
        this.report(telegramConnectionError('The Telegram updates accepted so far cannot be kept; one that comes again is accepted again.', error));
    }
}
