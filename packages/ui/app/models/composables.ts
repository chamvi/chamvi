/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { onScopeDispose, shallowRef } from 'vue';
import { createPoller } from '@chamvi/ui-kit';
import { asApiError, retryDelayOf } from '@chamvi/http-kit';
import type {
    AgentWire,
    ApiError,
    IClient,
    ModelsWire,
} from '@chamvi/http-kit';
import { MODELS_POLL_MS } from './constants.ts';

/** `GET /models` and the agents with the model their new runs get, refreshed every `MODELS_POLL_MS`. */
export function useModels(client: IClient) {
    const models = shallowRef<ModelsWire>();
    const agents = shallowRef<AgentWire[]>([]);
    const error = shallowRef<ApiError>();
    const poller = createPoller(async () => {
        try {
            const [view, list] = await Promise.all([client.model.getMany(), client.agent.getMany()]);

            models.value = view;
            agents.value = list.data.filter((agent) => agent.kind === 'model');
            error.value = undefined;

            return undefined;
        } catch (e) {
            error.value = asApiError(e);

            return retryDelayOf(error.value);
        }
    }, MODELS_POLL_MS);

    poller.start();
    onScopeDispose(() => poller.stop());

    return {
        models,
        agents,
        error,
        refresh: () => poller.refresh(),
    };
}
