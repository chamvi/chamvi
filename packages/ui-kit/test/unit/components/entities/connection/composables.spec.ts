/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { effectScope } from 'vue';
import { useConnection, useConnections } from '../../../../../src/components/entities/connection/composables.ts';
import { CONNECTIONS_POLL_MS } from '../../../../../src/components/entities/connection/constants.ts';
import { ApiError } from '@chamvi/http-kit';
import type { ConnectionDetailWire, IConnectionAPI } from '@chamvi/http-kit';
import { apiError, fakeClient } from '../../../../utils/client.ts';
import { sse } from '../../../../utils/fetch.ts';
import { flush } from '../../../../utils/timers.ts';

const DETAIL: ConnectionDetailWire = {
    name: 'whatsapp',
    type: 'whatsapp',
    status: 'pairing',
    widgets: [{ kind: 'qr', value: 'first' }],
};

function fakeApi(overrides: Partial<IConnectionAPI> = {}): IConnectionAPI {
    return fakeClient({ connection: overrides }).connection;
}

/** A stream body the test feeds event by event. */
function liveStream() {
    const encoder = new TextEncoder();
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    const body = new ReadableStream<Uint8Array>({
        start(c) {
            controller = c;
        },
    });

    return {
        response: new Response(body, { headers: { 'content-type': 'text/event-stream' } }),
        send(event: string, data: unknown) {
            controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        },
        end() {
            controller.close();
        },
    };
}

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('useConnections', () => {
    it('lists the connections', async () => {
        const list = [{
            name: 'whatsapp',
            type: 'whatsapp',
            status: 'connected' as const,
        }];
        const scope = effectScope();
        const state = scope.run(() => useConnections(fakeApi({ getMany: async () => list })))!;

        await flush();
        expect(state.connections.value).toEqual(list);
        expect(state.loaded.value).toBe(true);
        scope.stop();
    });

    it('keeps an error without throwing', async () => {
        const scope = effectScope();
        const state = scope.run(() => useConnections(fakeApi({
            getMany: async () => {
                throw apiError(503);
            },
        })))!;

        await flush();
        expect(state.error.value?.status).toBe(503);
        expect(state.connections.value).toEqual([]);
        scope.stop();
    });
});

describe('useConnection', () => {
    it('a reader gets the status, no widgets and no stream', async () => {
        const stream = vi.fn(() => {
            throw new Error('stream not faked');
        });
        const scope = effectScope();
        const state = scope.run(() => useConnection(fakeApi({
            getOne: async () => ({
                name: 'whatsapp',
                type: 'whatsapp',
                status: 'pairing',
            }),
            stream,
        }), 'whatsapp', { write: false }))!;

        await flush();
        expect(state.connection.value?.status).toBe('pairing');
        expect(state.widgets.value).toEqual([]);
        expect(stream).not.toHaveBeenCalled();
        scope.stop();
    });

    it('a session allowed the name but sent the reader view keeps polling and never opens the stream', async () => {
        vi.useFakeTimers();

        try {
            const stream = vi.fn(async () => {
                throw apiError(403, 'forbidden');
            });
            // write is scoped to another connection: the server answers this one without the writer-only part
            const get = vi.fn(async () => ({
                name: 'whatsapp',
                type: 'whatsapp',
                status: 'pairing' as const,
            }));
            const scope = effectScope();
            const state = scope.run(() => useConnection(fakeApi({ getOne: get, stream }), 'whatsapp', { write: true }))!;

            await vi.advanceTimersByTimeAsync(0);
            await vi.advanceTimersByTimeAsync(CONNECTIONS_POLL_MS * 2);
            expect(get).toHaveBeenCalledTimes(3);
            expect(stream).not.toHaveBeenCalled();
            expect(state.writable.value).toBe(false);
            expect(state.widgets.value).toEqual([]);
            expect(state.error.value).toBeUndefined();
            scope.stop();
        } finally {
            vi.useRealTimers();
        }
    });

    it('a writer follows status and widgets live, the QR gone once connected', async () => {
        const live = liveStream();
        let signal: AbortSignal | undefined;
        const scope = effectScope();
        const state = scope.run(() => useConnection(fakeApi({
            getOne: async () => DETAIL,
            stream: async (_name, options) => {
                signal = options?.signal;

                return live.response.body!;
            },
        }), 'whatsapp', { write: true }))!;

        await flush();
        expect(state.widgets.value).toEqual(DETAIL.widgets);

        live.send('widgets', { widgets: [{ kind: 'qr', value: 'second' }] });
        await flush();
        expect(state.widgets.value).toEqual([{ kind: 'qr', value: 'second' }]);

        live.send('status', { status: 'connected' });
        live.send('widgets', { widgets: [] });
        await flush();
        expect(state.connection.value?.status).toBe('connected');
        expect(state.widgets.value).toEqual([]);

        scope.stop();
        expect(signal?.aborted).toBe(true);
    });

    it('a stream refused with 403 shows the error', async () => {
        const scope = effectScope();
        const state = scope.run(() => useConnection(fakeApi({
            getOne: async () => DETAIL,
            stream: async () => {
                throw apiError(403, 'forbidden');
            },
        }), 'whatsapp', { write: true }))!;

        await flush();
        await flush();
        expect(state.error.value?.status).toBe(403);
        expect(state.widgets.value).toEqual([]);
        scope.stop();
    });

    it('polls a writer\'s connection with no handle instead of opening the stream', async () => {
        const stream = vi.fn(async () => {
            throw apiError(404, 'not_found');
        });
        const scope = effectScope();
        const state = scope.run(() => useConnection(fakeApi({
            getOne: async () => ({
                name: 'mail-work',
                type: 'mail',
                status: 'disconnected',
                widgets: [],
                canReset: false,
                live: false,
            }),
            stream,
        }), 'mail-work', { write: true }))!;

        await flush();
        expect(state.connection.value?.status).toBe('disconnected');
        expect(stream).not.toHaveBeenCalled();
        expect(state.error.value).toBeUndefined();
        scope.stop();
    });

    it('stops polling and opens the stream once a handle runs', async () => {
        vi.useFakeTimers();

        try {
            const live = liveStream();
            const stream = vi.fn(async () => live.response.body!);
            let hasHandle = false;
            const get = vi.fn(async () => ({
                name: 'mail-work',
                type: 'mail',
                status: 'disconnected' as const,
                widgets: [],
                canReset: false,
                live: hasHandle,
            }));
            const scope = effectScope();
            const state = scope.run(() => useConnection(fakeApi({ getOne: get, stream }), 'mail-work', { write: true }))!;

            await vi.advanceTimersByTimeAsync(0);
            expect(get).toHaveBeenCalledTimes(1);
            expect(stream).not.toHaveBeenCalled();

            hasHandle = true;
            await vi.advanceTimersByTimeAsync(CONNECTIONS_POLL_MS);
            expect(get).toHaveBeenCalledTimes(2);
            expect(stream).toHaveBeenCalledTimes(1);

            // as every stream opens
            live.send('status', { status: 'connected' });
            await vi.advanceTimersByTimeAsync(CONNECTIONS_POLL_MS * 3);
            expect(get).toHaveBeenCalledTimes(2);
            expect(stream).toHaveBeenCalledTimes(1);
            expect(state.error.value).toBeUndefined();
            scope.stop();
        } finally {
            vi.useRealTimers();
        }
    });

    it('a 404 of the stream keeps the shown widgets, sets no error and polls again until a replica with the handle answers', async () => {
        vi.useFakeTimers();

        try {
            const live = liveStream();
            // the replica of the first stream request and of the second read holds no handle
            const stream = vi.fn(async () => {
                if (stream.mock.calls.length === 1) {
                    throw apiError(404, 'not_found');
                }

                return live.response.body!;
            });
            const get = vi.fn(async (): Promise<ConnectionDetailWire> => (get.mock.calls.length === 2 ? {
                ...DETAIL,
                status: 'disconnected',
                widgets: [],
                live: false,
            } : { ...DETAIL, live: true }));
            const scope = effectScope();
            const state = scope.run(() => useConnection(fakeApi({ getOne: get, stream }), 'whatsapp', { write: true }))!;

            await vi.advanceTimersByTimeAsync(0);
            expect(stream).toHaveBeenCalledTimes(1);
            expect(state.widgets.value).toEqual(DETAIL.widgets);
            expect(state.error.value).toBeUndefined();
            expect(state.connection.value?.status).toBe('pairing');

            // no request before the next poll is due
            await vi.advanceTimersByTimeAsync(CONNECTIONS_POLL_MS - 1);
            expect(get).toHaveBeenCalledTimes(1);

            await vi.advanceTimersByTimeAsync(1);
            expect(get).toHaveBeenCalledTimes(2);
            expect(stream).toHaveBeenCalledTimes(1);
            expect(state.connection.value?.status).toBe('disconnected');
            // the polled read says what is held now
            expect(state.widgets.value).toEqual([]);

            await vi.advanceTimersByTimeAsync(CONNECTIONS_POLL_MS);
            expect(get).toHaveBeenCalledTimes(3);
            expect(stream).toHaveBeenCalledTimes(2);
            expect(state.widgets.value).toEqual(DETAIL.widgets);

            live.send('widgets', { widgets: [{ kind: 'qr', value: 'second' }] });
            await vi.advanceTimersByTimeAsync(CONNECTIONS_POLL_MS * 3);
            expect(get).toHaveBeenCalledTimes(3);
            expect(state.widgets.value).toEqual([{ kind: 'qr', value: 'second' }]);
            expect(state.error.value).toBeUndefined();
            scope.stop();
        } finally {
            vi.useRealTimers();
        }
    });

    it('a 404 of the stream for a deleted connection ends in the 404 error of the polled read', async () => {
        vi.useFakeTimers();

        try {
            const stream = vi.fn(async () => {
                throw apiError(404, 'not_found');
            });
            const get = vi.fn(async () => {
                if (get.mock.calls.length > 1) {
                    throw apiError(404, 'not_found');
                }

                return DETAIL;
            });
            const scope = effectScope();
            const state = scope.run(() => useConnection(fakeApi({ getOne: get, stream }), 'whatsapp', { write: true }))!;

            await vi.advanceTimersByTimeAsync(0);
            expect(state.error.value).toBeUndefined();

            await vi.advanceTimersByTimeAsync(CONNECTIONS_POLL_MS * 2);
            expect(state.error.value?.status).toBe(404);
            // without it the page says "not found" instead of a view that stopped
            expect(state.connection.value).toBeUndefined();
            expect(state.widgets.value).toEqual([]);
            expect(stream).toHaveBeenCalledTimes(1);
            scope.stop();
        } finally {
            vi.useRealTimers();
        }
    });

    it.each([
        ['the current QR', [{ kind: 'qr' as const, value: 'second' }]],
        ['no QR, which the handle dropped meanwhile', []],
    ])('keeps a shown QR while the stream reconnects, then shows what it opens with: %s', async (_name, held) => {
        const first = liveStream();
        const second = liveStream();
        const reconnect = Promise.withResolvers<void>();
        const stream = vi.fn(async () => (stream.mock.calls.length === 1 ? first : second).response.body!);
        const scope = effectScope();
        const state = scope.run(() => useConnection(fakeApi({
            getOne: async () => DETAIL,
            stream,
        }), 'whatsapp', { write: true, sleep: () => reconnect.promise }))!;

        await flush();
        expect(state.widgets.value).toEqual(DETAIL.widgets);

        first.end();
        await flush();
        expect(state.widgets.value).toEqual(DETAIL.widgets);
        expect(state.connection.value?.status).toBe('pairing');
        expect(state.error.value).toBeUndefined();

        reconnect.resolve();
        await flush();
        second.send('status', { status: 'pairing' });
        second.send('widgets', { widgets: held });
        await flush();
        expect(state.widgets.value).toEqual(held);
        scope.stop();
    });

    it.each([
        ['is refused by a server that is down', async () => {
            throw apiError(502);
        }],
        ['never answers', () => new Promise<never>(() => {})],
    ])('drops a shown QR one poll interval after the stream dropped when the reconnect %s, and polls again', async (_name, reconnect) => {
        vi.useFakeTimers();

        try {
            const live = liveStream();
            let down = false;
            const stream = vi.fn(async () => (down ? reconnect() : live.response.body!));
            const get = vi.fn(async () => {
                if (down) {
                    throw apiError(502);
                }

                return DETAIL;
            });
            const scope = effectScope();
            const state = scope.run(() => useConnection(fakeApi({ getOne: get, stream }), 'whatsapp', { write: true }))!;

            await vi.advanceTimersByTimeAsync(0);
            live.send('widgets', { widgets: DETAIL.widgets });
            await vi.advanceTimersByTimeAsync(CONNECTIONS_POLL_MS * 2);
            expect(get).toHaveBeenCalledTimes(1);

            down = true;
            live.end();
            await vi.advanceTimersByTimeAsync(CONNECTIONS_POLL_MS - 1);
            expect(state.widgets.value).toEqual(DETAIL.widgets);
            expect(get).toHaveBeenCalledTimes(1);

            await vi.advanceTimersByTimeAsync(1);
            expect(state.widgets.value).toEqual([]);
            expect(get).toHaveBeenCalledTimes(2);
            expect(state.error.value?.status).toBe(502);

            const opened = stream.mock.calls.length;

            // the polls find the server again; until then no stream is asked for
            await vi.advanceTimersByTimeAsync(CONNECTIONS_POLL_MS);
            expect(get).toHaveBeenCalledTimes(3);
            expect(stream).toHaveBeenCalledTimes(opened);

            const next = liveStream();

            down = false;
            stream.mockImplementation(async () => next.response.body!);
            await vi.advanceTimersByTimeAsync(CONNECTIONS_POLL_MS);
            expect(state.widgets.value).toEqual(DETAIL.widgets);
            expect(state.error.value).toBeUndefined();
            expect(stream).toHaveBeenCalledTimes(opened + 1);
            scope.stop();
        } finally {
            vi.useRealTimers();
        }
    });

    it('drops a shown QR when the reconnect is refused: the write permission is gone', async () => {
        const live = liveStream();
        const stream = vi.fn(async () => {
            if (stream.mock.calls.length > 1) {
                throw apiError(403, 'forbidden');
            }

            return live.response.body!;
        });
        const scope = effectScope();
        const state = scope.run(() => useConnection(fakeApi({
            getOne: async () => DETAIL,
            stream,
        }), 'whatsapp', { write: true, sleep: async () => {} }))!;

        await flush();
        expect(state.widgets.value).toEqual(DETAIL.widgets);

        live.end();
        await flush();
        await flush();
        expect(state.error.value?.status).toBe(403);
        expect(state.widgets.value).toEqual([]);
        scope.stop();
    });

    it.each([
        ['is answered without the writer-only part', async (): Promise<ConnectionDetailWire> => ({
            name: 'whatsapp', 
            type: 'whatsapp', 
            status: 'pairing', 
        })],
        ['fails', async (): Promise<ConnectionDetailWire> => {
            throw apiError(403, 'forbidden');
        }],
    ])('drops a QR kept after a 404 of the stream when the polled read %s', async (_name, answer) => {
        vi.useFakeTimers();

        try {
            const get = vi.fn(async () => (get.mock.calls.length === 1 ? DETAIL : answer()));
            const scope = effectScope();
            const state = scope.run(() => useConnection(fakeApi({
                getOne: get,
                stream: async () => {
                    throw apiError(404, 'not_found');
                },
            }), 'whatsapp', { write: true }))!;

            await vi.advanceTimersByTimeAsync(0);
            expect(state.widgets.value).toEqual(DETAIL.widgets);

            await vi.advanceTimersByTimeAsync(CONNECTIONS_POLL_MS);
            expect(get).toHaveBeenCalledTimes(2);
            expect(state.widgets.value).toEqual([]);
            scope.stop();
        } finally {
            vi.useRealTimers();
        }
    });

    it('drops a QR kept after a 404 of the stream one poll interval later while the polled read is still pending', async () => {
        vi.useFakeTimers();

        try {
            const slow = Promise.withResolvers<ConnectionDetailWire>();
            const get = vi.fn(async () => (get.mock.calls.length === 2 ? slow.promise : DETAIL));
            const scope = effectScope();
            const state = scope.run(() => useConnection(fakeApi({
                getOne: get,
                stream: async () => {
                    throw apiError(404, 'not_found');
                },
            }), 'whatsapp', { write: true }))!;

            await vi.advanceTimersByTimeAsync(CONNECTIONS_POLL_MS - 1);
            expect(state.widgets.value).toEqual(DETAIL.widgets);

            await vi.advanceTimersByTimeAsync(1);
            expect(get).toHaveBeenCalledTimes(2);
            expect(state.widgets.value).toEqual([]);

            // the answer brings the current one, with a time limit of its own
            slow.resolve({ ...DETAIL, widgets: [{ kind: 'qr', value: 'second' }] });
            await vi.advanceTimersByTimeAsync(0);
            expect(state.widgets.value).toEqual([{ kind: 'qr', value: 'second' }]);
            await vi.advanceTimersByTimeAsync(CONNECTIONS_POLL_MS - 1);
            expect(state.widgets.value).toEqual([{ kind: 'qr', value: 'second' }]);
            expect(get).toHaveBeenCalledTimes(2);
            scope.stop();
        } finally {
            vi.useRealTimers();
        }
    });

    it('a stream refused for good starts no polling', async () => {
        vi.useFakeTimers();

        try {
            const get = vi.fn(async () => DETAIL);
            const scope = effectScope();
            const state = scope.run(() => useConnection(fakeApi({
                getOne: get,
                stream: async () => {
                    throw apiError(403, 'forbidden');
                },
            }), 'whatsapp', { write: true }))!;

            await vi.advanceTimersByTimeAsync(CONNECTIONS_POLL_MS * 3);
            expect(get).toHaveBeenCalledTimes(1);
            expect(state.error.value?.status).toBe(403);
            scope.stop();
        } finally {
            vi.useRealTimers();
        }
    });

    it('a missing connection is a 404 error', async () => {
        const scope = effectScope();
        const state = scope.run(() => useConnection(fakeApi({
            getOne: async () => {
                throw apiError(404, 'not_found');
            },
        }), 'gone', { write: true }))!;

        await flush();
        expect(state.error.value?.status).toBe(404);
        expect(state.connection.value).toBeUndefined();
        scope.stop();
    });

    it('reset asks in the page, never through a browser dialog', async () => {
        vi.stubGlobal('confirm', () => {
            throw new Error('browser dialog');
        });

        const resets: string[] = [];
        const scope = effectScope();
        const state = scope.run(() => useConnection(fakeApi({
            getOne: async () => ({
                ...DETAIL,
                status: 'logged_out',
                widgets: [],
            }),
            stream: async () => sse([]).body!,
            reset: async (name) => {
                resets.push(name);

                return {
                    name,
                    type: 'whatsapp',
                    status: 'connecting',
                };
            },
        }), 'whatsapp', { write: true, sleep: () => new Promise(() => {}) }))!;

        await flush();
        state.askReset();
        expect(state.confirming.value).toBe(true);
        expect(resets).toEqual([]);

        state.cancelReset();
        expect(state.confirming.value).toBe(false);

        state.askReset();
        await state.confirmReset();
        expect(resets).toEqual(['whatsapp']);
        expect(state.confirming.value).toBe(false);
        expect(state.connection.value?.status).toBe('connecting');
        scope.stop();
    });

    it('a delayed reset response does not replace a newer status from the stream', async () => {
        const live = liveStream();
        const answer = Promise.withResolvers<Awaited<ReturnType<IConnectionAPI['reset']>>>();
        const scope = effectScope();
        const state = scope.run(() => useConnection(fakeApi({
            getOne: async () => ({
                ...DETAIL,
                status: 'logged_out',
                widgets: [],
            }),
            stream: async () => live.response.body!,
            reset: () => answer.promise,
        }), 'whatsapp', { write: true, sleep: () => new Promise(() => {}) }))!;

        await flush();
        state.askReset();

        const resetting = state.confirmReset();

        await flush();
        live.send('status', { status: 'pairing' });
        await flush();
        expect(state.connection.value?.status).toBe('pairing');
        answer.resolve({
            name: 'whatsapp',
            type: 'whatsapp',
            status: 'connecting',
        });
        await resetting;
        expect(state.connection.value?.status).toBe('pairing');
        expect(state.confirming.value).toBe(false);
        scope.stop();
    });

    it('a failed reset keeps the error and the status', async () => {
        const scope = effectScope();
        const state = scope.run(() => useConnection(fakeApi({
            getOne: async () => DETAIL,
            stream: async () => sse([]).body!,
            reset: async () => {
                throw apiError(403, 'forbidden');
            },
        }), 'whatsapp', { write: true, sleep: () => new Promise(() => {}) }))!;

        await flush();
        state.askReset();
        await state.confirmReset();
        expect(state.resetError.value?.status).toBe(403);
        expect(state.connection.value?.status).toBe('pairing');
        scope.stop();
    });

    it('a reset refused while held elsewhere keeps the server\'s message for the page', async () => {
        const message = 'The connection "whatsapp" is held by another process; reset it where it is held, or once it is no longer held elsewhere.';
        const scope = effectScope();
        const state = scope.run(() => useConnection(fakeApi({
            getOne: async () => ({
                ...DETAIL,
                status: 'held_elsewhere',
                widgets: [],
            }),
            stream: async () => sse([]).body!,
            reset: async () => {
                throw new ApiError(409, 'conflict', message);
            },
        }), 'whatsapp', { write: true, sleep: () => new Promise(() => {}) }))!;

        await flush();
        state.askReset();
        await state.confirmReset();
        expect(state.resetError.value?.status).toBe(409);
        expect(state.resetError.value?.message).toBe(message);
        expect(state.connection.value?.status).toBe('held_elsewhere');
        scope.stop();
    });
});
