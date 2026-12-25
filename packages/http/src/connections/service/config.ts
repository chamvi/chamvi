/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ActorContext } from '@chamvi/core';
import type {
    ConnectionCreateBody,
    ConnectionResetBody,
    ConnectionSaveBody,
    ConnectionSettingsView,
    ConnectionTestView,
    ConnectionTypeView,
    UiPage,
} from '@chamvi/core-kit';
import { buildActorContext } from '../../auth/helpers/index.ts';
import type { Principal } from '../../auth/types.ts';
import { serializeType } from '../helpers/index.ts';
import type { ConnectionConfigHttpServiceContext, IConnectionConfigHttpService } from '../types.ts';

/** The bridge from a request's principal to core's `ConnectionConfigService`. */
export class ConnectionConfigHttpService implements IConnectionConfigHttpService {
    protected ctx: ConnectionConfigHttpServiceContext;

    constructor(ctx: ConnectionConfigHttpServiceContext) {
        this.ctx = ctx;
    }

    async types(): Promise<{ data: ConnectionTypeView[] }> {
        const seen = new Set<string>();
        const types: ConnectionTypeView[] = [];

        // a type with named instances may have one provider per module: the listing has one entry
        for (const provider of this.ctx.connectionTypes()) {
            if (!seen.has(provider.definition.type)) {
                seen.add(provider.definition.type);
                types.push(serializeType(this.ctx, provider));
            }
        }

        return { data: types };
    }

    async uiPages(): Promise<{ data: UiPage[] }> {
        return {
            data: this.ctx.uiPages().map((page) => ({
                ...page,
                path: `${this.ctx.basePath}${page.path}`,
            })),
        };
    }

    async create(type: string, data: ConnectionCreateBody, principal: Principal): Promise<ConnectionSettingsView & { name: string }> {
        return this.ctx.connectionConfigService.create(type, data, this.actor(principal));
    }

    async read(name: string, principal: Principal): Promise<ConnectionSettingsView> {
        return this.ctx.connectionConfigService.getOne(name, this.actor(principal));
    }

    async update(name: string, data: ConnectionSaveBody, principal: Principal): Promise<ConnectionSettingsView> {
        return this.ctx.connectionConfigService.save(name, data, this.actor(principal), this.owner(principal));
    }

    async reset(name: string, data: ConnectionResetBody, principal: Principal): Promise<ConnectionSettingsView> {
        return this.ctx.connectionConfigService.reset(name, data, this.actor(principal), this.owner(principal));
    }

    async delete(name: string, principal: Principal): Promise<{ restartRequired: boolean }> {
        return this.ctx.connectionConfigService.delete(name, this.actor(principal), this.owner(principal));
    }

    async test(name: string, signal: AbortSignal, principal: Principal): Promise<ConnectionTestView> {
        return this.ctx.connectionConfigService.test(name, signal, this.actor(principal));
    }

    /** The actor core's connection rule checks the principal with. */
    protected actor(principal: Principal): ActorContext {
        return buildActorContext(principal, this.ctx.clock);
    }

    /** The prefix of the lease owner a write holds the connection under. */
    protected owner(principal: Principal): string {
        return `http:${principal.id}`;
    }
}
