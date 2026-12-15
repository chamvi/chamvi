/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { SignalKeyStore } from 'baileys';
import { describe, expect, it } from 'vitest';
import { InvalidRunStateError } from '@chamvi/core';
import { guardKeys } from '../../../src/whatsapp/helpers/generation.ts';
import type { WhatsAppGeneration } from '../../../src/whatsapp/types.ts';

const generationOf = () => ({ admitting: true, writes: new Set() }) as unknown as WhatsAppGeneration;

/** A key store listing `ids`, recording pulls and cleanups; `hold` delays a pull. */
function listing(ids: string[], hold: () => Promise<void> | undefined = () => undefined) {
    const calls: string[] = [];
    const store: SignalKeyStore = {
        get: () => ({}),
        set: () => undefined,
        listIds: () => ({
            [Symbol.asyncIterator]() {
                const left = [...ids];

                return {
                    async next() {
                        calls.push('next');
                        await hold();

                        const value = left.shift();

                        if (value === 'fail') {
                            throw new Error('read failed');
                        }

                        return value === undefined ? { done: true, value } : { done: false, value };
                    },
                    async return() {
                        calls.push('return');

                        return { done: true, value: undefined };
                    },
                };
            },
        }),
    };

    return { calls, store };
}

describe('guardKeys listIds', () => {
    it('is absent when the key store cannot list', () => {
        expect(guardKeys(generationOf(), { get: () => ({}), set: () => undefined })).not.toHaveProperty('listIds');
    });

    it('forwards every id and needs no cleanup at the end', async () => {
        const generation = generationOf();
        const { calls, store } = listing(['a', 'b']);

        expect(await Array.fromAsync(guardKeys(generation, store).listIds!('session'))).toEqual(['a', 'b']);
        expect(calls).toEqual(['next', 'next', 'next']);
        expect(generation.writes.size).toBe(0);
    });

    it('cleans the source iterator up when the consumer stops', async () => {
        const { calls, store } = listing(['a', 'b']);
        const ids = guardKeys(generationOf(), store).listIds!('session')[Symbol.asyncIterator]();

        await ids.next();
        await ids.return!();

        expect(calls).toEqual(['next', 'return']);
        expect(await ids.next()).toEqual({ done: true, value: undefined });
    });

    it('refuses the next id once the generation ended and cleans the source up', async () => {
        const generation = generationOf();
        const { calls, store } = listing(['a', 'b']);
        const ids = guardKeys(generation, store).listIds!('session')[Symbol.asyncIterator]();

        await ids.next();
        // suspended between two ids: nothing a close waits for
        expect(generation.writes.size).toBe(0);

        generation.admitting = false;

        await expect(ids.next()).rejects.toBeInstanceOf(InvalidRunStateError);
        expect(calls).toEqual(['next', 'return']);
    });

    it('reads nothing when it starts after the generation ended', async () => {
        const generation = generationOf();
        const { calls, store } = listing(['a']);
        const ids = guardKeys(generation, store).listIds!('session');

        generation.admitting = false;

        await expect(Array.fromAsync(ids)).rejects.toBeInstanceOf(InvalidRunStateError);
        expect(calls).not.toContain('next');
    });

    it('tracks a pull in flight, so a close waits for it', async () => {
        const generation = generationOf();
        const gate = Promise.withResolvers<void>();
        const { store } = listing(['a'], () => gate.promise);
        const pulling = guardKeys(generation, store).listIds!('session')[Symbol.asyncIterator]().next();

        expect(generation.writes.size).toBe(1);

        gate.resolve();

        expect(await pulling).toEqual({ done: false, value: 'a' });
        expect(generation.writes.size).toBe(0);
    });

    it('passes a failed read on, without a cleanup of the failed iterator', async () => {
        const { calls, store } = listing(['a', 'fail']);

        await expect(Array.fromAsync(guardKeys(generationOf(), store).listIds!('session'))).rejects.toThrow('read failed');
        expect(calls).toEqual(['next', 'next']);
    });
});
