/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { AgentWire, ModelsWire } from '@chamvi/http-kit';
import type { ProviderIssue, ProviderUsers } from './types.ts';

/** The provider and the model id of a (possibly unfinished) model string; the id may hold further slashes. */
export function splitModel(model: string): { provider: string; id: string } {
    const index = model.indexOf('/');

    return index === -1 ? { provider: '', id: model } : { provider: model.slice(0, index), id: model.slice(index + 1) };
}

/** Without the blanks around the model, its provider and its id; the rest is not checked. */
export function trimModel(model: string): string {
    const { provider, id } = splitModel(model);

    return joinModel(provider.trim(), id.trim());
}

export function joinModel(provider: string, id: string): string {
    return provider === '' && id === '' ? '' : `${provider}/${id}`;
}

/** The entry of a provider that runs use: a stored one next to a declared one of its name is listed, but not used. */
function usedProvider(name: string, providers: ModelsWire['providers']): ModelsWire['providers'][number] | undefined {
    const entries = providers.filter((provider) => provider.name === name);

    return entries.find((provider) => provider.problem === undefined) ?? entries[0];
}

/** Why new runs with `model` cannot reach their provider; an `object` of the code brings its own. */
export function providerIssue(
    model: string | undefined,
    providers: ModelsWire['providers'],
    object = false,
): ProviderIssue | undefined {
    if (model === undefined || object) {
        return undefined;
    }

    const name = splitModel(model).provider;
    const used = usedProvider(name, providers);

    if (used) {
        return used.problem === undefined ? undefined : { name, problem: used.problem };
    }

    return { name };
}

/**
 * Who loses its model with the stored provider `name`. `agents` may leave out
 * some this principal may not read: of those only a stored model is known.
 */
export function providerUsers(name: string, agents: readonly AgentWire[], models: ModelsWire): ProviderUsers {
    const uses = (model: string | undefined) => usedProvider(name, models.providers)?.source === 'store' &&
        model !== undefined &&
        splitModel(model).provider === name;

    const listed = agents.filter(({ model }) => !model?.object && uses(model?.ref)).map((agent) => agent.name);
    const known = new Set(agents.map((agent) => agent.name));
    const unlisted = models.agents
        .filter(({
            agent,
            registered,
            model,
        }) => registered && !known.has(agent) && uses(model))
        .map(({ agent }) => agent);

    return {
        agents: [...listed, ...unlisted],
        isDefault: !models.default.object && uses(models.default.model),
    };
}
