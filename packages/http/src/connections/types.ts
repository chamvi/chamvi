/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { IConnectionHandle } from '@chamvi/core';
import type {
    ConnectionCreateBody,
    ConnectionDetailView,
    ConnectionResetBody,
    ConnectionSaveBody,
    ConnectionSettingsView,
    ConnectionTestView,
    ConnectionTypeView,
    ConnectionView,
    UiPage,
} from '@chamvi/core-kit';
import type { HttpContext } from '../app/types.ts';
import type { Principal } from '../auth/types.ts';

// #region services
/** What `ConnectionHttpService` needs of the http context. */
export type ConnectionHttpServiceContext = Pick<HttpContext, 'connections' | 'connectionConfigService' | 'clock' | 'onError'>;

/**
 * The connection handles joined with what is declared and stored.
 * `chamvi_connection_read` for a connection's `{ name, type }` lists and
 * shows it, `chamvi_connection_write` (which implies read) also sees its
 * widgets (a pairing QR), streams it and resets it; the check runs before
 * the 404, so a refusal says nothing about the name.
 */
export interface IConnectionHttpService {
    /** The connections the principal may read; never widgets. */
    list(principal: Principal): Promise<{ data: ConnectionView[] }>;
    /** 403, then 404; a writer also gets the widgets, `canReset` and `live`. */
    get(name: string, principal: Principal): Promise<ConnectionDetailView>;
    /** The handle of `name` the principal may write (403, then 404). */
    requireWritable(name: string, principal: Principal): Promise<IConnectionHandle>;
    /**
     * Starts the handle's reset (its rejection goes to `onError`): 404
     * without one, 409 while the connection is `held_elsewhere`.
     */
    reset(name: string, principal: Principal): Promise<ConnectionView>;
}

/** What `ConnectionConfigHttpService` needs of the http context. */
export type ConnectionConfigHttpServiceContext = Pick<HttpContext, 'connectionTypes' | 'connectionConfigService' | 'clock' | 'uiPages' | 'basePath'>;

/**
 * The configuration API of a principal: core's `ConnectionConfigService`
 * holds every rule, the permissions and the check order; the type listing
 * and the UI pages are http's own.
 */
export interface IConnectionConfigHttpService {
    types(principal: Principal): Promise<{ data: ConnectionTypeView[] }>;
    uiPages(principal: Principal): Promise<{ data: UiPage[] }>;
    /** `data` is untrusted, validated by core after the access check. */
    create(type: string, data: ConnectionCreateBody, principal: Principal): Promise<ConnectionSettingsView & { name: string }>;
    read(name: string, principal: Principal): Promise<ConnectionSettingsView>;
    /** `data` is untrusted, validated by core after the access check. */
    update(name: string, data: ConnectionSaveBody, principal: Principal): Promise<ConnectionSettingsView>;
    /**
     * Discards stored secrets that no longer open; the handle's session reset
     * is `IConnectionHttpService.reset`. `data` is untrusted, validated by
     * core after the access check.
     */
    reset(name: string, data: ConnectionResetBody, principal: Principal): Promise<ConnectionSettingsView>;
    delete(name: string, principal: Principal): Promise<{ restartRequired: boolean }>;
    /** Saved values only, bounded by `signal` and a deadline on the clock. */
    test(name: string, signal: AbortSignal, principal: Principal): Promise<ConnectionTestView>;
}

export type ConnectionControllerContext = {
    service: IConnectionHttpService;
    config: IConnectionConfigHttpService;
};

export type ConnectionConfigControllerContext = {
    config: IConnectionConfigHttpService;
};

// #endregion services
