/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ChamviError, NotFoundError } from '@chamvi/errors';
import {
    ConnectionNotConfiguredError,
    InvalidAgentDefinitionError,
    InvalidRunStateError,
    TimeoutError,
} from '@chamvi/core';
import type { ChannelContext, ClockTimer, IClock } from '@chamvi/core';
import { isObject } from 'smob';
import {
    CHANNEL_NAME_MAX_LENGTH,
    CHANNEL_NAME_PATTERN,
    CHAT_START_BLOCKED_MESSAGE,
    CHAT_START_TIMEOUT_MS,
    CHAT_STOP_TIMEOUT_ERROR_CODE,
    CHAT_STOP_TIMEOUT_MS,
} from '../channel/constants.ts';
import {
    encodeChatAddress,
    isChatChannel,
    markChatChannel,
    reportError,
} from '../channel/helpers.ts';
import type { ChatChannel } from '../channel/types.ts';
import { createChatSubscription } from '../subscription/module.ts';
import type { IReloadableChatChannel, ReloadableChatChannelOptions } from './types.ts';

/** The one channel a wrapper has started (or is starting) and not stopped yet. */
type RunningChannel = {
    readonly channel: ChatChannel;
    readonly context: ChannelContext;
    /** its start() has not settled */
    starting: boolean;
    /** stopped while starting: the start's rejection is no failure */
    cancelled: boolean;
};

/** The wrappers themselves: one never goes behind another. */
const wrappers = new WeakSet<object>();

function invalid(message: string): InvalidAgentDefinitionError {
    return new InvalidAgentDefinitionError(`createReloadableChatChannel: ${message}`);
}

function assertOptions(options: ReloadableChatChannelOptions): void {
    if (!isObject(options)) {
        throw invalid('options must be an object.');
    }

    const {
        name,
        adapters,
        connection,
        untrusted,
        onError,
    } = options;

    if (typeof name !== 'string' || !CHANNEL_NAME_PATTERN.test(name) || name.length > CHANNEL_NAME_MAX_LENGTH) {
        throw invalid(`name must match ${CHANNEL_NAME_PATTERN} and have at most ${CHANNEL_NAME_MAX_LENGTH} characters.`);
    }

    const named = Array.isArray(adapters) && adapters.every((adapter) => typeof adapter === 'string' && adapter.length > 0);

    if (!named || adapters.length === 0) {
        throw invalid('adapters must list at least one adapter name.');
    }

    if (connection !== undefined && (typeof connection !== 'string' || connection.length === 0)) {
        throw invalid('connection must be a non-empty string.');
    }

    if (untrusted !== undefined && typeof untrusted !== 'boolean') {
        throw invalid('untrusted must be a boolean.');
    }

    if (onError !== undefined && typeof onError !== 'function') {
        throw invalid('onError must be a function.');
    }
}

/** Whether `work` settled within `ms` on the clock; its rejection rethrown. */
async function settledInTime(clock: IClock, ms: number, work: Promise<void>): Promise<boolean> {
    let timer: ClockTimer | undefined;
    const timeout = new Promise<false>((resolve) => {
        timer = clock.setTimeout(() => resolve(false), ms);
        timer.unref?.();
    });

    try {
        return await Promise.race([work.then(() => true as const), timeout]);
    } finally {
        timer?.clear();
    }
}

/**
 * A permanent chat channel whose chatChannel() a module replaces while the
 * engine runs (IReloadableChatChannel). A replaced channel stops as in a
 * drain before the next one starts, so two never take messages at once: what
 * it was accepting is accepted there (at most CHAT_STOP_TIMEOUT_MS), and a
 * send in flight finishes on it. From `replace()` on every send goes to the
 * next channel, which refuses it (`chat_request`, a retry may succeed) until
 * its start finished; it never goes out through the replaced one. A start
 * given up blocks every later one until it has shut down.
 *
 * `stop()` cancels a start in flight, starts nothing more and waits for a
 * transition in flight at most CHAT_STOP_TIMEOUT_MS on the engine's clock
 * (reported past it).
 */
export function createReloadableChatChannel(options: ReloadableChatChannelOptions): IReloadableChatChannel {
    assertOptions(options);

    const { name, connection = name } = options;
    const adapters = [...options.adapters];
    // eslint-disable-next-line no-console
    const reporter = { onError: options.onError ?? ((error: unknown) => console.error('[chamvi]', error)) };

    let installed: ChatChannel | undefined;
    // counts replace(): a failed transition uninstalls only what its own call installed
    let installs = 0;
    // the engine's context while the wrapper is started
    let context: ChannelContext | undefined;
    let running: RunningChannel | undefined;
    // the stop of a start given up, until it settled: its Chat still holds the state adapter
    let abandoned: Promise<void> | undefined;
    let stopping: Promise<void> | undefined;
    // the chain of the transitions: its end never rejects
    let tail: Promise<void> = Promise.resolve();
    let pending = 0;

    const enqueue = (transition: () => Promise<void>): Promise<void> => {
        const link = tail.then(transition);
        const settle = () => {
            pending -= 1;
        };

        pending += 1;
        tail = link.then(settle, settle);

        return link;
    };

    const settled = async (): Promise<void> => {
        while (pending > 0) {
            await tail;
        }
    };

    const stopChannel = async (channel: ChatChannel): Promise<void> => {
        try {
            await channel.stop?.();
        } catch (error) {
            reportError(reporter, error);
        }
    };

    const isOutdated = (entry: RunningChannel): boolean => entry.channel !== installed || entry.context !== context;

    /** Ends a start nobody wants any more now: the chain waits for it, and it may never settle on its own. */
    const cancelStart = (): void => {
        if (!running?.starting || running.cancelled || !isOutdated(running)) {
            return;
        }

        running.cancelled = true;
        void stopChannel(running.channel);
    };

    /**
     * The start of a swapped-in channel, given up after CHAT_START_TIMEOUT_MS:
     * one that ignores its abort would hold up every later change. Its own
     * stop may never settle then, so nothing waits for it, but it ends with
     * the disconnect of the state adapter the next Chat may share: until it
     * settled no other channel starts.
     */
    const startBounded = async (entry: RunningChannel): Promise<void> => {
        const start = Promise.resolve(entry.channel.start?.(entry.context));

        if (await settledInTime(entry.context.engine.clock, CHAT_START_TIMEOUT_MS, start)) {
            return;
        }

        start.catch(() => undefined);
        abandoned = stopChannel(entry.channel).then(() => {
            abandoned = undefined;
        });

        throw new TimeoutError(CHAT_START_TIMEOUT_MS, `Chat channel "${name}" did not start within ${CHAT_START_TIMEOUT_MS}ms.`);
    };

    /**
     * Stops the running channel unless it is still the wanted one, then starts
     * `next` through `begin` if that is still installed.
     */
    const change = async (
        next: ChatChannel | undefined,
        begin: (entry: RunningChannel) => Promise<void> = startBounded,
    ): Promise<void> => {
        if (running && (running.cancelled || isOutdated(running))) {
            await stopChannel(running.channel);
            running = undefined;
        }

        if (running || !context || !next || next !== installed) {
            return;
        }

        if (abandoned) {
            throw new TimeoutError(CHAT_START_TIMEOUT_MS, CHAT_START_BLOCKED_MESSAGE);
        }

        const entry: RunningChannel = {
            channel: next,
            context,
            starting: true,
            cancelled: false,
        };

        running = entry;

        try {
            await begin(entry);
        } catch (error) {
            // a failed start tore the channel down itself, one given up is `abandoned`
            running = undefined;

            if (!entry.cancelled) {
                throw error;
            }
        } finally {
            entry.starting = false;
        }
    };

    const assertReplacement = (next: ChatChannel | undefined): void => {
        if (next === undefined) {
            return;
        }

        if (!isChatChannel(next) || wrappers.has(next)) {
            throw invalid('replace() takes a channel of chatChannel() or undefined.');
        }

        if (next.name !== name) {
            throw invalid(`replace() takes a channel named "${name}".`);
        }
    };

    const channel = markChatChannel<IReloadableChatChannel>({
        name,
        untrusted: options.untrusted !== false,
        get transcriptionModel() {
            return installed?.transcriptionModel;
        },
        start: async (ctx) => {
            if (context) {
                throw new InvalidRunStateError(`Chat channel "${name}" is already started.`);
            }

            context = ctx;

            try {
                // unbounded, as the start of any channel of the engine
                await enqueue(() => change(installed, async (entry) => entry.channel.start?.(ctx)));
            } catch (error) {
                if (context === ctx) {
                    context = undefined;
                }

                throw error;
            }

            if (context !== ctx) {
                throw new InvalidRunStateError(`Chat channel "${name}" stopped.`);
            }
        },
        stop: () => {
            if (!context) {
                return stopping ?? Promise.resolve();
            }

            const { clock } = context.engine;

            // from here on no transition starts a channel
            context = undefined;
            cancelStart();

            stopping = (async () => {
                const inTime = pending === 0 || await settledInTime(clock, CHAT_STOP_TIMEOUT_MS, settled());
                // stops what runs, bounded by the channel's own stop; behind a transition still in flight
                const last = enqueue(() => change(undefined));

                if (inTime) {
                    await last;

                    return;
                }

                reportError(reporter, new ChamviError({
                    message: `Chat channel "${name}" stopped with a change of its connection still in flight after ${CHAT_STOP_TIMEOUT_MS}ms.`,
                    code: CHAT_STOP_TIMEOUT_ERROR_CODE,
                }));
            })();

            return stopping;
        },
        in: async (input, ctx) => {
            if (!installed?.in) {
                throw new NotFoundError();
            }

            return installed.in(input, ctx);
        },
        out: async (message, address, opts) => {
            if (!installed?.out) {
                throw new ConnectionNotConfiguredError(connection);
            }

            return installed.out(message, address, opts);
        },
        fits: (message, address) => installed?.fits?.(message, address),
        direct: (address) => installed?.direct?.(address) ?? false,
        on: (subscriptionOptions) => createChatSubscription(name, subscriptionOptions, adapters),
        to: (target) => encodeChatAddress(target, adapters),
        current: () => installed,
        replace: (next) => {
            assertReplacement(next);
            installed = next;
            installs += 1;

            const install = installs;

            cancelStart();

            return enqueue(async () => {
                try {
                    await change(next);
                } catch (error) {
                    if (install === installs) {
                        installed = undefined;
                    }

                    throw error;
                }
            });
        },
        settled,
    });

    wrappers.add(channel);

    return channel;
}
