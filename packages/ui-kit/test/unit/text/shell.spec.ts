/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

// @vitest-environment happy-dom

import { DEFAULT_LOCALE } from '@chamvi/i18n';
import { Permission } from '@chamvi/access';
import type { ConnectionTypeWire, ConnectionWire, MeWire } from '@chamvi/http-kit';
import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';
import {
    createApp,
    h,
    nextTick,
    shallowRef,
} from 'vue';
import type { App, VNode } from 'vue';
import AccountsColumn from '../../../src/components/utility/AccountsColumn.vue';
import AppShell from '../../../src/components/utility/AppShell.vue';
import type { UiConfig } from '../../../src/core/config/types.ts';
import { installTranslator } from '../../../src/core/translator/install.ts';
import { install } from '../../../src/module.ts';
import { routedClient } from '../../utils/client.ts';
import { json } from '../../utils/fetch.ts';
import { verdicts } from '../../utils/permissions.ts';
import { renderedText } from '../../utils/text.ts';
import { flush } from '../../utils/timers.ts';

/*
 * The rendered text of the shell pieces, pinned before their strings move
 * into the catalogs: the conversion must leave every line as it is.
 */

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
    fields: [],
};

const CONNECTIONS: ConnectionWire[] = [
    {
        name: 'mail-work',
        type: 'mail',
        status: 'connected',
        account: 'work',
    },
    {
        name: 'mail-support',
        type: 'mail',
        status: 'failed',
        account: 'support',
    },
    {
        name: 'mail-new',
        type: 'mail',
        status: 'disconnected',
        live: false,
        account: 'new',
        state: 'not_configured',
    },
    {
        name: 'mail-half',
        type: 'mail',
        status: 'disconnected',
        live: false,
        account: 'half',
        state: 'incomplete',
        missing: ['Password'],
    },
    {
        name: 'mail-broken',
        type: 'mail',
        status: 'disconnected',
        live: false,
        account: 'broken',
        state: 'failed',
        reason: 'The stored secrets cannot be read.',
    },
];

let mounted: App | undefined;

afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    document.body.innerHTML = '';
});

async function render(node: () => VNode, allowed: readonly string[] = [], connections: ConnectionWire[] = []): Promise<string> {
    const app = createApp({ render: node });
    const principal: MeWire = {
        id: 'peter',
        kind: 'token',
    };

    installTranslator(app, { locale: DEFAULT_LOCALE });
    install(app, {
        context: {
            config: CONFIG,
            client: routedClient(async (url: string) => {
                if (url === '/connections') {
                    return json({ data: connections });
                }

                if (url === '/ui-pages') {
                    return json({
                        data: [{
                            slug: 'tool-mail',
                            label: 'Mail',
                            types: ['mail'],
                            path: '/ui/ext/tool-mail',
                        }],
                    });
                }

                return json({ data: [TYPE] });
            }),
            session: {
                principal: shallowRef(principal),
                ...verdicts(allowed),
                signOut: async () => undefined,
            } as never,
            storage: window.sessionStorage,
        },
    });
    document.body.innerHTML = '<div id="app"></div>';
    app.mount('#app');
    mounted = app;
    await flush();
    await flush();
    await nextTick();

    return renderedText(document.body);
}

describe('the rendered text of the shell', () => {
    it('AppShell with every item, a page, a badge and one permission', async () => {
        expect(await render(() => h(AppShell, {
            principal: { id: 'peter', kind: 'token' },
            current: 'runs',
            badges: { approvals: 3 },
        }, { default: () => h('p', 'content') }), [Permission.CONNECTION_READ], CONNECTIONS)).toMatchInlineSnapshot(`
          "chamvi
          Operate
          Agents
          Runs
          Approvals
          3
          Schedules
          Connections
          Connect
          Mail
          localhost:3000
          PE
          peter
          token · 1 permission
          content
          [aria-label=Main]
          [aria-label=3 waiting]
          [title=localhost:3000]
          [aria-label=Dark mode]
          [title=Dark mode]
          [aria-label=Sign out]
          [title=Sign out]"
        `);
    });

    it('AppShell with several permissions and no page', async () => {
        expect(await render(() => h(AppShell, {
            principal: {
                id: 'peter',
                name: 'Peter',
                kind: 'user',
            },
        }, { default: () => h('p', 'content') }), [Permission.COMPONENT_READ, Permission.RUN_READ])).toMatchInlineSnapshot(`
          "chamvi
          Operate
          Agents
          Runs
          Approvals
          Schedules
          Components
          localhost:3000
          PE
          Peter
          user · 2 permissions
          content
          [aria-label=Main]
          [title=localhost:3000]
          [aria-label=Dark mode]
          [title=Dark mode]
          [aria-label=Sign out]
          [title=Sign out]"
        `);
    });

    it('AppShell in dark mode', async () => {
        await render(() => h(AppShell, { principal: { id: 'peter', kind: 'token' } }, { default: () => h('p', 'content') }));

        const toggle = document.body.querySelector<HTMLButtonElement>('button[aria-label="Dark mode"]')!;

        toggle.click();
        await nextTick();

        const dark = renderedText(document.body);

        document.body.querySelector<HTMLButtonElement>('button[aria-label="Light mode"]')?.click();
        await nextTick();
        localStorage.clear();

        expect(dark).toMatchInlineSnapshot(`
          "chamvi
          Operate
          Agents
          Runs
          Approvals
          Schedules
          localhost:3000
          PE
          peter
          token · 0 permissions
          content
          [aria-label=Main]
          [title=localhost:3000]
          [aria-label=Light mode]
          [title=Light mode]
          [aria-label=Sign out]
          [title=Sign out]"
        `);
    });

    it('AccountsColumn with accounts in every state and Add', async () => {
        expect(await render(() => h(AccountsColumn, {
            type: TYPE,
            connections: CONNECTIONS,
            canCreate: true,
            current: 'mail-work',
        }))).toMatchInlineSnapshot(`
          "Accounts
          work
          support
          new
          not configured
          half
          incomplete
          broken
          failed
          + Add account
          [aria-label=Accounts]
          [aria-label=connected]
          [title=connected]
          [aria-label=failed]
          [title=failed]
          [title=Not configured yet.]
          [aria-label=not configured]
          [title=not configured]
          [title=Incomplete: Password missing.]
          [aria-label=incomplete]
          [title=incomplete]
          [title=Failed: The stored secrets cannot be read.]
          [aria-label=failed]
          [title=failed]"
        `);
    });

    it('AccountsColumn without accounts', async () => {
        expect(await render(() => h(AccountsColumn, {
            type: TYPE,
            connections: [],
            canCreate: false,
        }))).toMatchInlineSnapshot(`
          "Accounts
          No accounts yet.
          [aria-label=Accounts]"
        `);
    });
});
