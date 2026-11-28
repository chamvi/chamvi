/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

// @vitest-environment happy-dom

import { DEFAULT_LOCALE } from '@chamvi/i18n';
import { Permission } from '@chamvi/access';
import { ApiError } from '@chamvi/http-kit';
import type {
    ConnectionDetailWire,
    ConnectionSettingsWire,
    ConnectionTypeWire,
    IConnectionAPI,
    MeWire,
} from '@chamvi/http-kit';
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
    nextTick,
    shallowRef,
} from 'vue';
import type { App } from 'vue';
import ConnectionForm from '../../../src/components/entities/connection/ConnectionForm.vue';
import ConnectionPanel from '../../../src/components/entities/connection/ConnectionPanel.vue';
import ConnectionsPage from '../../../src/components/entities/connection/ConnectionsPage.vue';
import type { UiConfig } from '../../../src/core/config/types.ts';
import { APP_CONTEXT } from '../../../src/core/context/constants.ts';
import type { AppContext } from '../../../src/core/context/types.ts';
import { installTranslator } from '../../../src/core/translator/install.ts';
import { install } from '../../../src/module.ts';
import { ME, fakeClient, routedClient } from '../../utils/client.ts';
import { json } from '../../utils/fetch.ts';
import { installFormKit } from '../../utils/forms.ts';
import { ALL, verdicts } from '../../utils/permissions.ts';
import { renderedText } from '../../utils/text.ts';
import { flush } from '../../utils/timers.ts';

/*
 * The rendered text of the connection components in the states their specs
 * build, pinned before their strings move into the catalogs: the conversion
 * must leave every line as it is.
 */

const TYPE: ConnectionTypeWire = {
    type: 'mail',
    label: 'Mail',
    multiple: true,
    creatable: true,
    testable: true,
    fields: [
        {
            key: 'host',
            label: 'IMAP host',
            kind: 'string',
            required: true,
            description: 'The server to read from.',
        },
        {
            key: 'port',
            label: 'Port',
            kind: 'number',
        },
        {
            key: 'security',
            label: 'Security',
            kind: 'select',
            options: ['tls', 'plain'],
        },
        {
            key: 'verify',
            label: 'Verify',
            kind: 'boolean',
        },
        {
            key: 'folders',
            label: 'Folders',
            kind: 'list',
        },
        {
            key: 'user',
            label: 'User',
            kind: 'string',
        },
        {
            key: 'password',
            label: 'Password',
            kind: 'secret',
            required: true,
        },
    ],
};

const BOUND: ConnectionTypeWire = {
    ...TYPE,
    fields: TYPE.fields.map((field) => (field.key === 'host' ? { ...field, bindsSecrets: true } : field)),
};

function view(overrides: Partial<ConnectionSettingsWire> = {}): ConnectionSettingsWire {
    return {
        type: 'mail',
        state: 'configured',
        settings: { host: 'imap.example.com', port: 993 },
        fields: [
            { key: 'host', source: { kind: 'store' } },
            { key: 'port', source: { kind: 'store' } },
            { key: 'security', source: { kind: 'unset' } },
            { key: 'verify', source: { kind: 'unset' } },
            { key: 'folders', source: { kind: 'unset' } },
            { key: 'user', source: { kind: 'env', variable: 'MAIL_WORK_USER' } },
            {
                key: 'password',
                source: { kind: 'store' },
                set: true,
            },
        ],
        revision: 3,
        generation: 'gen-1',
        restartRequired: false,
        editable: true,
        deletable: true,
        ...overrides,
    };
}

function withField(base: ConnectionSettingsWire, key: string, field: Partial<ConnectionSettingsWire['fields'][number]>): ConnectionSettingsWire {
    return { ...base, fields: base.fields.map((entry) => (entry.key === key ? { ...entry, ...field } : entry)) };
}

type Responder = (body: unknown) => unknown;

let mounted: App | undefined;

afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    document.body.innerHTML = '';
    globalThis.history.replaceState({}, '', '/');
});

const text = () => renderedText(document.body);

function buttonOf(text: string): HTMLButtonElement {
    return Array.from(document.body.querySelectorAll('button')).find((entry) => entry.textContent?.trim() === text)!;
}

async function click(label: string): Promise<void> {
    buttonOf(label).click();
    await flush();
}

async function mountForm(options: {
    name?: string;
    current?: ConnectionSettingsWire;
    routes?: Record<string, Responder>;
    allowed?: readonly string[];
    type?: ConnectionTypeWire;
} = {}) {
    const name = 'name' in options ? options.name : 'mail-work';
    const routes: Record<string, Responder> = {
        'GET /connection-types': () => ({ data: [options.type ?? TYPE] }),
        [`GET /connections/${name}/config`]: () => options.current ?? view(),
        ...options.routes,
    };
    const context = {
        client: routedClient(async (url: string, init: { method?: string; body?: unknown } = {}) => {
            const responder = routes[`${init.method ?? 'GET'} ${url}`];

            if (!responder) {
                throw new Error(`unrouted ${init.method ?? 'GET'} ${url}`);
            }

            return new Response(JSON.stringify(await responder(init.body)));
        }),
        session: { principal: shallowRef(ME), ...verdicts(options.allowed ?? ALL) },
    } as unknown as AppContext;
    const app = createApp(defineComponent(() => () => h(ConnectionForm, {
        type: 'mail',
        ...(name === undefined ? {} : { name }),
    })));

    installFormKit(app);
    app.provide(APP_CONTEXT, context);
    document.body.innerHTML = '<div id="app"></div>';
    app.mount('#app');
    mounted = app;
    await flush();

    return {
        type: async (key: string, value: string) => {
            const input = document.body.querySelector<HTMLInputElement>(`[data-field="${CSS.escape(key)}"] input`)!;

            input.value = value;
            input.dispatchEvent(new Event('input'));
            await flush();
        },
        submit: async () => {
            document.body.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
            await flush();
        },
    };
}

const DETAIL = {
    name: 'whatsapp',
    type: 'whatsapp',
    status: 'connected',
    canReset: true,
    widgets: [],
} as unknown as ConnectionDetailWire;

async function mountPanel(options: {
    detail?: ConnectionDetailWire;
    getOne?: () => Promise<ConnectionDetailWire>;
    reset?: () => Promise<ConnectionDetailWire>;
    write?: boolean;
} = {}) {
    const api: IConnectionAPI = fakeClient({
        connection: {
            getMany: async () => [],
            getOne: options.getOne ?? (async () => options.detail ?? DETAIL),
            reset: options.reset ?? (async () => options.detail ?? DETAIL),
            // the live view is not observed here: the stream never answers
            stream: () => new Promise<ReadableStream<Uint8Array>>(() => {}),
        },
    }).connection;
    const app = createApp(defineComponent(() => () => h(ConnectionPanel, {
        api,
        name: 'whatsapp',
        write: options.write ?? true,
    }, { widgets: () => h('p', 'widgets') })));

    installTranslator(app, { locale: DEFAULT_LOCALE });
    document.body.innerHTML = '<div id="app"></div>';
    app.mount('#app');
    mounted = app;
    await flush();
}

const CONFIG: UiConfig = {
    apiBase: '',
    uiBase: '/ui',
    auth: { tokens: true },
};

async function mountPage(allowed: readonly string[], world: { list?: unknown[]; search?: string } = {}) {
    const principal: MeWire = { id: 'peter', kind: 'token' };
    const client = routedClient(async (url: string, init: { method?: string } = {}) => {
        const method = init.method ?? 'GET';

        if (method === 'POST' && url === '/connection-types/mail/connections') {
            return json({
                name: 'mail-work',
                ...view(),
                restartRequired: true,
            });
        }

        if (url === '/connections') {
            return json({ data: world.list ?? [] });
        }

        if (method === 'DELETE' && url.startsWith('/connections/')) {
            return json({ restartRequired: true });
        }

        if (url === '/ui-pages') {
            return json({ data: [] });
        }

        if (url === '/connection-types') {
            return json({ data: [TYPE] });
        }

        return json(view({ deletable: true }));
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
    globalThis.history.replaceState({}, '', `/ui/ext/tool-mail/${world.search ?? ''}`);
    document.body.innerHTML = '<div id="app"></div>';
    app.mount('#app');
    mounted = app;
    await flush();
    await flush();
    await nextTick();
}

const changed = () => {
    throw new ApiError(409, 'connection_changed', 'The connection "mail-work" changed; load it again and retry.');
};

describe('the rendered text of ConnectionForm', () => {
    it('an editable account with a locked field and a set secret', async () => {
        await mountForm();

        expect(text()).toMatchInlineSnapshot(`
          "Mail account: work
          IMAP host
          *
          The server to read from.
          Port
          Security
          Not set
          ▾
          Verify
          Not set
          ▾
          Folders
          Comma separated.
          User
          Locked
          Set from
          MAIL_WORK_USER
          Password
          *
          Set
          Replace
          Clear
          Save
          Test
          Delete
          [title=Tests the saved values]"
        `);
    });

    it('a secret being replaced, a field set in code, restart and incomplete', async () => {
        await mountForm({
            current: withField(view({
                restartRequired: true,
                state: 'incomplete',
                missing: ['Password'],
            }), 'port', { source: { kind: 'code' } }),
        });
        await click('Replace');

        expect(text()).toMatchInlineSnapshot(`
          "Mail account: work
          Saved. Restart the app to apply.
          Incomplete: Password missing.
          IMAP host
          *
          The server to read from.
          Port
          Locked
          Set in code
          Security
          Not set
          ▾
          Verify
          Not set
          ▾
          Folders
          Comma separated.
          User
          Locked
          Set from
          MAIL_WORK_USER
          Password
          *
          Set
          Keep current
          Clear
          Save
          Test
          Delete
          [title=Tests the saved values]"
        `);
    });

    it('a reader without chamvi_connection_write and an unset secret', async () => {
        await mountForm({
            allowed: [Permission.CONNECTION_READ],
            current: withField(view(), 'password', { source: { kind: 'unset' }, set: false }),
        });

        expect(text()).toMatchInlineSnapshot(`
          "Mail account: work
          Changing this connection needs
          chamvi_connection_write
          for
          mail-work
          .
          IMAP host
          *
          The server to read from.
          Port
          Security
          Not set
          ▾
          Verify
          Not set
          ▾
          Folders
          Comma separated.
          User
          Locked
          Set from
          MAIL_WORK_USER
          Password
          *
          Not set
          The value is required"
        `);
    });

    it('the add form with its validation errors', async () => {
        const form = await mountForm({ name: undefined });

        await form.type('port', 'many');
        await form.submit();

        expect(text()).toMatchInlineSnapshot(`
          "Add Mail account
          Account id
          Lower-case letters, digits and dashes, for example work.
          The value is required
          IMAP host
          *
          The server to read from.
          The value is required
          Port
          The value must be numeric
          Security
          Not set
          ▾
          Verify
          Not set
          ▾
          Folders
          Comma separated.
          User
          Password
          *
          The value is required
          Save"
        `);
    });

    it('the delete confirmation', async () => {
        await mountForm();
        await click('Delete');

        expect(text()).toMatchInlineSnapshot(`
          "Mail account: work
          IMAP host
          *
          The server to read from.
          Port
          Security
          Not set
          ▾
          Verify
          Not set
          ▾
          Folders
          Comma separated.
          User
          Locked
          Set from
          MAIL_WORK_USER
          Password
          *
          Set
          Replace
          Clear
          Save
          Test
          Delete
          work
          ? Its settings and secrets are removed.
          Keep account
          Delete account
          [title=Tests the saved values]
          [aria-label=Delete this account?]"
        `);
    });

    it('the clear confirmation of a secret whose clear stops the next start', async () => {
        await mountForm({ current: view({ deletable: false }) });
        await click('Clear');

        expect(text()).toMatchInlineSnapshot(`
          "Mail account: work
          IMAP host
          *
          The server to read from.
          Port
          Security
          Not set
          ▾
          Verify
          Not set
          ▾
          Folders
          Comma separated.
          User
          Locked
          Set from
          MAIL_WORK_USER
          Password
          *
          Set
          Replace
          Clear
          Clear
          Password
          ? The stored value is removed.
          This account is declared in the environment, so clearing it stops the next start until it is set again.
          Keep secret
          Clear secret
          Save
          Test
          [aria-label=Clear this secret?]
          [title=Tests the saved values]"
        `);
    });

    it('a working test and a failed one', async () => {
        await mountForm({ routes: { 'POST /connections/mail-work/test': () => ({ ok: true }) } });
        await click('Test');

        const ok = text();

        mounted?.unmount();
        await mountForm({ routes: { 'POST /connections/mail-work/test': () => ({ ok: false }) } });
        await click('Test');

        expect([ok, text()].join('\n---\n')).toMatchInlineSnapshot(`
          "Mail account: work
          IMAP host
          *
          The server to read from.
          Port
          Security
          Not set
          ▾
          Verify
          Not set
          ▾
          Folders
          Comma separated.
          User
          Locked
          Set from
          MAIL_WORK_USER
          Password
          *
          Set
          Replace
          Clear
          Save
          Test
          Delete
          The saved values work.
          [title=Tests the saved values]
          ---
          Mail account: work
          IMAP host
          *
          The server to read from.
          Port
          Security
          Not set
          ▾
          Verify
          Not set
          ▾
          Folders
          Comma separated.
          User
          Locked
          Set from
          MAIL_WORK_USER
          Password
          *
          Set
          Replace
          Clear
          Save
          Test
          Delete
          The connection test failed.
          [title=Tests the saved values]"
        `);
    });

    it('a stale save', async () => {
        const form = await mountForm({ routes: { 'PUT /connections/mail-work/config': changed } });

        await form.type('host', 'imap.mine');
        await form.submit();

        expect(text()).toMatchInlineSnapshot(`
          "Mail account: work
          IMAP host
          *
          The server to read from.
          Port
          Security
          Not set
          ▾
          Verify
          Not set
          ▾
          Folders
          Comma separated.
          User
          Locked
          Set from
          MAIL_WORK_USER
          Password
          *
          Set
          Replace
          Clear
          This connection changed since you opened it.
          Reload values
          Save
          Test
          Delete
          [title=Tests the saved values]"
        `);
    });

    it('both rebind notices', async () => {
        const again = await mountForm({ type: BOUND });

        await again.type('host', 'other.example.com');

        const first = text();

        mounted?.unmount();

        const locked = await mountForm({
            type: BOUND,
            current: withField(view(), 'password', { source: { kind: 'env', variable: 'MAIL_WORK_PASSWORD' } }),
        });

        await locked.type('host', 'other.example.com');

        expect([first, text()].join('\n---\n')).toMatchInlineSnapshot(`
          "Mail account: work
          IMAP host
          *
          The server to read from.
          Port
          Security
          Not set
          ▾
          Verify
          Not set
          ▾
          Folders
          Comma separated.
          User
          Locked
          Set from
          MAIL_WORK_USER
          Password
          *
          Set
          Replace
          Clear
          IMAP host decides where the secrets are sent: enter Password again to save it.
          Save
          Test
          Delete
          [title=Tests the saved values]
          ---
          Mail account: work
          IMAP host
          *
          The server to read from.
          Port
          Security
          Not set
          ▾
          Verify
          Not set
          ▾
          Folders
          Comma separated.
          User
          Locked
          Set from
          MAIL_WORK_USER
          Password
          *
          Locked
          Set from
          MAIL_WORK_PASSWORD
          IMAP host cannot change here: Password comes from the environment or code.
          Save
          Test
          Delete
          [title=Tests the saved values]"
        `);
    });

    it('every load failure and an unknown type', async () => {
        const lines: string[] = [];

        for (const error of [
            new ApiError(404, 'not_found', 'Not found'),
            new ApiError(403, 'forbidden', 'Missing permission'),
            new ApiError(500, 'internal_error', 'Boom'),
        ]) {
            await mountForm({
                routes: {
                    'GET /connections/mail-work/config': () => {
                        throw error;
                    },
                },
            });
            lines.push(text());
            mounted?.unmount();
        }

        await mountForm({ type: { ...TYPE, type: 'calendar' } });
        lines.push(text());

        expect(lines.join('\n---\n')).toMatchInlineSnapshot(`
          "Connection
          mail-work
          has no configuration.
          ---
          Reading this connection needs
          chamvi_connection_read
          for
          mail-work
          .
          ---
          internal_error · Boom
          ---
          The connection type
          mail
          is not available in this app."
        `);
    });
});

describe('the connection name in a forbidden notice', () => {
    const forbidden = () => {
        throw new ApiError(403, 'forbidden', 'Missing permission');
    };

    it('renders an absent name (the add form) as nothing', async () => {
        await mountForm({ name: undefined, routes: { 'GET /connection-types': forbidden } });

        expect(document.body.querySelector('[data-testid="connection-form-error"]')?.textContent?.replace(/\s+/g, ' ').trim())
            .toBe('Reading this connection needs chamvi_connection_read for .');
    });

    it('renders a name holding a slot placeholder literally', async () => {
        await mountForm({ name: '{permission}', routes: { 'GET /connections/%7Bpermission%7D/config': forbidden } });

        expect(document.body.querySelector('[data-testid="connection-form-error"]')?.textContent?.replace(/\s+/g, ' ').trim())
            .toBe('Reading this connection needs chamvi_connection_read for {permission}.');
    });
});

describe('the rendered text of ConnectionPanel', () => {
    it('a writer with a reset', async () => {
        await mountPanel();

        expect(text()).toMatchInlineSnapshot(`
          "whatsapp
          connected
          type
          whatsapp
          widgets
          Reset clears the stored session and connects again, so a new pairing starts.
          Reset session"
        `);
    });

    it('the reset confirmation and a refused reset', async () => {
        await mountPanel({
            reset: async () => {
                throw new ApiError(500, 'internal_error', 'Boom');
            },
        });
        await click('Reset session');

        const confirm = text();

        await click('Reset');

        expect([confirm, text()].join('\n---\n')).toMatchInlineSnapshot(`
          "whatsapp
          connected
          type
          whatsapp
          widgets
          Reset
          whatsapp
          ? The linked session is deleted and the account must be paired again.
          Keep session
          Reset
          ---
          whatsapp
          connected
          type
          whatsapp
          widgets
          Reset
          whatsapp
          ? The linked session is deleted and the account must be paired again.
          Keep session
          Reset
          internal_error · Boom"
        `);
    });

    it('a session held elsewhere', async () => {
        await mountPanel({ detail: { ...DETAIL, status: 'held_elsewhere' } as ConnectionDetailWire });

        expect(text()).toMatchInlineSnapshot(`
          "whatsapp
          held elsewhere
          type
          whatsapp
          widgets
          Another process holds this session, so a reset is refused here: reset it where it is held, or once it is no longer held elsewhere.
          Reset session"
        `);
    });

    it('a reader, not configured', async () => {
        await mountPanel({
            detail: {
                name: 'whatsapp',
                type: 'whatsapp',
                status: 'disconnected',
                live: false,
                state: 'not_configured',
            } as ConnectionDetailWire,
        });

        expect(text()).toMatchInlineSnapshot(`
          "Not configured yet.
          whatsapp
          not configured
          type
          whatsapp
          Pairing and reset need
          chamvi_connection_write
          for
          whatsapp
          ."
        `);
    });

    it('every load failure', async () => {
        const lines: string[] = [];

        for (const error of [
            new ApiError(404, 'not_found', 'Not found'),
            new ApiError(403, 'forbidden', 'Missing permission'),
            new ApiError(500, 'internal_error', 'Boom'),
        ]) {
            await mountPanel({
                getOne: async () => {
                    throw error;
                },
            });
            lines.push(text());
            mounted?.unmount();
        }

        expect(lines.join('\n---\n')).toMatchInlineSnapshot(`
          "Connection
          whatsapp
          does not exist.
          ---
          Reading this connection needs
          chamvi_connection_read
          for
          whatsapp
          .
          ---
          internal_error · Boom"
        `);
    });
});

describe('the rendered text of ConnectionsPage', () => {
    it('without accounts', async () => {
        await mountPage(ALL);

        expect(text()).toMatchInlineSnapshot(`
          "chamvi
          Operate
          Agents
          Runs
          Approvals
          Schedules
          Components
          localhost:3000
          PE
          peter
          token · 14 permissions
          Accounts
          No accounts yet.
          + Add account
          No accounts yet.
          [aria-label=Main]
          [title=localhost:3000]
          [aria-label=Dark mode]
          [title=Dark mode]
          [aria-label=Sign out]
          [title=Sign out]
          [aria-label=Accounts]"
        `);
    });

    it('an added account its creator cannot read', async () => {
        await mountPage([Permission.CONNECTION_CREATE], { search: '?add=1' });

        for (const [key, value] of [['account', 'work'], ['host', 'imap.example.com'], ['password', 'hunter2']] as const) {
            const input = document.querySelector<HTMLInputElement>(`[data-field="${CSS.escape(key)}"] input`)!;

            input.value = value;
            input.dispatchEvent(new Event('input'));
        }

        document.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
        await flush();
        await flush();
        await nextTick();

        expect(text()).toMatchInlineSnapshot(`
          "chamvi
          Operate
          Agents
          Runs
          Approvals
          Schedules
          localhost:3000
          PE
          peter
          token · 1 permission
          Accounts
          No accounts yet.
          + Add account
          Added mail-work.
          Restart the app to apply.
          Opening it needs read access to this connection.
          [aria-label=Main]
          [title=localhost:3000]
          [aria-label=Dark mode]
          [title=Dark mode]
          [aria-label=Sign out]
          [title=Sign out]
          [aria-label=Accounts]"
        `);
    });

    it('a deleted account', async () => {
        await mountPage(ALL, {
            list: [{
                name: 'mail-work',
                type: 'mail',
                status: 'disconnected',
                account: 'work',
            }],
        });
        await click('Delete');
        await click('Delete account');
        await flush();
        await nextTick();

        expect(text()).toMatchInlineSnapshot(`
          "chamvi
          Operate
          Agents
          Runs
          Approvals
          Schedules
          Components
          Connections
          localhost:3000
          PE
          peter
          token · 14 permissions
          Accounts
          No accounts yet.
          + Add account
          Deleted. Restart the app to apply.
          No accounts yet.
          [aria-label=Main]
          [title=localhost:3000]
          [aria-label=Dark mode]
          [title=Dark mode]
          [aria-label=Sign out]
          [title=Sign out]
          [aria-label=Accounts]"
        `);
    });
});
