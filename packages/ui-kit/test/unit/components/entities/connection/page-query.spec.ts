/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

// @vitest-environment happy-dom

import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';
import {
    createApp,
    defineComponent,
    h,
    shallowRef,
} from 'vue';
import type { App } from 'vue';
import { Permission } from '@chamvi/access';
import type { 
    ConnectionTypeWire, 
    ConnectionWire, 
    IClient, 
    MeWire, 
} from '@chamvi/http-kit';
import ConnectionsPage from '../../../../../src/components/entities/connection/ConnectionsPage.vue';
import { install } from '../../../../../src/module.ts';
import { routedClient } from '../../../../utils/client.ts';
import { installFormKit } from '../../../../utils/forms.ts';
import { json } from '../../../../utils/fetch.ts';
import { ALL, verdicts } from '../../../../utils/permissions.ts';
import { flush } from '../../../../utils/timers.ts';

const MAIL: ConnectionTypeWire = {
    type: 'mail',
    label: 'Mail',
    multiple: true,
    creatable: true,
    testable: false,
    fields: [],
};

const CONNECTIONS: ConnectionWire[] = [
    {
        name: 'mail-work',
        type: 'mail',
        status: 'disconnected',
        account: 'work',
    },
    {
        name: 'whatsapp',
        type: 'whatsapp',
        status: 'connected',
    },
];

const SETTINGS = {
    type: 'mail',
    state: 'configured',
    settings: {},
    fields: [],
    restartRequired: false,
    editable: true,
    deletable: false,
};

let mounted: App | undefined;

afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    document.body.innerHTML = '';
    globalThis.history.replaceState(null, '', '/');
});

async function mountPage(search: string, options: {
    allowed?: readonly string[]; 
    type?: ConnectionTypeWire; 
    pages?: 'fail' | 'hang';
} = {}) {
    globalThis.history.replaceState(null, '', `/${search}`);

    const principal: MeWire = {
        id: 'peter',
        kind: 'token',
    };
    const opened: string[] = [];
    const client: IClient = routedClient(async (url: string) => {
        if (url === '/connections') {
            return json({ data: CONNECTIONS });
        }

        if (url === '/ui-pages') {
            if (options.pages === 'fail') {
                // the API client throws on a non-2xx answer
                throw new Error('ui-pages down');
            }

            if (options.pages === 'hang') {
                // a request that never answers: the client has no timeout of its own
                return new Promise<never>(() => {});
            }

            return json({ data: [] });
        }

        if (url === '/connection-types') {
            return json({ data: [options.type ?? MAIL] });
        }

        // the sidebar asks whether to show Models
        if (url === '/models') {
            return json({
                providers: [], 
                default: {}, 
                agents: [], 
            });
        }

        opened.push(url);

        return json(SETTINGS);
    });
    const app = createApp(defineComponent(() => () => h(ConnectionsPage, { slug: 'tool-mail', type: 'mail' })));

    installFormKit(app);
    install(app, {
        context: {
            config: {
                apiBase: '',
                uiBase: '/ui',
                auth: { tokens: true },
            },
            client,
            session: { principal: shallowRef(principal), ...verdicts(options.allowed ?? ALL) } as never,
            storage: window.sessionStorage,
        },
    });
    document.body.innerHTML = '<div id="app"></div>';
    app.mount('#app');
    mounted = app;
    await flush();
    await flush();
    await flush();

    return { opened, adding: () => document.body.querySelector('[data-field="account"]') !== null };
}

describe('ConnectionsPage query', () => {
    it('opens the connection the query names', async () => {
        const page = await mountPage('?connection=mail-work');

        expect(page.opened).toEqual(['/connections/mail-work/config']);
    });

    it('ignores a connection of another type', async () => {
        const page = await mountPage('?connection=whatsapp');

        expect(page.opened).toEqual(['/connections/mail-work/config']);
    });

    it('honours ?add for a creator of a multi-instance type', async () => {
        const page = await mountPage('?add=1');

        expect(page.adding()).toBe(true);
        expect(page.opened).toEqual([]);
    });

    it('honours ?add while the page list keeps failing: the types alone decide', async () => {
        const page = await mountPage('?add=1', { pages: 'fail' });

        expect(page.adding()).toBe(true);
    });

    it('honours ?add while the page list never answers', async () => {
        const page = await mountPage('?add=1', { pages: 'hang' });

        expect(page.adding()).toBe(true);
    });

    it('settles ?add once the types answered without its type', async () => {
        const page = await mountPage('?add=1', { type: { ...MAIL, type: 'other' } });

        expect(page.adding()).toBe(false);
        expect(document.body.textContent).toContain('is not available in this app');
    });

    it('ignores ?add without chamvi_connection_create', async () => {
        const page = await mountPage('?add=1', { allowed: [Permission.CONNECTION_READ] });

        expect(page.adding()).toBe(false);
        expect(page.opened).toEqual(['/connections/mail-work/config']);
    });

    it('ignores ?add for a single-instance type', async () => {
        const page = await mountPage('?add=1', { type: { ...MAIL, multiple: false } });

        expect(page.adding()).toBe(false);
    });
});
