/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    describe,
    expect,
    expectTypeOf,
    it,
} from 'vitest';
import { createSwappableClient, defineModelAgent, defineTool } from '@chamvi/core';
import type { SwappableClient } from '@chamvi/core';
import { jsonSchema } from 'ai';
import { createTestEngine } from '../../utils/engine.ts';
import { mockModel } from '../../utils/mock-model.ts';

/** A client that names itself, counts its closes and holds its reads until `release`. */
class FakeClient {
    readonly name: string;

    readonly configured: boolean;

    closes = 0;

    /** What `close()` rejects with, when set. */
    closeError: Error | undefined;

    #gate = Promise.withResolvers<void>();

    constructor(name: string, configured = true) {
        this.name = name;
        this.configured = configured;
    }

    label(): string {
        return `client ${this.name}`;
    }

    /** Uses a private field, so it works only with the client itself as `this`. */
    async held(): Promise<string> {
        await this.#gate.promise;

        return this.name;
    }

    async read(): Promise<string> {
        return this.name;
    }

    release(): void {
        this.#gate.resolve();
    }

    fail(error: Error): void {
        this.#gate.reject(error);
    }

    async close(): Promise<void> {
        this.closes++;

        if (this.closeError) {
            throw this.closeError;
        }
    }
}

const settle = () => new Promise<void>((resolve) => {
    setImmediate(resolve);
});

describe('createSwappableClient', () => {
    it('a call in flight finishes on the client it started with and the old client closes only after it settled', async () => {
        const a = new FakeClient('a');
        const b = new FakeClient('b');
        const { client, swap } = createSwappableClient(a);
        const held = client.held();

        swap(b);
        await settle();

        expect(await client.read()).toBe('b');
        expect(a.closes).toBe(0);

        a.release();

        expect(await held).toBe('a');
        await settle();
        expect(a.closes).toBe(1);
        expect(b.closes).toBe(0);
    });

    it('a call that fails releases the old client too', async () => {
        const a = new FakeClient('a');
        const { client, swap } = createSwappableClient(a);
        const held = client.held();

        swap(new FakeClient('b'));
        a.fail(new Error('lost'));

        await expect(held).rejects.toThrow('lost');
        await settle();
        expect(a.closes).toBe(1);
    });

    it('swap returns before a call in flight on the old client settled', async () => {
        const a = new FakeClient('a');
        const { client, swap } = createSwappableClient(a);

        // never settles
        void client.held();

        expectTypeOf<SwappableClient<FakeClient>['swap']>().returns.toEqualTypeOf<void>();
        expect(swap(new FakeClient('b'))).toBeUndefined();
        expect(client.name).toBe('b');
    });

    it('reads a property (configured) and runs a synchronous method on the current client', async () => {
        const a = new FakeClient('a', false);
        const { client, swap } = createSwappableClient(a);

        expect(client.configured).toBe(false);
        expect(client.label()).toBe('client a');
        expect('label' in client).toBe(true);

        const { label } = client;

        swap(new FakeClient('b'));

        expect(client.configured).toBe(true);
        expect(client.label()).toBe('client b');
        // taken before the swap, called after it
        expect(label()).toBe('client b');
        await settle();
        expect(a.closes).toBe(1);
    });

    it('close() closes the current client, waits for a retiring one, and a later swap closes the given client at once', async () => {
        const a = new FakeClient('a');
        const b = new FakeClient('b');
        const c = new FakeClient('c');
        const closing = Promise.withResolvers<void>();
        const swappable = createSwappableClient(a);

        a.close = async () => {
            a.closes++;
            await closing.promise;
        };
        swappable.swap(b);

        let closed = false;
        const done = swappable.close().then(() => {
            closed = true;
        });

        await settle();
        expect(b.closes).toBe(1);
        expect(closed).toBe(false);

        closing.resolve();
        await done;
        expect(a.closes).toBe(1);

        swappable.swap(c);
        expect(c.closes).toBe(1);
        // drained, then teardown: the client in place is closed again, no retired one
        await swappable.close();
        expect([a.closes, b.closes, c.closes]).toEqual([1, 2, 1]);
    });

    it('close() ends the wait for a call that never settles and closes its client', async () => {
        const a = new FakeClient('a');
        const swappable = createSwappableClient(a);

        void swappable.client.held();
        swappable.swap(new FakeClient('b'));
        await swappable.close();

        expect(a.closes).toBe(1);
    });

    it('reports a failing close of a retired client to onError', async () => {
        const errors: unknown[] = [];
        const a = new FakeClient('a');
        const { client, swap } = createSwappableClient(a, {
            onError: (error) => {
                errors.push(error);

                throw new Error('the reporter fails too');
            },
        });

        a.closeError = new Error('logout failed');
        swap(new FakeClient('b'));
        await settle();

        expect(errors).toEqual([a.closeError]);
        expect(await client.read()).toBe('b');
    });

    it('a tool call keeps one client for all its uses, the taint decision included; the next call gets the new one', async () => {
        const a = new FakeClient('a', false);
        const b = new FakeClient('b');
        const { client, swap } = createSwappableClient(a);
        const seen: string[] = [];
        const closes: number[] = [];
        const engine = createTestEngine({
            agents: [defineModelAgent({
                name: 'reader',
                instructions: 'read',
                model: mockModel([
                    {
                        parts: [{
                            type: 'tool-call', 
                            toolName: 'read', 
                            input: {}, 
                            toolCallId: 'c1', 
                        }], 
                    },
                    {
                        parts: [{
                            type: 'tool-call', 
                            toolName: 'read', 
                            input: {}, 
                            toolCallId: 'c2', 
                        }], 
                    },
                    { parts: [{ type: 'text', text: 'done' }] },
                ]),
                tools: {
                    read: defineTool<Record<string, never>, string>({
                        description: 'reads',
                        trust: {
                            taint: () => {
                                seen.push(`taint ${client.name}`);

                                return false;
                            },
                        },
                        inputSchema: jsonSchema<Record<string, never>>({ type: 'object', properties: {} }),
                        execute: async () => {
                            // the account set changes while the first call runs
                            swap(b);
                            await settle();
                            seen.push(`first ${await client.read()}`);
                            await settle();
                            seen.push(`second ${client.name}`);
                            closes.push(a.closes);

                            return 'ok';
                        },
                    }),
                },
            })],
        });

        await engine.start();
        await engine.dispatch({
            agent: 'reader',
            trigger: 'http',
            channel: 'http',
            payload: {},
        });
        await engine.idle();
        await engine.stop();

        expect(seen).toEqual(['taint a', 'first a', 'second a', 'taint b', 'first b', 'second b']);
        // open for the whole first call, closed once it ended
        expect(closes).toEqual([0, 1]);
        // b was swapped for itself by the second call: still the current client
        expect(b.closes).toBe(0);
    });
});
