/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { AsyncLocalStorage } from 'node:async_hooks';
import { isObject } from 'smob';
import type { ExecutionGate } from '../engine/execute/types.ts';
import { InvalidRunStateError } from '../errors/index.ts';
import type { ToolCallFrame } from './types.ts';

const storage = new AsyncLocalStorage<ToolCallFrame>();

/** Runs `fn` as the tool call `frame`: currentToolCall() returns it there and in what `fn` awaits. */
export function runToolCall<T>(frame: ToolCallFrame, fn: () => T): T {
    const result = storage.run(frame, fn);

    // a streaming tool's body runs when the AI SDK iterates it, outside the frame
    if (isObject(result) && Symbol.asyncIterator in result) {
        return bindIterable(frame, result as AsyncIterable<unknown>) as T;
    }

    return result;
}

/** The tool call the caller runs for, undefined outside one (e.g. in the tools factory). */
export function currentToolCall(): ToolCallFrame | undefined {
    return storage.getStore();
}

/**
 * Runs `fn` once, when the call of `frame` ended or the execution it runs in
 * did (a call may ignore its signal, a streaming one may never be read to its
 * end); `fn` must not throw.
 */
export function onToolCallEnd(frame: ToolCallFrame, fn: () => void): void {
    let done = false;
    const release = () => {
        frame.releases?.delete(release);

        if (done) {
            return;
        }

        done = true;
        fn();
    };

    (frame.onEnd ??= []).push(release);
    frame.releases?.add(release);
}

/** Ends an execution: its writers refuse, and what its unsettled calls held is released. */
export function endExecution(gate: ExecutionGate): void {
    gate.ended = true;

    for (const release of [...gate.releases]) {
        release();
    }
}

/** Ends the call of `frame`: work it left behind is refused, and what waited for its end runs. */
export function endToolCall(frame: ToolCallFrame): void {
    frame.abandoned = true;

    for (const fn of frame.onEnd?.splice(0) ?? []) {
        fn();
    }
}

/** Refuses `name` (InvalidRunStateError) once the execution of run `runId` it belongs to `ended`. */
export function assertExecutionActive(ended: boolean, runId: string, name: string): void {
    if (ended) {
        throw new InvalidRunStateError(`${name} cannot run after the execution of run "${runId}" ended.`);
    }
}

/**
 * Refuses `name` in a frame whose call or execution ended: work a call left
 * behind after it settled, or a call still running after its execution ended.
 */
export function assertFrameActive(frame: ToolCallFrame, name: string): void {
    assertExecutionActive(frame.abandoned === true || frame.ended?.() === true, frame.runId, name);
}

/**
 * The value recorded under the effect key `key`, else what `fn` resolves,
 * recorded for the call's next run (a throw records nothing); the first
 * recorded value stands. `what` names the
 * caller in the refusal of a frame that ended meanwhile.
 */
export async function recordInCall<T>(frame: ToolCallFrame, key: string, what: string, fn: () => T | Promise<T>): Promise<T> {
    // overlapping calls of one key in this call share one computation; a settled one leaves nothing shared
    const onces = frame.onces ?? new Map<string, Promise<unknown>>();

    frame.onces = onces;

    const shared = onces.get(key);

    if (shared) {
        return shared as Promise<T>;
    }

    const work = (async () => {
        const recorded = await frame.effects.findOne(key);

        if (recorded) {
            return (recorded.result as { value: T }).value;
        }

        const value = await fn();

        // a call whose frame ended meanwhile records nothing
        assertFrameActive(frame, what);

        // another worker's run of this call may have recorded first: what was decided on its value must stand
        const stored = await frame.effects.save(key, { value }, { keep: true });

        return (stored.result as { value: T }).value;
    })();

    onces.set(key, work);

    try {
        return await work;
    } finally {
        onces.delete(key);
    }
}

function bindIterable(frame: ToolCallFrame, iterable: AsyncIterable<unknown>): AsyncIterable<unknown> {
    return {
        [Symbol.asyncIterator]() {
            const iterator = storage.run(frame, () => iterable[Symbol.asyncIterator]());

            return {
                next: (...args: [] | [unknown]) => storage.run(frame, () => iterator.next(...args)),
                return: (value?: unknown) => storage.run(frame, () => (
                    iterator.return ? iterator.return(value) : Promise.resolve({ done: true as const, value })
                )),
                throw: (error?: unknown) => storage.run(frame, () => (
                    iterator.throw ? iterator.throw(error) : Promise.reject(error)
                )),
            };
        },
    };
}
