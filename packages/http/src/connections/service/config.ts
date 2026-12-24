/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    assertConnectionAccess,
    connectionResource,
} from '@chamvi/core';
import type {
    ActorContext,
    ConnectionValues,
} from '@chamvi/core';
import { ConflictError, NotFoundError } from '@chamvi/errors';
import { buildActorContext } from '../../auth/helpers/index.ts';
import type { Principal } from '../../auth/types.ts';
import type {
    ConnectionCreateBody,
    ConnectionSaveBody,
    ConnectionSettingsView,
    ConnectionTestView,
    ConnectionTypeView,
    UiPage,
} from '@chamvi/core-kit';
import {
    findTarget,
    isEditable,
    lockedValues,
    refuseWithoutKeyring,
    runTest,
    serializeType,
    testFailureMessage,
} from '../helpers/index.ts';
import type { ConfigTarget, ConnectionConfigServiceContext, IConnectionConfigService } from '../types.ts';

/** The configuration API over the connection types, the config store and the stored rows. */
export class ConnectionConfigService implements IConnectionConfigService {
    protected ctx: ConnectionConfigServiceContext;

    constructor(ctx: ConnectionConfigServiceContext) {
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
        return this.ctx.connectionConfig.create(type, data, this.actor(principal));
    }

    async read(name: string, principal: Principal): Promise<ConnectionSettingsView> {
        return this.ctx.connectionConfig.getOne(name, this.actor(principal));
    }

    async update(name: string, data: ConnectionSaveBody, principal: Principal): Promise<ConnectionSettingsView> {
        return this.ctx.connectionConfig.save(name, data, this.actor(principal));
    }

    async delete(name: string, principal: Principal): Promise<{ restartRequired: boolean }> {
        return this.ctx.connectionConfig.delete(name, this.actor(principal), `http:${principal.id}`);
    }

    async test(name: string, signal: AbortSignal, principal: Principal): Promise<ConnectionTestView> {
        const target = await this.requireTarget(principal, name, true);
        const { definition } = target;
        // a module's own test (its endpoint, its fetch) wins over the type's, which the first module built
        const test = target.declared?.test ?? definition.test;

        if (!test) {
            throw new NotFoundError({ message: `The connection type "${definition.type}" offers no test.` });
        }

        const editable = isEditable(this.ctx, target);
        // only what is saved: the request body is never read. A connection set in code never loads the store,
        // so a row an earlier deployment left says nothing about it and is not read
        const stored = editable ?
            await refuseWithoutKeyring(async () => this.ctx.connectionConfigs?.read(target.name)) :
            undefined;
        const values: ConnectionValues = { ...stored?.values, ...lockedValues(target) };
        const missing = definition.fields.filter((field) => field.required && !Object.hasOwn(values, field.key));

        if (missing.length > 0) {
            // a built App passed in code holds no values this process could test with
            throw new ConflictError({
                message: editable ?
                    `Save ${missing.map((field) => field.label).join(', ')} first.` :
                    `The connection "${target.name}" is set in code and cannot be tested here.`,
            });
        }

        try {
            await runTest(this.ctx, test, values, signal);

            return { ok: true };
        } catch (error) {
            const secrets = definition.fields
                .filter((field) => field.kind === 'secret')
                .map((field) => values[field.key])
                .filter((value): value is string => typeof value === 'string');

            return { ok: false, message: testFailureMessage(error, secrets) };
        }
    }

    /**
     * The target `name` the principal may read, or may write with `write`: 403
     * before the 404 (an unknown name is checked without a type), so a
     * principal without the grant cannot probe names; then 404.
     */
    protected async requireTarget(principal: Principal, name: string, write = false): Promise<ConfigTarget> {
        let target: ConfigTarget | undefined;
        let failure: { error: unknown } | undefined;

        try {
            target = await findTarget(this.ctx, name);
        } catch (error) {
            // a lookup refusing the name (400) answers only a principal the check lets through
            failure = { error };
        }

        await assertConnectionAccess(this.actor(principal), connectionResource(name, target?.definition.type), write);

        if (failure) {
            throw failure.error;
        }

        if (!target) {
            throw new NotFoundError({ message: `The connection "${name}" has no configuration.` });
        }

        return target;
    }

    /** The actor core's connection rule checks the principal with. */
    protected actor(principal: Principal): ActorContext {
        return buildActorContext(principal, this.ctx.clock);
    }
}
