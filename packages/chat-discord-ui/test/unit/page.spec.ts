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
import { createApp, shallowRef } from 'vue';
import type { App } from 'vue';
import { install, installVuecs } from '@chamvi/ui-kit';
import type { AppContext } from '@chamvi/ui-kit';
import type { ConnectionSettingsWire, ConnectionTypeWire } from '@chamvi/http-kit';
import Page from '../../app/App.vue';
import { Client } from '@chamvi/http-kit';

const POLICY = ['guilds', 'channels', 'users', 'roles', 'dmUsers'];

const TYPE: ConnectionTypeWire = {
    type: 'discord',
    label: 'Discord',
    multiple: false,
    creatable: false,
    testable: true,
    fields: POLICY.map((key) => ({
        key,
        label: key,
        kind: 'list',
    })),
};

const SETTINGS: ConnectionSettingsWire = {
    type: 'discord',
    state: 'configured',
    settings: { guilds: ['1', '2'] },
    fields: POLICY.map((key) => ({ key, source: key === 'guilds' ? { kind: 'store' } : { kind: 'unset' } })),
    revision: 1,
    generation: 'gen-1',
    restartRequired: false,
    editable: true,
    deletable: false,
};

let mounted: App | undefined;

afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    document.body.innerHTML = '';
});

async function mount(status = 'disconnected', onRequest: (url: string) => void = () => undefined): Promise<HTMLElement> {
    const send = async (url: string) => {
        onRequest(url);

        const body: Record<string, unknown> = {
            '/ui-pages': { data: [] },
            '/connection-types': { data: [TYPE] },
            '/connections': {
                data: [{
                    name: 'discord', 
                    type: 'discord', 
                    status, 
                }], 
            },
            '/connections/discord': {
                name: 'discord',
                type: 'discord',
                status,
            },
        };

        return new Response(JSON.stringify(body[url] ?? SETTINGS));
    };
    const root = document.createElement('div');

    document.body.append(root);

    const app = createApp(Page);

    installVuecs(app);

    install(app, {
        context: {
            config: {
                apiBase: '', 
                uiBase: '/ui', 
                auth: { tokens: true }, 
            },
            // a custom transport hands every request to the spec's router
            client: new Client({ baseURL: '', transport: { dispatch: (request) => send(request.url) } }),
            session: {
                principal: shallowRef({ id: 'a', kind: 'token' }),
                // POST /authorization/check answered no names
                permissions: shallowRef(new Set<string>()),
                allowed: () => false,
            },
        } as unknown as AppContext,
    });
    app.mount(root);
    mounted = app;

    await new Promise((resolve) => {
        setTimeout(resolve, 10);
    });

    return root;
}

describe('the Discord page', () => {
    it('renders list fields for the policy', async () => {
        const root = await mount();

        for (const key of POLICY) {
            const field = root.querySelector(`[data-field="${CSS.escape(key)}"]`);

            expect(field?.querySelector('input')).not.toBeNull();
            expect(field?.textContent).toContain('Comma separated.');
        }

        expect(root.querySelector<HTMLInputElement>('[data-field="guilds"] input')?.value).toMatch(/^1,\s*2$/);
    });

    it('says that a failed bot has failed, a healthy one nothing', async () => {
        const failed = await mount('failed');

        expect(failed.querySelector('[data-testid="connection-bot-failed"]')?.textContent).toContain('The bot has failed');
        mounted?.unmount();

        const healthy = await mount('connected');

        expect(healthy.querySelector('[data-testid="connection-bot-failed"]')).toBeNull();
    });

    it('lists the connections again once a save replaced the shown configuration', async () => {
        const listed = Promise.withResolvers<void>();
        let saved = false;
        const root = await mount('connected', (url) => {
            if (saved && url === '/connections') {
                listed.resolve();
            }
        });

        saved = true;
        root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));

        // the next poll is 15 s away: only the save asks for the list now
        await listed.promise;
    });
});
