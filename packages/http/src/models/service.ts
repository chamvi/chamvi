/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { Permission } from '@chamvi/access';
import { forbidden, validateBody } from '@chamvi/core';
import { AGENT_SETTING_DEFAULT, AgentSettingName, ModelDefaultValidator } from '@chamvi/core-kit';
import type {
    AgentSetting,
    ModelAgentView,
    ModelDefaultBody,
    ModelDefaultView,
    ModelsView,
} from '@chamvi/core-kit';
import { isGranted, principalKeyOf } from '../auth/helpers/index.ts';
import type { Principal } from '../auth/types.ts';
import {
    assertModelResolves,
    describeModel,
    requireAgentSettings,
    settingRevisionOf,
} from './helpers.ts';
import type { IModelService, ModelServiceContext } from './types.ts';

/** The providers, the default model and the agents with a stored one. */
export class ModelService implements IModelService {
    protected ctx: ModelServiceContext;

    protected validator: ModelDefaultValidator;

    constructor(ctx: ModelServiceContext) {
        this.ctx = ctx;
        this.validator = new ModelDefaultValidator();
    }

    async list(principal: Principal): Promise<ModelsView> {
        await this.assertUnrestricted(principal);

        const settings = await this.ctx.engine.agentSettingService?.find() ?? [];

        return {
            providers: [...this.ctx.models.providers()],
            default: this.defaultView(settings),
            agents: this.agentViews(settings),
        };
    }

    async saveDefault(data: ModelDefaultBody, principal: Principal): Promise<ModelDefaultView> {
        await this.assertUnrestricted(principal);

        const { model, revision } = await validateBody(this.validator, data);

        requireAgentSettings(this.ctx);
        await assertModelResolves(this.ctx, model);

        return this.change(model, revision, principal);
    }

    async deleteDefault(revision: string | undefined, principal: Principal): Promise<ModelDefaultView> {
        await this.assertUnrestricted(principal);

        return this.change(null, revision, principal);
    }

    protected async change(value: string | null, revision: string | undefined, principal: Principal): Promise<ModelDefaultView> {
        return this.defaultView(await requireAgentSettings(this.ctx).save(AGENT_SETTING_DEFAULT, [{
            name: AgentSettingName.MODEL,
            value,
            ...(revision !== undefined && { revision }),
        }], principalKeyOf(principal)));
    }

    /** The default reaches every agent, private ones too: a grant for some of them is not enough. */
    protected async assertUnrestricted(principal: Principal): Promise<void> {
        if (!await isGranted(principal, Permission.AGENT_WRITE, this.ctx.clock)) {
            throw forbidden(Permission.AGENT_WRITE);
        }
    }

    protected defaultView(settings: readonly AgentSetting[]): ModelDefaultView {
        const stored = settings.find(({ agent, name }) => agent === AGENT_SETTING_DEFAULT && name === AgentSettingName.MODEL);
        const configured = this.ctx.models.default;
        const model = configured && describeModel(configured.ref);

        if (stored) {
            return {
                model: String(stored.value),
                source: 'store',
                ...(model && { overridden: model.label }),
                ...settingRevisionOf(stored),
            };
        }

        return configured && model ?
            {
                model: model.label,
                ...(model.object && { object: true }),
                source: configured.source,
            } :
            {};
    }

    protected agentViews(settings: readonly AgentSetting[]): ModelAgentView[] {
        const { agents, engine } = this.ctx;
        const views = new Map<string, ModelAgentView>();

        for (const setting of settings) {
            const {
                agent, 
                name, 
                value, 
            } = setting;
            const registered = agents.get(agent) !== undefined;
            const isModel = name === AgentSettingName.MODEL;

            // an agent this app does not serve is not shown; one that is gone is, whatever is left of it
            if (agent === AGENT_SETTING_DEFAULT || (registered ? !isModel : engine.getAgent(agent) !== undefined)) {
                continue;
            }

            views.set(agent, {
                ...views.get(agent) ?? { agent, registered },
                ...(isModel && { model: String(value), ...settingRevisionOf(setting) }),
            });
        }

        return views.values().toArray();
    }
}
