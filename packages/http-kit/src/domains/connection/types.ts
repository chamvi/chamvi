/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type {
    ConnectionCreateBody,
    ConnectionDetailView,
    ConnectionResetBody,
    ConnectionSaveBody,
    ConnectionSettingsView,
    ConnectionStatus,
    ConnectionTestView,
    ConnectionView,
    ConnectionWidget,
} from '@chamvi/core-kit';
import type { ApiError } from '../../error/module.ts';
import type { APIRequestOptions } from '../types.ts';

export type ConnectionWire = ConnectionView;

/** `GET /connections/:name`: `widgets` only for a holder of `chamvi_connection_write` for it. */
export type ConnectionDetailWire = ConnectionDetailView;

export type ConnectionWidgetWire = ConnectionWidget;

/** `GET /connections/:name/config`: a secret only ever as a `set` flag. */
export type ConnectionSettingsWire = ConnectionSettingsView;

export type ConnectionTestWire = ConnectionTestView;

/** The `/connections` routes, an account's configuration among them; a secret travels only in a request body. */
export interface IConnectionAPI {
    getMany(options?: APIRequestOptions): Promise<ConnectionWire[]>;
    getOne(name: string, options?: APIRequestOptions): Promise<ConnectionDetailWire>;
    reset(name: string, options?: APIRequestOptions): Promise<ConnectionWire>;
    /** The `text/event-stream` body of `GET /connections/:name/events`. */
    stream(name: string, options?: APIRequestOptions): Promise<ReadableStream<Uint8Array>>;
    getConfig(name: string, options?: APIRequestOptions): Promise<ConnectionSettingsWire>;
    /** `POST /connection-types/:type/connections`. */
    create(type: string, body: ConnectionCreateBody, options?: APIRequestOptions): Promise<ConnectionSettingsWire & { name: string }>;
    /** `PUT /connections/:name/config`. */
    save(name: string, body: ConnectionSaveBody, options?: APIRequestOptions): Promise<ConnectionSettingsWire>;
    /**
     * `POST /connections/:name/config/reset`: discards stored secrets that no
     * longer open. `reset()` is the live connection's session reset.
     */
    resetConfig(name: string, body: ConnectionResetBody, options?: APIRequestOptions): Promise<ConnectionSettingsWire>;
    delete(name: string, options?: APIRequestOptions): Promise<{ restartRequired: boolean }>;
    test(name: string, options?: APIRequestOptions): Promise<ConnectionTestWire>;
}

export type ConnectionStreamEvent = { type: 'status'; status: ConnectionStatus } |
    { type: 'widgets'; widgets: ConnectionWidgetWire[] };

export type ConnectionStreamOptions = {
    api: Pick<IConnectionAPI, 'stream'>;
    name: string;
    onEvent: (event: ConnectionStreamEvent) => void;
    /** A 400, 401 or 403: no reconnect. */
    onError?: (error: ApiError) => void;
    /** The stream dropped or did not open; it is opened again after a wait. */
    onDisconnect?: () => void;
    /**
     * A 404: the replica that got the request holds no handle, or the
     * connection does not exist. The stream ends; `onError` is not called.
     */
    onUnavailable?: () => void;
    /** Waits between reconnects; resolves early when the signal aborts. */
    sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
};

export interface IConnectionStream {
    close(): void;
}
