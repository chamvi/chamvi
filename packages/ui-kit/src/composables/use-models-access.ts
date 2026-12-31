/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { Permission } from '@chamvi/access';
import { asApiError, retryDelayOf } from '@chamvi/http-kit';
import { onScopeDispose, shallowRef, watch } from 'vue';
import { CONNECTIONS_POLL_MS } from '../components/entities/connection/constants.ts';
import { useAppContext } from '../core/context/module.ts';
import { createPoller } from '../core/polling/module.ts';

/**
 * Whether this principal may open the models page. It concerns every agent,
 * and the permission check only says that a grant exists, also one for a
 * single agent: so `GET /models` is asked, once it answered.
 */
export function useModelsAccess() {
    const { client, session } = useAppContext();
    const readable = shallowRef(false);
    const poller = createPoller(async () => {
        try {
            await client.model.getMany();
            readable.value = true;
        } catch (e) {
            const error = asApiError(e);

            // 404: the app is older than the route
            if (error.status !== 403 && error.status !== 404) {
                return retryDelayOf(error);
            }

            readable.value = false;
        }

        poller.stop();

        return undefined;
    }, CONNECTIONS_POLL_MS);

    watch(() => session.allowed(Permission.AGENT_WRITE), (allowed) => {
        if (allowed) {
            poller.start();
        } else {
            poller.stop();
            readable.value = false;
        }
    }, { immediate: true });
    onScopeDispose(() => poller.stop());

    return readable;
}
