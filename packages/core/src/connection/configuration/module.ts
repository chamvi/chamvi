/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ConnectionResetValidator, ConnectionValidator, ValidatorGroup } from '@chamvi/core-kit';
import type {
    ConnectionCreateBody,
    ConnectionResetBody,
    ConnectionSaveBody,
    ConnectionSettingsView,
    ConnectionTestView,
} from '@chamvi/core-kit';
import { ConflictError, NotFoundError } from '@chamvi/errors';
import type { ActorContext } from '../../actor/types.ts';
import { ConnectionChangedError, DecryptionFailedError } from '../../errors/index.ts';
import { assertConnectionCreate, canReadConnection, connectionResource } from '../../permission/connection.ts';
import { validateBody } from '../../service/helpers.ts';
import { storedConnectionName } from '../resolve.ts';
import type {
    ConnectionConfigUpdate,
    ConnectionConfigView,
    ConnectionStoredValues,
    ConnectionTestContext,
    ConnectionValues,
    IConnectionConfigStore,
} from '../types.ts';
import { assertConnectionName } from '../validate.ts';
import {
    assertConnectionSecretsRebound,
    assertConnectionUnique,
    buildConnectionListEntry,
    buildConnectionSettingsView,
    connectionIdentityValues,
    connectionTestFailureMessage,
    findDeclaredTarget,
    isConnectionConfigUnchanged,
    isConnectionDeletable,
    isConnectionEditable,
    isConnectionLoaded,
    isConnectionReloadAwaited,
    listConnectionTargets,
    lockedConnectionValues,
    missingRepairFields,
    refuseLostLease,
    refuseWithoutKeyring,
    requireConnectionConfigs,
    requireConnectionTarget,
    runConnectionTest,
    toConnectionConfigUpdate,
} from './helpers/index.ts';
import type { ConnectionTarget } from './helpers/types.ts';
import type { ConnectionConfigServiceContext, ConnectionListEntry, IConnectionConfigService } from './types.ts';

/** The configuration rules over the connection types, the config store and the stored rows. */
export class ConnectionConfigService implements IConnectionConfigService {
    protected ctx: ConnectionConfigServiceContext;

    protected validator: ConnectionValidator;

    protected resetValidator: ConnectionResetValidator;

    constructor(ctx: ConnectionConfigServiceContext) {
        this.ctx = ctx;
        this.validator = new ConnectionValidator();
        this.resetValidator = new ConnectionResetValidator();
    }

    async list(actor: ActorContext): Promise<ConnectionListEntry[]> {
        const entries: ConnectionListEntry[] = [];

        for (const target of await listConnectionTargets(this.ctx)) {
            if (await canReadConnection(actor, connectionResource(target.name, target.definition.type))) {
                entries.push(await buildConnectionListEntry(this.ctx, target));
            }
        }

        return entries;
    }

    isCreatable(type: string): boolean {
        const provider = this.ctx.types().find((candidate) => candidate.definition.type === type);

        return this.ctx.configs !== undefined && provider !== undefined && provider.definition.multiple && provider.creatable();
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

        if (!this.isCreatable(type)) {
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

        return { name, ...await buildConnectionSettingsView(this.ctx, { name, definition }) };
    }

    async getOne(name: string, actor: ActorContext): Promise<ConnectionSettingsView> {
        const target = await requireConnectionTarget(this.ctx, actor, name);

        return buildConnectionSettingsView(this.ctx, target);
    }

    async save(name: string, data: unknown, actor: ActorContext, owner: string): Promise<ConnectionSettingsView> {
        const { target, configs } = await this.requireEditable(name, actor);
        const body = await validateBody(this.validator, data, { group: ValidatorGroup.UPDATE }) as ConnectionSaveBody;
        const stored = await this.describeExpected(configs, target.name, body);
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

        if (isConnectionConfigUnchanged(update, stored) && !target.declared?.wantsRetry?.()) {
            return buildConnectionSettingsView(this.ctx, target);
        }

        await refuseWithoutKeyring(async () => {
            // a declared connection has no row until its first save; create leaves an existing one alone.
            // The checks above read `stored`: a save that landed since then refuses this one (409),
            // so a rebinding check never passes on a snapshot another save replaced
            if (stored) {
                await this.updateOrRepair(configs, target, stored, update, owner);
            } else if (!await configs.create(target.name, target.definition.type, update)) {
                // another save created the row meanwhile: these checks never saw its values
                throw new ConnectionChangedError(target.name);
            }
        });

        return buildConnectionSettingsView(this.ctx, target);
    }

    async reset(name: string, data: unknown, actor: ActorContext, owner: string): Promise<ConnectionSettingsView> {
        const { target, configs } = await this.requireEditable(name, actor);
        const body = await validateBody(this.resetValidator, data);
        const stored = await this.describeExpected(configs, target.name, body);

        if (!stored) {
            throw new ConflictError({ message: `The connection "${target.name}" has nothing stored to reset.` });
        }

        const hasSecretField = target.definition.fields.some((field) => field.kind === 'secret');

        // such a row holds a session's entries (WhatsApp), which only the session's own reset may drop: it also pairs again
        if (stored.secretsSet.length === 0 && !hasSecretField) {
            throw new ConflictError({ message: `The connection "${target.name}" has no secret in its configuration: there is nothing to reset here.` });
        }

        const revision = await refuseWithoutKeyring(() => refuseLostLease(target.name, () => configs.reset(target.name, owner, undefined, {
            revision: stored.revision,
            generation: stored.generation,
        })));

        if (revision === undefined) {
            throw new ConflictError({ message: `The stored secrets of the connection "${target.name}" can be read: there is nothing to reset.` });
        }

        return buildConnectionSettingsView(this.ctx, target);
    }

    async delete(name: string, actor: ActorContext, owner: string): Promise<{ restartRequired: boolean }> {
        const target = await requireConnectionTarget(this.ctx, actor, name, true);
        const configs = requireConnectionConfigs(this.ctx);

        if (!isConnectionDeletable(target, true)) {
            throw new ConflictError({ message: `The connection "${target.name}" is declared by a module or the environment and cannot be deleted.` });
        }

        await refuseLostLease(target.name, () => configs.delete(target.name, owner));

        // the state the delete left, as the view of a deleted row would ask: no row
        return { restartRequired: isConnectionLoaded(this.ctx, target.name) && !isConnectionReloadAwaited(this.ctx, target, undefined) };
    }

    async test(name: string, signal: AbortSignal, actor: ActorContext): Promise<ConnectionTestView> {
        const target = await requireConnectionTarget(this.ctx, actor, name, true);
        const { definition } = target;
        // a module's own test (its endpoint, its fetch) wins over the type's, which the first module built
        const test = target.declared?.test ?? definition.test;

        if (!test) {
            throw new NotFoundError({ message: `The connection type "${definition.type}" offers no test.` });
        }

        const editable = isConnectionEditable(target, this.ctx.configs !== undefined);
        // only what is saved, never a caller's unsaved input. A connection set in code never loads the store,
        // so a row an earlier deployment left says nothing about it and is not read
        const stored = editable ?
            await refuseWithoutKeyring(async () => this.ctx.configs?.read(target.name)) :
            undefined;
        const locked = lockedConnectionValues(target);
        const values: ConnectionValues = { ...stored?.values, ...locked };
        const context: ConnectionTestContext = { stored: Object.keys(stored?.values ?? {}).filter((key) => !Object.hasOwn(locked, key)) };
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
            await runConnectionTest(this.ctx.clock, test, values, signal, context);

            return { ok: true };
        } catch (error) {
            const secrets = definition.fields
                .filter((field) => field.kind === 'secret')
                .map((field) => values[field.key])
                .filter((value): value is string => typeof value === 'string');

            return { ok: false, message: connectionTestFailureMessage(error, secrets) };
        }
    }

    async describeStored(name: string): Promise<ConnectionConfigView | undefined> {
        return this.ctx.configs?.describe(name);
    }

    async readStored(name: string): Promise<ConnectionStoredValues | undefined> {
        return this.ctx.configs?.read(name);
    }

    /** The connection the actor may write and the store it is written to; a ConflictError for one set in code. */
    protected async requireEditable(name: string, actor: ActorContext): Promise<{ target: ConnectionTarget; configs: IConnectionConfigStore }> {
        const target = await requireConnectionTarget(this.ctx, actor, name, true);
        const configs = requireConnectionConfigs(this.ctx);

        if (!isConnectionEditable(target, true)) {
            throw new ConflictError({ message: `The connection "${target.name}" is set in code and cannot be edited here.` });
        }

        return { target, configs };
    }

    /** The stored configuration, when it is the one the form was made from; undefined without a row. */
    protected async describeExpected(
        configs: IConnectionConfigStore,
        name: string,
        body: ConnectionResetBody,
    ): Promise<ConnectionConfigView | undefined> {
        const stored = await configs.describe(name);

        // the form was made from another state: another save, a reset or a delete and create landed since
        if ((stored?.revision ?? 0) !== body.revision || stored?.generation !== body.generation) {
            throw new ConnectionChangedError(name);
        }

        return stored;
    }

    /**
     * Saves `update` over the row the checks read. One that sets a secret
     * must replace every stored secret that does not open, so no row is left
     * half readable. It goes through the fenced reset when the data key does
     * not open, or when an unreadable secret is left that no form can set
     * (env or code sets it, or the type no longer has the field).
     */
    protected async updateOrRepair(
        configs: IConnectionConfigStore,
        target: ConnectionTarget,
        stored: ConnectionConfigView,
        update: ConnectionConfigUpdate,
        owner: string,
    ): Promise<void> {
        const { name } = target;
        const { set = {}, clear = [] } = update.secrets ?? {};
        const expected = { revision: stored.revision, generation: stored.generation };
        const unreadable = Object.keys(set).length > 0 ? await configs.findUnreadableSecrets(name) : [];
        const missing = missingRepairFields(target, unreadable, update);

        if (missing.length > 0) {
            const labels = missing.map((field) => field.label).join(', ');

            throw new ConflictError({ message: `The stored secrets of the connection "${name}" cannot be read: set ${labels} too, or reset the connection.` });
        }

        const isReplaced = unreadable.every((key) => Object.hasOwn(set, key) || clear.includes(key));

        if (isReplaced) {
            try {
                await configs.update(name, update, expected);

                return;
            } catch (error) {
                if (!(error instanceof DecryptionFailedError)) {
                    throw error;
                }
            }
        }

        if (await refuseLostLease(name, () => configs.reset(name, owner, update, expected)) === undefined) {
            // the row opens by now, so nothing was written: this save never saw its values
            throw new ConnectionChangedError(name);
        }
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
