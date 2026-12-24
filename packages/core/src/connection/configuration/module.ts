/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ConnectionValidator, ValidatorGroup } from '@chamvi/core-kit';
import type { ConnectionCreateBody, ConnectionSaveBody, ConnectionSettingsView } from '@chamvi/core-kit';
import { ConflictError, NotFoundError } from '@chamvi/errors';
import type { ActorContext } from '../../actor/types.ts';
import { ConnectionChangedError } from '../../errors/index.ts';
import { assertConnectionCreate } from '../../permission/connection.ts';
import { validateBody } from '../../service/helpers.ts';
import { isConnectionDeletable, isConnectionEditable } from '../declared.ts';
import { storedConnectionName } from '../resolve.ts';
import type { ConnectionConfigUpdate, ConnectionValues, IConnectionConfigStore } from '../types.ts';
import { assertConnectionName } from '../validate.ts';
import {
    assertConnectionSecretsRebound,
    assertConnectionUnique,
    buildConnectionSettingsView,
    connectionIdentityValues,
    findDeclaredTarget,
    isConnectionConfigUnchanged,
    isConnectionLoaded,
    listConnectionTargets,
    refuseWithoutKeyring,
    requireConnectionConfigs,
    requireConnectionTarget,
    toConnectionConfigUpdate,
} from './helpers/index.ts';
import type { ConnectionConfigServiceContext, ConnectionTarget, IConnectionConfigService } from './types.ts';

/** The configuration rules over the connection types, the config store and the stored rows. */
export class ConnectionConfigService implements IConnectionConfigService {
    protected ctx: ConnectionConfigServiceContext;

    protected validator: ConnectionValidator;

    constructor(ctx: ConnectionConfigServiceContext) {
        this.ctx = ctx;
        this.validator = new ConnectionValidator();
    }

    getTargets(): Promise<ConnectionTarget[]> {
        return listConnectionTargets(this.ctx);
    }

    describe(target: ConnectionTarget): Promise<ConnectionSettingsView> {
        return buildConnectionSettingsView(this.ctx, target);
    }

    async create(type: string, data: unknown, actor: ActorContext): Promise<ConnectionSettingsView & { name: string }> {
        // before the 404, so an unknown type is refused like a foreign one
        await assertConnectionCreate(actor, type);

        const provider = this.ctx.types().find((candidate) => candidate.definition.type === type);

        if (!provider) {
            throw new NotFoundError({ message: `The connection type "${type}" does not exist.` });
        }

        const { definition } = provider;
        const configs = requireConnectionConfigs(this.ctx);

        if (!definition.multiple || !provider.creatable()) {
            throw new ConflictError({ message: `Accounts of the type "${type}" cannot be added here.` });
        }

        const body = await validateBody(this.validator, data, { group: ValidatorGroup.CREATE }) as ConnectionCreateBody;
        const name = storedConnectionName(type, body.account);

        assertConnectionName(name);

        if (await findDeclaredTarget(this.ctx, name)) {
            throw new ConflictError({ message: `The connection "${name}" already exists.` });
        }

        const update = toConnectionConfigUpdate(definition, {
            settings: body.settings,
            ...(body.secrets && { set: body.secrets }),
        }, undefined, undefined);

        await assertConnectionUnique(this.ctx, definition, { ...update.settings, ...update.secrets?.set } as ConnectionValues);
        await refuseWithoutKeyring(async () => {
            if (!await configs.create(name, type, update)) {
                await this.repairBareRow(configs, name, type, update);
            }
        });

        return { name, ...await this.describe({ name, definition }) };
    }

    async getOne(name: string, actor: ActorContext): Promise<ConnectionSettingsView> {
        const target = await requireConnectionTarget(this.ctx, actor, name);

        return this.describe(target);
    }

    async save(name: string, data: unknown, actor: ActorContext): Promise<ConnectionSettingsView> {
        const target = await requireConnectionTarget(this.ctx, actor, name, true);
        const configs = requireConnectionConfigs(this.ctx);

        if (!isConnectionEditable(target, true)) {
            throw new ConflictError({ message: `The connection "${target.name}" is set in code and cannot be edited here.` });
        }

        const body = await validateBody(this.validator, data, { group: ValidatorGroup.UPDATE }) as ConnectionSaveBody;
        const stored = await configs.describe(target.name);

        // the form was made from another state: another save, a reset or a delete and create landed since
        if ((stored?.revision ?? 0) !== body.revision || stored?.generation !== body.generation) {
            throw new ConnectionChangedError(target.name);
        }

        const update = toConnectionConfigUpdate(target.definition, {
            ...(body.settings && { settings: body.settings }),
            ...(body.secrets?.set && { set: body.secrets.set }),
            ...(body.secrets?.clear && { clear: body.secrets.clear }),
        }, target, stored);

        assertConnectionSecretsRebound(target, stored, update);

        if (update.settings && target.definition.uniqueId) {
            const before = target.definition.uniqueId(connectionIdentityValues(target, stored?.settings));
            const after = connectionIdentityValues(target, update.settings);

            // an unchanged identity stays allowed: env may already declare a twin
            if (target.definition.uniqueId(after) !== before) {
                await assertConnectionUnique(this.ctx, target.definition, after, target.name);
            }
        }

        if (isConnectionConfigUnchanged(update, stored)) {
            return this.describe(target);
        }

        await refuseWithoutKeyring(async () => {
            // a declared connection has no row until its first save; create leaves an existing one alone.
            // The checks above read `stored`: a save that landed since then refuses this one (409),
            // so a rebinding check never passes on a snapshot another save replaced
            if (stored) {
                await configs.update(target.name, update, { revision: stored.revision, generation: stored.generation });
            } else if (!await configs.create(target.name, target.definition.type, update)) {
                // another save created the row meanwhile: these checks never saw its values
                throw new ConnectionChangedError(target.name);
            }
        });

        return this.describe(target);
    }

    async delete(name: string, actor: ActorContext, owner: string): Promise<{ restartRequired: boolean }> {
        const target = await requireConnectionTarget(this.ctx, actor, name, true);
        const configs = requireConnectionConfigs(this.ctx);

        if (!isConnectionDeletable(target, true)) {
            throw new ConflictError({ message: `The connection "${target.name}" is declared by a module or the environment and cannot be deleted.` });
        }

        await configs.delete(target.name, owner);

        return { restartRequired: isConnectionLoaded(this.ctx, target.name) };
    }

    /**
     * `create` found the name taken: a row with no config is what a crash between
     * the row and its config leaves, so the typed values repair it; anything else
     * is a real clash. The same row is what a create in flight holds before its
     * config write, so the repair is guarded by the revision it read: one of the
     * two writes is refused.
     */
    protected async repairBareRow(
        configs: IConnectionConfigStore,
        name: string,
        type: string,
        update: ConnectionConfigUpdate,
    ): Promise<void> {
        const row = await this.ctx.connectionService?.findOne(name);
        const stored = await configs.describe(name);

        if (row?.type !== type || stored?.revision !== 0) {
            throw new ConflictError({ message: `The connection "${name}" already exists.` });
        }

        await configs.update(name, update, { revision: stored.revision, generation: stored.generation });
    }
}
