/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { assertFrameActive, currentToolCall, onToolCallEnd } from '../effect/frame.ts';
import { isPromiseLike } from '../effect/helpers.ts';
import type { ToolCallFrame } from '../effect/types.ts';
import type { SwappableClient, SwappableClientOptions } from './types.ts';

/** A client with the uses that keep it open. */
type HeldClient<T> = {
    client: T;
    uses: number;
    closing?: Promise<void>;
};

/** The clients behind one proxy: the current one and those still in use after a swap. */
class ClientSwapper<T extends { close(): Promise<void> }> {
    protected current: HeldClient<T>;

    protected retiring = new Set<HeldClient<T>>();

    /** The client a tool call uses until it ended, so a swap never reaches it halfway. */
    protected pinned = new WeakMap<ToolCallFrame, HeldClient<T>>();

    protected closed = false;

    protected onError: SwappableClientOptions['onError'];

    constructor(initial: T, options: SwappableClientOptions) {
        this.current = { client: initial, uses: 0 };
        this.onError = options.onError;
    }

    /** The client this caller uses now. */
    held(): HeldClient<T> {
        const frame = currentToolCall();
        const { current } = this;

        if (!frame) {
            return current;
        }

        const pinned = this.pinned.get(frame);
        const ended = frame.abandoned === true || frame.ended?.() === true;

        if (pinned) {
            if (ended && pinned !== current) {
                // released and closed: a call left behind neither signs in on it again nor goes on with another account
                assertFrameActive(frame, 'A call on a client that was replaced');
            }

            return pinned;
        }

        if (ended) {
            return current;
        }

        this.pinned.set(frame, current);
        current.uses++;
        onToolCallEnd(frame, () => this.release(current));

        return current;
    }

    call(property: PropertyKey, args: unknown[]): unknown {
        const held = this.held();
        const method = Reflect.get(held.client, property) as (...args: unknown[]) => unknown;
        const result = Reflect.apply(method, held.client, args);

        if (isPromiseLike(result)) {
            const release = () => this.release(held);

            held.uses++;
            result.then(release, release);
        }

        return result;
    }

    swap(next: T): void {
        const previous = this.current;

        if (next === previous.client) {
            return;
        }

        const held: HeldClient<T> = { client: next, uses: 0 };

        if (this.closed) {
            void this.retire(held);

            return;
        }

        this.current = held;
        this.retiring.add(previous);
        this.closeUnused(previous);
    }

    async close(): Promise<void> {
        this.closed = true;

        const retired = [...this.retiring].map((held) => this.retire(held));

        // its failure is the caller's
        await Promise.all([this.current.client.close(), ...retired]);
    }

    protected release(held: HeldClient<T>): void {
        held.uses--;
        this.closeUnused(held);
    }

    protected closeUnused(held: HeldClient<T>): void {
        if (held.uses === 0 && this.retiring.has(held)) {
            void this.retire(held);
        }
    }

    /** Closes a client that is not the current one, once; never rejects. */
    protected retire(held: HeldClient<T>): Promise<void> {
        held.closing ??= Promise.try(() => held.client.close()).catch((error: unknown) => {
            try {
                this.onError?.(error);
            } catch {
                // a reporter that throws has nowhere left to report to
            }
        }).finally(() => this.retiring.delete(held));

        return held.closing;
    }
}

/**
 * A client whose replacement takes effect behind one stable reference
 * (`provide<Name>Context()` holds it): `swap()` never waits for a call in
 * flight, which finishes on the client it started with. A tool call uses one
 * client for everything it does, its trust classification included, so it
 * never classifies with one account set and reads with another.
 */
export function createSwappableClient<T extends { close(): Promise<void> }>(
    initial: T,
    options: SwappableClientOptions = {},
): SwappableClient<T> {
    const swapper = new ClientSwapper(initial, options);
    const client = new Proxy({}, {
        get: (_target, property) => {
            const value: unknown = Reflect.get(swapper.held().client, property);

            return typeof value === 'function' ? (...args: unknown[]) => swapper.call(property, args) : value;
        },
        has: (_target, property) => Reflect.has(swapper.held().client, property),
    }) as T;

    return {
        client,
        swap: (next) => swapper.swap(next),
        close: () => swapper.close(),
    };
}
