/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { computed, onScopeDispose, shallowRef } from 'vue';
import { createPoller } from '@chamvi/ui-kit';
import type { AppContext } from '@chamvi/ui-kit';
import { asApiError, retryDelayOf } from '@chamvi/http-kit';
import type { AgentWire, ApiError } from '@chamvi/http-kit';
import { MODELS_POLL_MS } from './constants.ts';

/** The app's models and the agents with the model their new runs get, refreshed every `MODELS_POLL_MS`. */
export function useModels({ client, models }: Pick<AppContext, 'client' | 'models'>) {
    /** Undefined until they were read. */
    const agents = shallowRef<AgentWire[]>();
    const agentsError = shallowRef<ApiError>();
    const error = computed(() => models.error.value ?? agentsError.value);
    const poller = createPoller(async () => {
        const listed = client.agent.getMany().then((list) => {
            agents.value = list.data.filter((agent) => agent.kind === 'model');
            agentsError.value = undefined;
        }, (e: unknown) => {
            agentsError.value = asApiError(e);
        });

        await Promise.all([models.refresh(), listed]);

        return error.value && retryDelayOf(error.value);
    }, MODELS_POLL_MS);

    poller.start();
    onScopeDispose(() => poller.stop());

    return {
        models: models.view,
        agents,
        error,
        refresh: () => poller.refresh(),
    };
}
