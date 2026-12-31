/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    computed,
    inject,
    onScopeDispose,
    provide,
    shallowRef,
} from 'vue';
import { asApiError, retryDelayOf } from '@chamvi/http-kit';
import type { ConnectionTypeWire, UiPageWire } from '@chamvi/http-kit';
import { useConnections } from '../components/entities/connection/composables.ts';
import { CONNECTIONS_POLL_MS } from '../components/entities/connection/constants.ts';
import { useAppContext } from '../core/context/module.ts';
import { createPoller } from '../core/polling/module.ts';
import { visibleUiPages } from '../utils/index.ts';
import { UI_PAGES } from './constants.ts';
import type { UiPages } from './types.ts';

/**
 * The registered `*-ui` pages this principal gets a sidebar item for, with
 * the connection types and the readable connections behind them. Pages and
 * types do not change while the app runs: read once, retried until it worked;
 * the connections poll. The outermost component that calls it reads and
 * polls; those inside it (the `AppShell` of a page) share its lists.
 */
export function useUiPages(): UiPages {
    const shared = inject(UI_PAGES, undefined);

    if (shared) {
        return shared;
    }

    const { client, session } = useAppContext();
    const {
        connections,
        error: connectionsError,
        loaded,
        refresh,
    } = useConnections(client.connection);
    const registered = shallowRef<UiPageWire[]>([]);
    const types = shallowRef<ConnectionTypeWire[]>([]);
    const typesLoaded = shallowRef(false);

    // one poller per list: a failing or stalled page list never holds back the types an add form waits for
    const readOnce = <T>(read: () => Promise<T[]>, apply: (items: T[]) => void) => {
        const poller = createPoller(async () => {
            try {
                apply(await read());
                poller.stop();

                return undefined;
            } catch (error) {
                return retryDelayOf(asApiError(error));
            }
        }, CONNECTIONS_POLL_MS);

        poller.start();
        onScopeDispose(() => poller.stop());
    };

    readOnce<UiPageWire>(() => client.uiPage.getMany(), (items) => {
        registered.value = items;
    });
    readOnce<ConnectionTypeWire>(() => client.connectionType.getMany(), (items) => {
        types.value = items;
        typesLoaded.value = true;
    });

    const lists: UiPages = {
        pages: computed(() => visibleUiPages(registered.value, connections.value, (name) => session.allowed(name))),
        types,
        typesLoaded,
        connections,
        connectionsError,
        loaded,
        refresh,
    };

    provide(UI_PAGES, lists);

    return lists;
}
