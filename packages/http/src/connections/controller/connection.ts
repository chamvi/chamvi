/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    DBody,
    DConsumes,
    DContext,
    DController,
    DDelete,
    DGet,
    DPath,
    DPost,
    DProduces,
    DPut,
    DReturns,
    DSecurity,
    DStatus,
    DTags,
} from '@routup/decorators';
import type { IAppEvent } from 'routup';
import { useHttpContext } from '../../app/helpers/index.ts';
import { usePrincipal } from '../../auth/helpers/index.ts';
import { ForceLoggedInMiddleware, RequiredJsonBodyMiddleware } from '../../middleware/index.ts';
import { streamConnection } from '../stream/module.ts';
import type { ConnectionControllerContext, IConnectionConfigHttpService, IConnectionHttpService } from '../types.ts';
import type {
    ConnectionDetailView,
    ConnectionResetBody,
    ConnectionSaveBody,
    ConnectionSettingsView,
    ConnectionTestView,
    ConnectionView,
} from '@chamvi/core-kit';

/** Responses that can carry a pairing QR or stored settings stay out of every cache. */
function noStore(event: IAppEvent): void {
    event.response.headers.set('cache-control', 'private, no-store');
}

@DTags('connection')
@DSecurity([], 'bearer')
@DController('/connections')
export class ConnectionController {
    protected service: IConnectionHttpService;

    protected config: IConnectionConfigHttpService;

    constructor(ctx: ConnectionControllerContext) {
        this.service = ctx.service;
        this.config = ctx.config;
    }

    /** The live connections, the declared ones and the stored accounts the caller may read. */
    @DGet('', [ForceLoggedInMiddleware])
    async list(@DContext() event: IAppEvent): Promise<{ data: ConnectionView[] }> {
        return this.service.list(await usePrincipal(event));
    }

    /** The connection, with its widgets for a writer. */
    @DGet('/:name', [ForceLoggedInMiddleware])
    async get(
        @DPath('name') name: string,
        @DContext() event: IAppEvent,
    ): Promise<ConnectionDetailView> {
        // a writer's response can carry a pairing QR; set first on purpose, so error responses carry it too
        noStore(event);

        return this.service.get(name, await usePrincipal(event));
    }

    /** The connection's status and widgets as server-sent events. */
    @DGet('/:name/events', [ForceLoggedInMiddleware])
    @DProduces('text/event-stream')
    @DReturns(200, 'Server-sent events: the handle\'s status and widgets.')
    async events(
        @DPath('name') name: string,
        @DContext() event: IAppEvent,
    ): Promise<Response> {
        const handle = await this.service.requireWritable(name, await usePrincipal(event));

        return streamConnection(event, useHttpContext(event), handle);
    }

    /** Starts the connection's reset. */
    @DPost('/:name/reset', [ForceLoggedInMiddleware])
    @DStatus(202)
    async reset(
        @DPath('name') name: string,
        @DContext() event: IAppEvent,
    ): Promise<ConnectionView> {
        return this.service.reset(name, await usePrincipal(event));
    }

    /** The stored settings and every field's source. */
    @DGet('/:name/config', [ForceLoggedInMiddleware])
    async read(
        @DPath('name') name: string,
        @DContext() event: IAppEvent,
    ): Promise<ConnectionSettingsView> {
        // set first on purpose, so error responses carry it too
        noStore(event);

        return this.config.read(name, await usePrincipal(event));
    }

    /** Saves settings and secrets. */
    @DPut('/:name/config', [ForceLoggedInMiddleware, RequiredJsonBodyMiddleware])
    @DConsumes('application/json', 'application/*+json')
    async update(
        @DPath('name') name: string,
        @DBody() data: ConnectionSaveBody,
        @DContext() event: IAppEvent,
    ): Promise<ConnectionSettingsView> {
        // set first on purpose, so error responses carry it too
        noStore(event);

        return this.config.update(name, data, await usePrincipal(event));
    }

    /** Discards stored secrets that can no longer be read; the settings stay. */
    @DPost('/:name/config/reset', [ForceLoggedInMiddleware, RequiredJsonBodyMiddleware])
    @DConsumes('application/json', 'application/*+json')
    async resetConfig(
        @DPath('name') name: string,
        @DBody() data: ConnectionResetBody,
        @DContext() event: IAppEvent,
    ): Promise<ConnectionSettingsView> {
        // set first on purpose, so error responses carry it too
        noStore(event);

        return this.config.reset(name, data, await usePrincipal(event));
    }

    /** Deletes a stored account. */
    @DDelete('/:name', [ForceLoggedInMiddleware])
    async delete(
        @DPath('name') name: string,
        @DContext() event: IAppEvent,
    ): Promise<{ restartRequired: boolean }> {
        return this.config.delete(name, await usePrincipal(event));
    }

    /** Tests the saved values; the body is never read. */
    @DPost('/:name/test', [ForceLoggedInMiddleware])
    async test(
        @DPath('name') name: string,
        @DContext() event: IAppEvent,
    ): Promise<ConnectionTestView> {
        return this.config.test(name, event.request.signal, await usePrincipal(event));
    }
}
