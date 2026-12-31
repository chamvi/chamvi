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
    vi,
} from 'vitest';
import {
    createApp,
    defineComponent,
    h,
    nextTick,
    shallowRef,
} from 'vue';
import type { App } from 'vue';
import { Permission } from '@chamvi/access';
import type { ConnectionTypeWire, MeWire } from '@chamvi/http-kit';
import type { UiConfig } from '../../../../../src/core/config/types.ts';
import { CONNECTIONS_POLL_MS } from '../../../../../src/components/entities/connection/constants.ts';
import ConnectionsPage from '../../../../../src/components/entities/connection/ConnectionsPage.vue';
import { install } from '../../../../../src/module.ts';
import { routedClient } from '../../../../utils/client.ts';
import { installFormKit } from '../../../../utils/forms.ts';
import { json } from '../../../../utils/fetch.ts';
import { ALL, verdicts } from '../../../../utils/permissions.ts';
import { flush } from '../../../../utils/timers.ts';

const CONFIG: UiConfig = {
    apiBase: '',
    uiBase: '/ui',
    auth: { tokens: true },
};

const TYPE: ConnectionTypeWire = {
    type: 'mail',
    label: 'Mail',
    multiple: true,
    creatable: true,
    testable: false,
    fields: [{
        key: 'host',
        label: 'IMAP host',
        kind: 'string',
    }],
};

const CREATED = {
    name: 'mail-work',
    type: 'mail',
    state: 'configured',
    settings: { host: 'imap.example.com' },
    fields: [{ key: 'host', source: { kind: 'store' } }],
    restartRequired: true,
    editable: true,
    deletable: true,
};

let mounted: App | undefined;

afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    vi.useRealTimers();
    document.body.innerHTML = '';
    globalThis.history.replaceState({}, '', '/');
});

async function mountPage(allowed: readonly string[], world: {
    list?: unknown[]; 
    search?: string; 
    restartRequired?: boolean;
    /** While it answers true, `GET /connections` fails. */
    listDown?: () => boolean;
} = {}) {
    const requests: string[] = [];
    const { restartRequired = true } = world;
    const created = {
        ...CREATED, 
        restartRequired, 
        ...(!restartRequired && { applying: true }), 
    };
    const principal: MeWire = {
        id: 'peter',
        kind: 'token',
    };
    const client = routedClient(async (url: string, init: { method?: string } = {}) => {
        const method = init.method ?? 'GET';

        requests.push(`${method} ${url}`);

        if (method === 'POST' && url === '/connection-types/mail/connections') {
            return json(created);
        }

        if (url === '/connections') {
            if (world.listDown?.()) {
                return json({ code: 'database_unavailable', message: 'The database is away.' }, 503);
            }

            return json({ data: world.list ?? [] });
        }

        if (method === 'DELETE' && url.startsWith('/connections/')) {
            return json({ restartRequired });
        }

        if (url === '/ui-pages') {
            return json({ data: [] });
        }

        if (url === '/connection-types') {
            return json({ data: [TYPE] });
        }

        const config = /^\/connections\/([a-z-]+)\/config$/.exec(url);

        if (config) {
            return json({ ...created, name: config[1] });
        }

        throw new Error(`unexpected ${method} ${url}`);
    });
    const app = createApp(defineComponent(() => () => h(ConnectionsPage, { slug: 'tool-mail', type: 'mail' })));

    installFormKit(app);
    install(app, {
        context: {
            config: CONFIG,
            client,
            session: {
                principal: shallowRef(principal),
                ...verdicts(allowed),
                signOut: async () => undefined,
            } as never,
            storage: window.sessionStorage,
        },
    });
    globalThis.history.replaceState({}, '', `/ui/ext/tool-mail/${world.search ?? '?add=1'}`);
    document.body.innerHTML = '<div id="app"></div>';
    app.mount('#app');
    mounted = app;
    await flush();
    await flush();
    await nextTick();

    return {
        requests,
        root: document.body,
        add: async () => {
            for (const [key, value] of [['account', 'work'], ['host', 'imap.example.com']] as const) {
                const input = document.querySelector<HTMLInputElement>(`[data-field="${CSS.escape(key)}"] input`)!;

                input.value = value;
                input.dispatchEvent(new Event('input'));
            }

            document.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
            await flush();
            await flush();
            await nextTick();
        },
    };
}

describe('ConnectionsPage', () => {
    it('reads the lists once for the page and its shell, and polls the connections once', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });

        const { requests } = await mountPage(ALL, { search: '' });
        const lists = ['GET /connection-types', 'GET /connections', 'GET /ui-pages'];

        expect(requests.filter((request) => lists.includes(request)).toSorted()).toEqual(lists);

        await vi.advanceTimersByTimeAsync(CONNECTIONS_POLL_MS);

        expect(requests.filter((request) => request === 'GET /connections')).toHaveLength(2);
    });

    it('offers to add an account only to a session that may create connections', async () => {
        const reader = await mountPage([Permission.CONNECTION_READ], { search: '' });

        expect(reader.root.textContent).not.toContain('+ Add account');
        mounted?.unmount();

        const creator = await mountPage([Permission.CONNECTION_CREATE], { search: '' });

        expect(creator.root.textContent).toContain('+ Add account');
    });

    it('shows a failed list as an error, never as an app without accounts, until a later poll answers', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });

        const list = [{
            name: 'mail-work',
            type: 'mail',
            status: 'disconnected',
        }];
        let down = true;
        const page = await mountPage(ALL, {
            list,
            search: '',
            listDown: () => down,
        });

        expect(page.root.querySelector('[data-testid="connections-error"]')?.textContent?.trim()).toBe('database_unavailable · The database is away.');
        expect(page.root.querySelector('[data-testid="connections-empty"]')).toBeNull();
        expect(page.root.textContent).not.toContain('No accounts yet.');
        // the types were answered: an account can still be added
        expect(page.root.textContent).toContain('+ Add account');

        down = false;
        await vi.advanceTimersByTimeAsync(CONNECTIONS_POLL_MS);
        await flush();
        expect(page.root.querySelector('[data-testid="connections-error"]')).toBeNull();
        expect(page.root.querySelector('[data-account="mail-work"]')).not.toBeNull();
        expect(page.root.querySelector('form')).not.toBeNull();

        down = true;

        const { length } = page.requests;

        await vi.advanceTimersByTimeAsync(CONNECTIONS_POLL_MS);
        await flush();
        expect(page.requests.slice(length)).toContain('GET /connections');
        expect(page.root.querySelector('[data-testid="connections-error"]')).toBeNull();
        expect(page.root.querySelector('[data-account="mail-work"]')).not.toBeNull();
        expect(page.root.querySelector('form')).not.toBeNull();
    });

    it('says an answered list without an account is empty', async () => {
        const page = await mountPage(ALL, { search: '' });

        expect(page.root.querySelector('[data-testid="connections-empty"]')?.textContent?.trim()).toBe('No accounts yet.');
        expect(page.root.querySelector('.ch-accounts-empty')).not.toBeNull();
    });

    it('confirms an account a creator cannot read instead of opening its form', async () => {
        const page = await mountPage([Permission.CONNECTION_CREATE]);

        await page.add();

        expect(page.requests).toContain('POST /connection-types/mail/connections');
        expect(page.requests).not.toContain('GET /connections/mail-work/config');
        expect(page.root.querySelector('[data-testid="connection-created"]')?.textContent).toContain('Added mail-work.');
        expect(page.root.querySelector('[data-testid="connection-created"]')?.textContent).toContain('Restart the app to apply.');
        expect(page.root.querySelector('[data-testid="connections-empty"]')).toBeNull();
    });

    it('asks for no restart when the app applies the created account by itself', async () => {
        const page = await mountPage([Permission.CONNECTION_CREATE], { restartRequired: false });

        await page.add();

        const notice = page.root.querySelector('[data-testid="connection-created"]')?.textContent;

        expect(notice).toContain('Added mail-work.');
        expect(notice).toContain('The change is being applied.');
        expect(notice).not.toContain('Restart the app');
    });

    it('confirms a deleted account without asking for a restart it does not need', async () => {
        const list = [{
            name: 'mail-work', 
            type: 'mail', 
            status: 'disconnected', 
        }];
        const page = await mountPage(ALL, {
            list, 
            search: '', 
            restartRequired: false, 
        });
        const button = (text: string) => Array.from(page.root.querySelectorAll('button')).find((entry) => entry.textContent?.trim() === text)!;

        button('Delete').click();
        await flush();
        button('Delete account').click();
        await flush();
        await flush();
        await nextTick();

        expect(page.root.querySelector('[data-testid="connection-deleted"]')?.textContent?.trim()).toBe('Deleted.');
    });

    it('opens the form of an account its creator may read', async () => {
        const page = await mountPage([Permission.CONNECTION_CREATE, Permission.CONNECTION_WRITE]);

        await page.add();

        expect(page.requests).toContain('GET /connections/mail-work/config');
        expect(page.root.querySelector('[data-testid="connection-created"]')).toBeNull();
        expect(globalThis.location.search).toBe('?connection=mail-work');
    });

    it('drops a deleted account at once, though the refreshed list still holds it', async () => {
        const list = ['mail-work', 'mail-home'].map((name) => ({
            name,
            type: 'mail',
            status: 'disconnected',
        }));
        const page = await mountPage(ALL, { list, search: '' });
        const button = (text: string) => Array.from(page.root.querySelectorAll('button')).find((entry) => entry.textContent?.trim() === text)!;

        expect(page.requests).toContain('GET /connections/mail-work/config');

        button('Delete').click();
        await flush();
        button('Delete account').click();
        await flush();
        await flush();
        await nextTick();

        expect(page.requests).toContain('DELETE /connections/mail-work');
        // the list answered after the delete is stale: it still names mail-work
        expect(page.requests.filter((request) => request === 'GET /connections').length).toBeGreaterThan(1);
        expect(page.root.querySelector('[data-account="mail-work"]')).toBeNull();
        expect(page.root.querySelector('[data-account="mail-home"]')).not.toBeNull();
        expect(page.requests).toContain('GET /connections/mail-home/config');
        expect(page.root.querySelector('[data-testid="connection-deleted"]')?.textContent?.trim()).toBe('Deleted. Restart the app to apply.');
    });
});
