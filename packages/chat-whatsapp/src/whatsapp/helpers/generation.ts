/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { SignalDataSet, SignalDataTypeMap, SignalKeyStore } from 'baileys';
import { InvalidRunStateError } from '@chamvi/core';
import type { WhatsAppConnectionRun, WhatsAppGeneration } from '../types.ts';

/** Counts an auth call among those a close waits for, until it settles. */
function track<T>(generation: WhatsAppGeneration, task: Promise<T>): Promise<T> {
    generation.writes.add(task);

    const forget = () => generation.writes.delete(task);

    task.then(forget, forget);

    return task;
}

/**
 * Runs an auth call of the generation, tracked until it settles; refused
 * (InvalidRunStateError) once the generation stopped admitting.
 */
export function admit<T>(generation: WhatsAppGeneration, call: () => T | Promise<T>): Promise<T> {
    if (!generation.admitting) {
        return Promise.reject(new InvalidRunStateError('The WhatsApp auth lease of this connection has ended; the auth call is refused.'));
    }

    let task: Promise<T>;

    try {
        task = Promise.resolve(call());
    } catch (error) {
        task = Promise.reject(error);
    }

    return track(generation, task);
}

/**
 * The ids of a key store's `listIds`, each pull admitted and tracked on its
 * own: a consumer pausing between two ids holds no close back, and the pull
 * after the generation ended is refused. The source iterator is cleaned up
 * on every early end, a refusal included (the consumer's `for await` never
 * calls `return()` after a rejected pull).
 */
async function* guardIds(generation: WhatsAppGeneration, list: () => AsyncIterable<string>): AsyncGenerator<string, void, undefined> {
    let source: AsyncIterator<string> | undefined;

    try {
        for (;;) {
            const result = await admit(generation, async () => {
                const iterator = source ?? list()[Symbol.asyncIterator]();

                // an iterator that ended or failed needs no cleanup
                source = undefined;

                const next = await iterator.next();

                if (!next.done) {
                    source = iterator;
                }

                return next;
            });

            if (result.done) {
                return;
            }

            yield result.value;
        }
    } finally {
        // runs after the generation ended too: never refused, but a close in progress waits for it
        if (source?.return) {
            await track(generation, Promise.resolve(source.return()));
        }
    }
}

/**
 * The lease's key store behind the generation guard: Baileys gets this one
 * only, so an optional method it is to use must be forwarded here.
 */
export function guardKeys(generation: WhatsAppGeneration, keys: SignalKeyStore): SignalKeyStore {
    return {
        get: <T extends keyof SignalDataTypeMap>(type: T, ids: string[]) => admit(generation, () => keys.get(type, ids)),
        set: (data: SignalDataSet) => admit(generation, () => keys.set(data)),
        ...(keys.clear ? { clear: () => admit(generation, () => keys.clear!()) } : {}),
        ...(keys.listIds ? { listIds: <T extends keyof SignalDataTypeMap>(type: T) => guardIds(generation, () => keys.listIds!(type)) } : {}),
    };
}

export function clearRetry(run: WhatsAppConnectionRun): void {
    run.retry?.clear();
    delete run.retry;
}
