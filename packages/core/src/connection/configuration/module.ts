/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ConnectionValidator, ValidatorGroup } from '@chamvi/core-kit';
import type { ConnectionSaveBody, ConnectionSettingsView } from '@chamvi/core-kit';
import { ConflictError } from '@chamvi/errors';
import type { ActorContext } from '../../actor/types.ts';
import { ConnectionChangedError } from '../../errors/index.ts';
import { validateBody } from '../../service/helpers.ts';
import { isConnectionEditable } from '../declared.ts';
import {
    assertConnectionSecretsRebound,
    assertConnectionUnique,
    buildConnectionSettingsView,
    connectionIdentityValues,
    isConnectionConfigUnchanged,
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
}
