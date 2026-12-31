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
import type {

    ConnectionWire,
    IClient,
    MeWire,
} from '@chamvi/http-kit';
import type { UiConfig } from '../../../../src/core/config/types.ts';
import { install } from '../../../../src/module.ts';
import AppShell from '../../../../src/components/utility/AppShell.vue';
import { installTranslator } from '../../../../src/core/translator/install.ts';
import { routedClient } from '../../../utils/client.ts';
import { json } from '../../../utils/fetch.ts';
import { ALL, verdicts } from '../../../utils/permissions.ts';
import { flush } from '../../../utils/timers.ts';

const MAIL_PAGE = {
    slug: 'tool-mail',
    label: 'Mail',
    types: ['mail'],
    path: '/ui/ext/tool-mail',
};

const CALENDAR_PAGE = {
    slug: 'tool-calendar',
    label: 'Calendar',
    types: ['calendar'],
    path: '/ui/ext/tool-calendar',
};

const CONFIG: UiConfig = {
    apiBase: '',
    uiBase: '/ui',
    auth: { tokens: true },
};

type World = {
    /** The names the session's check allowed. */
    allowed: readonly string[];
    principal?: Partial<MeWire>;
    connections?: ConnectionWire[];
    pages?: unknown[];
    /** Answers `GET /models`. */
    models?: () => Response;
    current?: string;
    navigate?: (path: string) => void;
    accounts?: () => unknown;
    onSignOut?: () => void;
    signOut?: () => Promise<void>;
};

let mounted: App | undefined;

afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    document.body.innerHTML = '';
    vi.restoreAllMocks();
});

function clientOf(world: World): IClient {
    return routedClient(async (url: string) => {
        if (url === '/connections') {
            return json({ data: world.connections ?? [] });
        }

        if (url === '/ui-pages') {
            return json({ data: world.pages ?? [MAIL_PAGE] });
        }

        if (url === '/models') {
            return world.models?.() ?? json({
                providers: [], 
                default: {}, 
                agents: [], 
            });
        }

        if (url === '/connection-types') {
            return json({ data: [] });
        }

        throw new Error(`unexpected ${url}`);
    });
}

async function mountShell(world: World): Promise<HTMLElement> {
    const principal: MeWire = {
        id: 'peter',
        kind: 'token',
        ...world.principal,
    };
    const session = {
        principal: shallowRef(principal),
        ...verdicts(world.allowed),
        signOut: world.signOut ?? (async () => undefined),
    };
    const app = createApp(defineComponent(() => () => h(AppShell, {
        principal,
        current: world.current,
        navigate: world.navigate,
        ...(world.onSignOut ? { onSignOut: world.onSignOut } : {}),
    }, {
        default: () => h('p', { id: 'content' }, 'content'),
        ...(world.accounts ? { accounts: world.accounts } : {}),
    })));

    installTranslator(app);
    install(app, {
        context: {
            config: CONFIG,
            client: clientOf(world),
            session: session as never,
            storage: window.sessionStorage,
        },
    });
    document.body.innerHTML = '<div id="app"></div>';
    app.mount('#app');
    mounted = app;
    await flush();
    await flush();
    await nextTick();

    return document.body;
}

const pageLink = (root: HTMLElement) => root.querySelector<HTMLAnchorElement>('a[data-page="tool-mail"]');

describe('AppShell', () => {
    it('shows a page item for a reader of its type', async () => {
        const root = await mountShell({
            allowed: [Permission.CONNECTION_READ],
            connections: [{
                name: 'mail-work',
                type: 'mail',
                status: 'disconnected',
            }],
        });

        expect(pageLink(root)?.textContent).toContain('Mail');
    });

    it('shows it to a session allowed chamvi_connection_create with zero connections', async () => {
        const root = await mountShell({ allowed: [Permission.CONNECTION_CREATE], pages: [MAIL_PAGE, CALENDAR_PAGE] });

        expect(pageLink(root)).not.toBeNull();
        expect(root.querySelector('a[data-page="tool-calendar"]')).not.toBeNull();
    });

    it('hides it otherwise', async () => {
        const root = await mountShell({
            allowed: [Permission.CONNECTION_READ],
            connections: [{
                name: 'other',
                type: 'whatsapp',
                status: 'connected',
            }],
        });

        expect(pageLink(root)).toBeNull();
    });

    it('does not take chamvi_connection_read for chamvi_connection_create', async () => {
        expect(pageLink(await mountShell({ allowed: [Permission.CONNECTION_READ, Permission.CONNECTION_WRITE] }))).toBeNull();
    });

    it('shows the kind and the number of allowed names', async () => {
        const one = await mountShell({ allowed: [Permission.RUN_READ], principal: { kind: 'authup' } });

        expect(one.querySelector('.ch-who-sub')?.textContent?.trim()).toBe('authup · 1 permission');
        mounted?.unmount();

        const two = await mountShell({ allowed: [Permission.RUN_READ, Permission.CONNECTION_READ] });

        expect(two.querySelector('.ch-who-sub')?.textContent?.trim()).toBe('token · 2 permissions');
    });

    it('links a page by its full path and leaves it to the browser', async () => {
        const navigate = vi.fn();
        const root = await mountShell({ allowed: ALL, navigate });
        const link = pageLink(root)!;
        const event = new MouseEvent('click', { bubbles: true, cancelable: true });

        expect(link.getAttribute('href')).toBe('/ui/ext/tool-mail');
        link.dispatchEvent(event);
        expect(navigate).not.toHaveBeenCalled();
        expect(event.defaultPrevented).toBe(false);
    });

    it('draws the fixed items as links under the ui base', async () => {
        const root = await mountShell({
            allowed: ALL,
            connections: [{
                name: 'mail-work',
                type: 'mail',
                status: 'connected',
            }],
        });
        const labels = [...root.querySelectorAll('a.ch-nav-item')].map((link) => link.textContent?.trim());

        expect(labels).toEqual(['Agents', 'Runs', 'Approvals', 'Schedules', 'Models', 'Components', 'Connections', 'Mail']);
        expect(root.querySelector('a[data-nav="agents"]')?.getAttribute('href')).toBe('/ui/agents');
        expect(root.querySelector('a[data-nav="components"]')?.getAttribute('href')).toBe('/ui/components');
    });

    it('hides the models item when the permission is for single agents only: GET /models refuses', async () => {
        const models = vi.fn(() => json({ code: 'forbidden', message: 'no' }, 403));
        const root = await mountShell({ allowed: [Permission.AGENT_WRITE], models });

        expect(root.querySelector('a[data-nav="models"]')).toBeNull();
        expect(models).toHaveBeenCalledTimes(1);
    });

    it('asks for the models only with chamvi_agent_write', async () => {
        const models = vi.fn(() => json({}));
        const root = await mountShell({ allowed: ALL.filter((name) => name !== Permission.AGENT_WRITE), models });

        expect(root.querySelector('a[data-nav="models"]')).toBeNull();
        expect(models).not.toHaveBeenCalled();
    });

    it('hides the components item from a session not allowed chamvi_component_read', async () => {
        const root = await mountShell({ allowed: ALL.filter((name) => name !== Permission.COMPONENT_READ) });
        const labels = [...root.querySelectorAll('a.ch-nav-item')].map((link) => link.textContent?.trim());

        expect(root.querySelector('a[data-nav="components"]')).toBeNull();
        expect(labels).toContain('Schedules');
    });

    it('shows the components item once the permission check allows chamvi_component_read', async () => {
        const root = await mountShell({ allowed: [Permission.COMPONENT_READ] });

        expect(root.querySelector('a[data-nav="components"]')?.textContent?.trim()).toBe('Components');
    });

    it('routes a fixed item through navigate when the host has a router', async () => {
        const navigate = vi.fn();
        const root = await mountShell({ allowed: ALL, navigate });
        const event = new MouseEvent('click', { bubbles: true, cancelable: true });

        root.querySelector('a[data-nav="runs"]')!.dispatchEvent(event);

        expect(navigate).toHaveBeenCalledWith('/runs');
        expect(event.defaultPrevented).toBe(true);
    });

    it('leaves a modified click on a fixed item to the browser', async () => {
        const navigate = vi.fn();
        const root = await mountShell({ allowed: ALL, navigate });
        const event = new MouseEvent('click', {
            bubbles: true,
            cancelable: true,
            ctrlKey: true,
        });

        root.querySelector('a[data-nav="runs"]')!.dispatchEvent(event);

        expect(navigate).not.toHaveBeenCalled();
        expect(event.defaultPrevented).toBe(false);
    });

    it('leaves a click something else already handled alone', async () => {
        const navigate = vi.fn();
        const root = await mountShell({ allowed: ALL, navigate });
        const link = root.querySelector('a[data-nav="runs"]')!;

        link.addEventListener('click', (event) => event.preventDefault(), { capture: true });
        link.firstElementChild!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));

        expect(navigate).not.toHaveBeenCalled();
    });

    it.each([
        ['_blank', false],
        ['reports', false],
        ['_self', true],
        ['', true],
    ])('a link with the target "%s" is routed: %s', async (target, routed) => {
        const navigate = vi.fn();
        const root = await mountShell({ allowed: ALL, navigate });
        const link = root.querySelector<HTMLAnchorElement>('a[data-nav="runs"]')!;
        const event = new MouseEvent('click', { bubbles: true, cancelable: true });

        let prevented: boolean | undefined;

        // past the shell's handler: what it left to the browser is stopped here, happy-dom would load it
        root.addEventListener('click', () => {
            prevented = event.defaultPrevented;
            event.preventDefault();
        }, { once: true });
        link.setAttribute('target', target);
        link.firstElementChild!.dispatchEvent(event);

        expect(navigate).toHaveBeenCalledTimes(routed ? 1 : 0);
        expect(prevented).toBe(routed);
    });

    it('signs out and goes to the login when no host listens', async () => {
        const replace = vi.fn();
        const signOut = vi.fn(async () => undefined);

        vi.spyOn(window.location, 'replace').mockImplementation(replace as never);

        const root = await mountShell({ allowed: ALL, signOut });

        root.querySelector<HTMLButtonElement>('button[aria-label="Sign out"]')!.click();
        await flush();

        expect(signOut).toHaveBeenCalledOnce();
        expect(replace).toHaveBeenCalledWith('/ui/login');
    });

    it('leaves the sign-out to a host that listens', async () => {
        const replace = vi.fn();
        const signOut = vi.fn(async () => undefined);
        const onSignOut = vi.fn();

        vi.spyOn(window.location, 'replace').mockImplementation(replace as never);

        const root = await mountShell({
            allowed: ALL,
            signOut,
            onSignOut,
        });

        root.querySelector<HTMLButtonElement>('button[aria-label="Sign out"]')!.click();
        await flush();

        expect(onSignOut).toHaveBeenCalledOnce();
        expect(signOut).not.toHaveBeenCalled();
        expect(replace).not.toHaveBeenCalled();
    });

    it('marks the current item and renders no accounts column without the slot', async () => {
        const root = await mountShell({ allowed: ALL, current: 'tool-mail' });

        expect(pageLink(root)?.getAttribute('aria-current')).toBe('page');
        expect(root.querySelector('a[data-nav="agents"]')?.getAttribute('aria-current')).toBeNull();
        expect(root.querySelector('.ch-side-sub')).toBeNull();
    });

    it('renders the accounts slot as a second column', async () => {
        const root = await mountShell({
            allowed: ALL,
            accounts: () => h('p', { id: 'accounts' }, 'work'),
        });

        expect(root.querySelector('.ch-side-sub #accounts')?.textContent).toBe('work');
        expect(root.querySelector('.ch-shell')?.classList.contains('has-accounts')).toBe(true);
    });
});
