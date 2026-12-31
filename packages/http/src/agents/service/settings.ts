/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { Permission } from '@chamvi/access';
import { AgentNotFoundError, agentResource, validateBody } from '@chamvi/core';
import type { Agent, EffectiveAgentSettings } from '@chamvi/core';
import {
    AGENT_SETTING_NAMES,
    AgentSettingName,
    AgentSettingsValidator,
    isAgentName,
} from '@chamvi/core-kit';
import type {
    AgentSetting,
    AgentSettingChangeBody,
    AgentSettingView,
    AgentSettingsBody,
    AgentSettingsView,
} from '@chamvi/core-kit';
import { ConflictError } from '@chamvi/errors';
import { assertGranted, principalKeyOf } from '../../auth/helpers/index.ts';
import type { Principal } from '../../auth/types.ts';
import {
    assertModelResolves,
    describeModel,
    requireAgentSettings,
    settingRevisionOf,
} from '../../models/helpers.ts';
import type { AgentSettingsServiceContext, IAgentSettingsService } from '../types.ts';

type SettingValue = NonNullable<EffectiveAgentSettings[keyof EffectiveAgentSettings]>['value'];

/** A value as the wire carries it: a model object as its label. */
function describeValue(value: NonNullable<SettingValue>): { label: AgentSetting['value']; object?: true } {
    return typeof value === 'number' || value === false ? { label: value } : describeModel(value);
}

/** The settings operators store of an agent over its code. */
export class AgentSettingsService implements IAgentSettingsService {
    protected ctx: AgentSettingsServiceContext;

    protected validator: AgentSettingsValidator;

    constructor(ctx: AgentSettingsServiceContext) {
        this.ctx = ctx;
        this.validator = new AgentSettingsValidator();
    }

    async get(name: string, principal: Principal): Promise<AgentSettingsView> {
        const { agent, stored } = await this.require(name, principal);

        return this.view(name, agent, stored);
    }

    async save(name: string, data: AgentSettingsBody, principal: Principal): Promise<AgentSettingsView> {
        const { agent } = await this.require(name, principal);
        const { changes } = await validateBody(this.validator, data);
        const service = requireAgentSettings(this.ctx);

        for (const change of changes) {
            await this.assertSettable(name, agent, change);
        }

        return this.view(name, agent, await service.save(name, changes, principalKeyOf(principal)));
    }

    /** 403 without the permission (an unknown agent counts as private), then 404 for a name without an agent and stored settings. */
    protected async require(name: string, principal: Principal): Promise<{ agent: Agent | undefined; stored: AgentSetting[] }> {
        const agent = this.ctx.agents.get(name);

        await assertGranted(principal, this.ctx.clock, Permission.AGENT_WRITE, agentResource(name, agent));

        // the store's name of the default is no agent, and one this app does not serve is unknown
        const isHidden = !isAgentName(name) || (!agent && this.ctx.engine.getAgent(name) !== undefined);
        const stored = isHidden ? [] : await this.ctx.engine.agentSettingService?.find(name) ?? [];

        if (!agent && stored.length === 0) {
            throw new AgentNotFoundError(name);
        }

        return { agent, stored };
    }

    /** A reset is always possible, else a setting left by an earlier version could not be removed. */
    protected async assertSettable(name: string, agent: Agent | undefined, change: AgentSettingChangeBody): Promise<void> {
        if (change.value === null) {
            return;
        }

        if (!agent) {
            throw new ConflictError({ message: `The agent "${name}" is not registered: its settings can only be reset.` });
        }

        const names: readonly string[] = AGENT_SETTING_NAMES[agent.kind];

        if (!names.includes(change.name)) {
            throw new ConflictError({ message: `The agent "${name}" is a ${agent.kind} agent, which has no setting "${change.name}".` });
        }

        if (change.name === AgentSettingName.MODEL) {
            await assertModelResolves(this.ctx, String(change.value));
        }
    }

    /**
     * `stored` was read before the effective values: a change in between shows
     * its value with the older revision, so saving over it is refused.
     */
    protected async view(name: string, agent: Agent | undefined, stored: readonly AgentSetting[]): Promise<AgentSettingsView> {
        const effective = agent && (await this.ctx.engine.effectiveSettings([agent])).get(name);
        const data = Object.entries(effective ?? {}).map(([key, setting]): AgentSettingView => {
            const value = setting.value === undefined ? undefined : describeValue(setting.value);
            const row = stored.find((entry) => entry.name === key);

            return {
                name: key,
                ...(value && { value: value.label }),
                ...(value?.object && { object: true }),
                source: setting.source,
                ...(setting.overridden !== undefined && { overridden: describeValue(setting.overridden).label }),
                ...(row && settingRevisionOf(row)),
            };
        });
        const ignored = stored
            .filter((row) => data.every((entry) => !(entry.name === row.name)))
            .map((row): AgentSettingView => ({
                name: row.name,
                value: row.value,
                source: 'setting',
                ignored: true,
                ...settingRevisionOf(row),
            }));

        return {
            agent: name,
            registered: agent !== undefined,
            data: [...data, ...ignored],
        };
    }
}
