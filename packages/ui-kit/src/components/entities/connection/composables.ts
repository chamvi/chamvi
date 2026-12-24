/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { onScopeDispose, shallowRef } from 'vue';
import { asApiError, openConnectionStream, retryDelayOf } from '@chamvi/http-kit';
import type {
    ApiError,
    ConnectionDetailWire,
    ConnectionWidgetWire,
    ConnectionWire,
    IConnectionAPI,
    IConnectionStream,
} from '@chamvi/http-kit';
import { createPoller } from '../../../core/polling/module.ts';
import { CONNECTIONS_POLL_MS } from './constants.ts';
import type { UseConnectionOptions } from './types.ts';

/** `GET /connections`, refreshed every `CONNECTIONS_POLL_MS` while the scope lives. */
export function useConnections(api: IConnectionAPI) {
    const connections = shallowRef<ConnectionWire[]>([]);
    const error = shallowRef<ApiError>();
    const loaded = shallowRef(false);
    const poller = createPoller(async () => {
        try {
            connections.value = await api.getMany();
            error.value = undefined;

            return undefined;
        } catch (e) {
            error.value = asApiError(e);

            return retryDelayOf(error.value);
        } finally {
            loaded.value = true;
        }
    }, CONNECTIONS_POLL_MS);

    poller.start();
    onScopeDispose(() => poller.stop());

    return {
        connections,
        error,
        loaded,
        refresh: () => poller.refresh(),
    };
}

/**
 * One connection: a writer loads it and then follows its event stream
 * (status and widgets live, the QR included); a reader, who gets no
 * widgets and may not open the stream, polls the status. `write` is the
 * name-level verdict, an upper bound: the caller writes this connection
 * (`writable`) only when the server also sent the writer-only `widgets`.
 * A stream that reaches a replica without the handle is no error: the
 * polling goes on and opens it again once a poll finds a handle.
 * The shown widgets stay while the stream is down, until the reconnected
 * stream (it opens with the current ones) or the next poll answers. A stream
 * that delivers nothing for `CONNECTIONS_POLL_MS` after it opened or dropped
 * is given up: the widgets go and the polling goes on. The same limit holds
 * after a 404, however long the next poll takes to answer.
 * The reset asks for a confirmation in the page (`askReset`, then
 * `confirmReset`).
 */
export function useConnection(api: IConnectionAPI, name: string, options: UseConnectionOptions) {
    const connection = shallowRef<ConnectionDetailWire>();
    const widgets = shallowRef<ConnectionWidgetWire[]>([]);
    const writable = shallowRef(false);
    const error = shallowRef<ApiError>();
    const confirming = shallowRef(false);
    const resetting = shallowRef(false);
    const resetError = shallowRef<ApiError>();
    let stream: IConnectionStream | undefined;
    /** A stream is open or stopped for good: the polls pause. */
    let following = false;
    let disposed = false;
    /** Runs from a stream's opening or drop to its next event, past a 404 to the next poll's answer. */
    let silence: ReturnType<typeof setTimeout> | undefined;
    // counts the statuses the stream delivered: a reset response is older than any received since its request
    let statusRevision = 0;

    function endSilence(): void {
        clearTimeout(silence);
        silence = undefined;
    }

    function beginSilence(): void {
        silence ??= setTimeout(() => {
            silence = undefined;
            // a QR is stale by now
            widgets.value = [];

            // after a 404 the polls go on already
            if (!following) {
                return;
            }

            stream?.close();
            following = false;
            void poller.refresh();
        }, CONNECTIONS_POLL_MS);
    }

    function follow(): void {
        following = true;
        beginSilence();
        stream = openConnectionStream({
            api,
            name,
            sleep: options.sleep,
            onEvent: (event) => {
                endSilence();

                if (!connection.value) {
                    return;
                }

                if (event.type === 'status') {
                    statusRevision++;
                    connection.value = { ...connection.value, status: event.status };
                } else {
                    widgets.value = event.widgets;
                }
            },
            onDisconnect: beginSilence,
            // no replica is asked again before the next poll is due, whose answer replaces the widgets;
            // the silence runs on, since that answer may take longer than a QR is current
            onUnavailable: () => {
                following = false;
            },
            onError: (e) => {
                endSilence();
                // the stream stopped for good: a QR fetched before it would stay on the page, stale
                widgets.value = [];
                error.value = e;
            },
        });
    }

    const poller = createPoller(async () => {
        if (following) {
            return undefined;
        }

        try {
            const detail = await api.getOne(name);

            endSilence();
            connection.value = detail;
            // write may be held for another connection only: the server sends widgets to a writer of this one
            writable.value = options.write && detail.widgets !== undefined;
            widgets.value = writable.value ? detail.widgets ?? [] : [];
            error.value = undefined;

            // no handle in this process means no stream: keep polling until one runs
            if (writable.value && !disposed && detail.live !== false) {
                // the stream carries every change from here on
                follow();
            }

            return undefined;
        } catch (e) {
            error.value = asApiError(e);
            // a QR kept since the stream ended may be stale by now, or the permission gone
            endSilence();
            widgets.value = [];

            if (error.value.status === 404) {
                // deleted: nothing of it stays on the page
                connection.value = undefined;
            }

            return retryDelayOf(error.value);
        }
    }, CONNECTIONS_POLL_MS);

    poller.start();
    onScopeDispose(() => {
        disposed = true;
        endSilence();
        poller.stop();
        stream?.close();
    });

    return {
        connection,
        widgets,
        writable,
        error,
        confirming,
        resetting,
        resetError,
        askReset(): void {
            resetError.value = undefined;
            confirming.value = true;
        },
        cancelReset(): void {
            confirming.value = false;
        },
        async confirmReset(): Promise<void> {
            if (!confirming.value || resetting.value) {
                return;
            }

            resetting.value = true;

            const revision = statusRevision;

            try {
                const view = await api.reset(name);

                // the stream stays authoritative: keep a status it delivered while the request was in flight
                const live = revision === statusRevision ? undefined : connection.value?.status;

                connection.value = { ...connection.value, ...view };

                if (live) {
                    connection.value = { ...connection.value, status: live };
                }

                confirming.value = false;
            } catch (e) {
                resetError.value = asApiError(e);
            } finally {
                resetting.value = false;
            }
        },
    };
}
