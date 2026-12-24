/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { IChannel } from '@chamvi/core';
import type { ChatChannel } from '../channel/types.ts';
import type { ChatSubscriber } from '../subscription/types.ts';

export type ReloadableChatChannelOptions = {
    /** The channel name (agent-name rule). */
    name: string;
    /** The adapter names `on()` and `to()` accept. */
    adapters: readonly string[];
    /** The connection named by ConnectionNotConfiguredError while idle; default `name`. */
    connection?: string;
    /** Default true, as chatChannel(); fixed for the wrapper's life. */
    untrusted?: boolean;
    /** A failed stop of a replaced channel; default console.error. */
    onError?: (error: unknown) => void;
};

/**
 * One permanent chat channel for the engine, whose set of channels is fixed
 * at construction, with a replaceable chatChannel() behind it. Idle (nothing
 * installed) `out` rejects with ConnectionNotConfiguredError, `in` with
 * NotFoundError, `fits` accepts and `direct` is false.
 */
export interface IReloadableChatChannel extends IChannel, ChatSubscriber {
    /** The installed channel; undefined while idle. */
    current(): ChatChannel | undefined;
    /**
     * Installs `next` at once (undefined: idle) and returns the promise of
     * its transition: the previous channel's stop, then, while the wrapper
     * is started, `next.start()` with the engine's context. Transitions run
     * one after another; one whose channel was replaced meanwhile starts
     * nothing, and a start still in flight is cancelled by the next
     * `replace()` or `stop()`, which is no failure. Rejects with the start's
     * error, or with a TimeoutError for one that did not settle within
     * CHAT_START_TIMEOUT_MS on the engine's clock (aborted and left behind),
     * the wrapper then idle. Until a start left behind has shut down, a later
     * one, also of `start()`, is refused with a TimeoutError whose message is
     * CHAT_START_BLOCKED_MESSAGE: both Chats may share one state adapter. A
     * reload hook does not await the promise, but handles its rejection.
     * InvalidAgentDefinitionError (thrown, not rejected) for a channel that
     * is not a chatChannel() of this name.
     */
    replace(next: ChatChannel | undefined): Promise<void>;
    /** Resolves when no transition is in flight; never rejects. */
    settled(): Promise<void>;
}
