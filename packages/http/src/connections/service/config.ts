/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { assertConnectionAccess, assertConnectionCreate, connectionResource } from '@chamvi/core';
import type { ActorContext, IConnectionConfigService } from '@chamvi/core';
import type {
    ConnectionCreateBody,
    ConnectionResetBody,
    ConnectionSaveBody,
    ConnectionSettingsView,
    ConnectionTestView,
    ConnectionTypeView,
    UiPage,
} from '@chamvi/core-kit';
import { NotFoundError } from '@chamvi/errors';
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
        const actor = this.actor(principal);
        const service = await this.requireService(
            () => assertConnectionCreate(actor, type),
            `The connection type "${type}" does not exist.`,
        );

        return service.create(type, data, actor);
    }

    async read(name: string, principal: Principal): Promise<ConnectionSettingsView> {
        const actor = this.actor(principal);
        const service = await this.requireAccess(actor, name);

        return service.getOne(name, actor);
    }

    async update(name: string, data: ConnectionSaveBody, principal: Principal): Promise<ConnectionSettingsView> {
        const { actor, service } = await this.requireWriter(name, principal);

        return service.save(name, data, actor, this.owner(principal));
    }

    async reset(name: string, data: ConnectionResetBody, principal: Principal): Promise<ConnectionSettingsView> {
        const { actor, service } = await this.requireWriter(name, principal);

        return service.reset(name, data, actor, this.owner(principal));
    }

    async delete(name: string, principal: Principal): Promise<{ restartRequired: boolean }> {
        const { actor, service } = await this.requireWriter(name, principal);

        return service.delete(name, actor, this.owner(principal));
    }

    async test(name: string, signal: AbortSignal, principal: Principal): Promise<ConnectionTestView> {
        const { actor, service } = await this.requireWriter(name, principal);

        return service.test(name, signal, actor);
    }

    /**
     * The engine's configuration service, which checks the access itself. An
     * engine without one has no configurable connection: `assertAccess`, then
     * a NotFoundError, as the service answers an unknown name or type.
     */
    protected async requireService(assertAccess: () => Promise<void>, missing: string): Promise<IConnectionConfigService> {
        const { connectionConfigService } = this.ctx;

        if (!connectionConfigService) {
            await assertAccess();

            throw new NotFoundError({ message: missing });
        }

        return connectionConfigService;
    }

    protected requireAccess(actor: ActorContext, name: string, write = false): Promise<IConnectionConfigService> {
        return this.requireService(
            () => assertConnectionAccess(actor, connectionResource(name, undefined), write),
            `The connection "${name}" has no configuration.`,
        );
    }

    protected async requireWriter(name: string, principal: Principal): Promise<{ actor: ActorContext; service: IConnectionConfigService }> {
        const actor = this.actor(principal);
        const service = await this.requireAccess(actor, name, true);

        return { actor, service };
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
