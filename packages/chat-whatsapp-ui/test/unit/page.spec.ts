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
import { createApp, shallowRef } from 'vue';
import type { App } from 'vue';
import { CONNECTIONS_POLL_MS, install, installVuecs } from '@chamvi/ui-kit';
import { ApiError, Client } from '@chamvi/http-kit';
import type { AppContext } from '@chamvi/ui-kit';
import type { ConnectionDetailWire } from '@chamvi/http-kit';
import Page from '../../app/App.vue';

const QR_VALUE = '2@secret-pairing-material';

const PAIRING = {
    name: 'wa',
    type: 'whatsapp',
    status: 'pairing',
    canReset: true,
    widgets: [{ kind: 'qr', value: QR_VALUE }],
} as ConnectionDetailWire;

/** What `whatsappModule()` contributes to `GET /connection-types`. */
const WHATSAPP = {
    type: 'whatsapp',
    label: 'WhatsApp',
    multiple: false,
    creatable: false,
    testable: false,
    fields: [
        {
            key: 'senders',
            label: 'Senders',
            kind: 'list',
        },
        {
            key: 'groups',
            label: 'Groups',
            kind: 'list',
        },
        {
            key: 'requireGroupMention',
            label: 'Require mention',
            kind: 'boolean',
        },
    ],
};

const UNSET = {
    type: 'whatsapp',
    state: 'not_configured',
    settings: {},
    fields: WHATSAPP.fields.map((field) => ({ key: field.key, source: { kind: 'unset' } })),
    revision: 0,
    generation: 'gen-1',
    restartRequired: false,
    editable: true,
    deletable: false,
};

const flush = (ms = 10) => new Promise((resolve) => {
    setTimeout(resolve, ms);
});

let mounted: App | undefined;

afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    document.body.innerHTML = '';
    vi.unstubAllGlobals();
    vi.useRealTimers();
});

type Call = { method: string; url: string };

async function mount(options: {
    /** The names `POST /authorization/check` answered for the session. */
    permissions: string[];
    /** `POST /connections/wa/reset` answers 403, as `@chamvi/http` does without the write permission. */
    refuseReset?: boolean;
    /** `GET /connections/wa` answers the reader view: write is allowed by name, for another connection. */
    readerView?: boolean;
    connections?: Array<{
        name: string; 
        type: string; 
        status: string;
        state?: string;
        editable?: boolean;
    }>;
    /** `GET /connections/wa/config`; a PUT answers it with the sent settings. */
    config?: Record<string, unknown>;
    /** While it answers true, `GET /connections` fails. */
    listDown?: () => boolean;
}) {
    const calls: Call[] = [];
    let stream: ReadableStreamDefaultController<Uint8Array> | undefined;
    const send = async (url: string, init: { method?: string; body?: unknown } = {}) => {
        const method = init.method ?? 'GET';

        calls.push({ method, url });

        if (url === '/connections' && options.listDown?.()) {
            throw new ApiError(503, 'database_unavailable', 'The database is away.');
        }

        if (url === '/connections/wa/reset' && options.refuseReset) {
            throw new ApiError(403, 'FORBIDDEN', 'Missing permission "chamvi_connection_write".');
        }

        if (url === '/connections/wa/events') {
            return new Response(new ReadableStream<Uint8Array>({
                start(controller) {
                    stream = controller;
                },
            }));
        }

        const body: Record<string, unknown> = {
            '/ui-pages': { data: [] },
            '/connection-types': { data: options.config ? [WHATSAPP] : [] },
            '/connections/wa/config': options.config,
            '/connections': {
                data: options.connections ?? [
                    {
                        name: 'wa',
                        type: 'whatsapp',
                        status: 'pairing',
                    },
                    {
                        name: 'other',
                        type: 'mail',
                        status: 'connected',
                    },
                ],
            },
            '/connections/wa': options.readerView ? {
                ...PAIRING, 
                widgets: undefined, 
                canReset: undefined, 
            } : PAIRING,
            '/connections/wa/reset': { ...PAIRING, widgets: undefined },
        };

        if (body[url] === undefined) {
            throw new Error(`unrouted ${method} ${url}`);
        }

        return new Response(JSON.stringify(body[url]));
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
            client: new Client({ baseURL: '', transport: { dispatch: (request) => send(request.url, { method: request.method }) } }),
            session: {
                principal: shallowRef({ id: 'a', kind: 'token' }),
                permissions: shallowRef(new Set(options.permissions)),
                allowed: (name: string) => options.permissions.includes(name),
            },
        } as unknown as AppContext,
    });
    app.mount(root);
    mounted = app;
    await flush();

    return {
        root,
        calls,
        emit: async (event: string, data: unknown) => {
            stream?.enqueue(new TextEncoder().encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
            await flush();
        },
        testId: (id: string) => root.querySelector<HTMLElement>(`[data-testid="${CSS.escape(id)}"]`),
    };
}

const ALL = ['chamvi_connection_read', 'chamvi_connection_write', 'chamvi_connection_create'];

describe('the WhatsApp page', () => {
    it('lists only WhatsApp connections, from GET /connections', async () => {
        const { root } = await mount({ permissions: ALL });

        expect(root.querySelector('[data-account="wa"]')).not.toBeNull();
        expect(root.querySelector('[data-account="other"]')).toBeNull();
    });

    it('renders a QR while pairing and only while the session is allowed chamvi_connection_write', async () => {
        const writer = await mount({ permissions: ['chamvi_connection_write'] });
        const img = writer.testId('connection-qr');

        expect(img?.getAttribute('src')).toMatch(/^data:image\/svg\+xml,/);
        expect(writer.root.innerHTML).not.toContain('secret-pairing-material');

        await writer.emit('widgets', { widgets: [] });
        expect(writer.testId('connection-qr')).toBeNull();

        mounted?.unmount();
        mounted = undefined;

        const reader = await mount({ permissions: ['chamvi_connection_read'] });

        expect(reader.testId('connection-qr')).toBeNull();
        expect(reader.testId('connection-readonly')).not.toBeNull();
        expect(reader.root.innerHTML).not.toContain('secret-pairing-material');
        expect(reader.calls.some((call) => call.url.endsWith('/events'))).toBe(false);
    });

    it('opens no QR stream for the reader view a name-level writer gets for this session', async () => {
        const {
            root,
            calls, 
            testId,
        } = await mount({ permissions: ['chamvi_connection_write'], readerView: true });

        expect(testId('connection-qr')).toBeNull();
        expect(testId('connection-readonly')).not.toBeNull();
        expect(root.innerHTML).not.toContain('secret-pairing-material');
        expect(calls.some((call) => call.url.endsWith('/events'))).toBe(false);
    });

    it('reset confirms in the page', async () => {
        const dialog = vi.fn(() => true);

        vi.stubGlobal('confirm', dialog);

        const { calls, testId } = await mount({ permissions: ['chamvi_connection_write'] });
        const posts = () => calls.filter((call) => call.method === 'POST');

        testId('connection-reset')?.click();
        await flush();

        expect(testId('connection-reset-confirm')).not.toBeNull();
        expect(posts()).toEqual([]);

        testId('connection-reset-yes')?.click();
        await flush();

        expect(posts()).toEqual([{ method: 'POST', url: '/connections/wa/reset' }]);
        expect(dialog).not.toHaveBeenCalled();
        expect(testId('connection-reset-confirm')).toBeNull();
    });

    it('names chamvi_connection_write inline when the API refuses the reset (403)', async () => {
        const { testId } = await mount({ permissions: ['chamvi_connection_write'], refuseReset: true });

        testId('connection-reset')?.click();
        await flush();
        testId('connection-reset-yes')?.click();
        await flush();

        expect(testId('connection-reset-error')?.textContent).toContain('chamvi_connection_write');
    });

    it.each(['other', 'gone'])('opens the first WhatsApp session for ?connection=%s, not a foreign or stale one', async (name) => {
        globalThis.history.replaceState({}, '', `/ui/ext/chat-whatsapp/?connection=${name}`);

        try {
            const { calls, root } = await mount({ permissions: ALL });

            expect(calls.some((call) => call.url.startsWith(`/connections/${name}`))).toBe(false);
            expect(calls).toContainEqual({ method: 'GET', url: '/connections/wa' });
            expect(root.querySelector('h1')?.textContent).toContain('wa');
        } finally {
            globalThis.history.replaceState({}, '', '/');
        }
    });

    it('says so when the app has no WhatsApp connection', async () => {
        const { testId } = await mount({ permissions: ALL, connections: [] });

        expect(testId('connections-empty')).not.toBeNull();
        expect(testId('connections-error')).toBeNull();
    });

    it('shows a failed list as an error, never as an app without a session, until a later poll answers', async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true });

        let down = true;
        const { root, testId } = await mount({ permissions: ALL, listDown: () => down });

        expect(testId('connections-error')?.textContent?.trim()).toBe('database_unavailable · The database is away.');
        expect(testId('connections-empty')).toBeNull();
        expect(root.textContent).not.toContain('No accounts yet.');

        down = false;
        await vi.advanceTimersByTimeAsync(CONNECTIONS_POLL_MS);
        await flush();
        expect(testId('connections-error')).toBeNull();
        expect(root.querySelector('[data-account="wa"]')).not.toBeNull();
    });

    it('keeps the open session when a later read of the list fails', async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true });

        let down = false;
        const {
            root, 
            calls, 
            testId, 
        } = await mount({ permissions: ALL, listDown: () => down });
        const lists = () => calls.filter((call) => call.url === '/connections').length;
        const before = lists();

        down = true;
        await vi.advanceTimersByTimeAsync(CONNECTIONS_POLL_MS);
        await flush();
        expect(lists()).toBeGreaterThan(before);
        expect(testId('connections-error')).toBeNull();
        expect(root.querySelector('[data-account="wa"]')).not.toBeNull();
        expect(testId('connection-status')).not.toBeNull();
    });

    it('shows the policy form under the panel for an editable connection, without a second heading', async () => {
        const { root, testId } = await mount({
            permissions: ALL,
            connections: [{
                name: 'wa',
                type: 'whatsapp',
                status: 'pairing',
                state: 'not_configured',
                editable: true,
            }],
            config: UNSET,
        });
        const form = root.querySelector('form')!;

        expect(Array.from(form.querySelectorAll('[data-field]')).map((field) => field.getAttribute('data-field')))
            .toEqual(['senders', 'groups', 'requireGroupMention']);
        expect(form.querySelector('input[type="password"]')).toBeNull();
        expect(root.querySelectorAll('h1')).toHaveLength(1);
        expect(root.querySelector('h2')?.textContent?.trim()).toBe('Access policy');
        // the chip follows the session; the missing policy is said once, at the form
        expect(testId('connection-status')?.textContent).toBe('pairing');
        expect(Array.from(root.querySelectorAll('[data-testid="connection-state"]')).map((note) => note.textContent?.trim()))
            .toEqual(['No policy saved yet: nobody can start a run.']);
        // under the panel
        expect(testId('connection-status')!.compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it.each([
        ['that is not editable', false],
        ['GET /connections lists without editable', undefined],
    ])('shows no form for a connection %s', async (_name, editable) => {
        const { calls, root } = await mount({
            permissions: ALL,
            connections: [{
                name: 'wa',
                type: 'whatsapp',
                status: 'connected',
                ...(editable !== undefined && { editable }),
            }],
            config: UNSET,
        });

        expect(root.querySelector('form')).toBeNull();
        expect(calls.some((call) => call.url.endsWith('/config'))).toBe(false);
    });

    it('renders the QR for a connection listed not_configured', async () => {
        const {
            emit,
            root,
            testId,
        } = await mount({
            permissions: ALL,
            connections: [{
                name: 'wa',
                type: 'whatsapp',
                status: 'pairing',
                state: 'not_configured',
                editable: true,
            }],
            config: UNSET,
        });

        expect(testId('connection-qr')?.getAttribute('src')).toMatch(/^data:image\/svg\+xml,/);

        await emit('status', { status: 'connected' });
        await emit('widgets', { widgets: [] });
        expect(testId('connection-status')?.textContent).toBe('connected');
        expect(testId('connection-qr')).toBeNull();
        expect(root.innerHTML).not.toContain('secret-pairing-material');
    });

    it('never offers the reset of the configuration, also for a connection that cannot be read', async () => {
        const { root, testId } = await mount({
            permissions: ALL,
            connections: [{
                name: 'wa',
                type: 'whatsapp',
                status: 'disconnected',
                state: 'failed',
                editable: true,
            }],
            config: {
                ...UNSET,
                state: 'failed',
                reason: 'The stored secrets cannot be read.',
                resettable: true,
            },
        });

        // the form is there and names the problem; the session's own reset is the panel's
        expect(root.querySelector('form')).not.toBeNull();
        expect(testId('connection-state')?.textContent).toContain('cannot be read');
        expect(testId('connection-reset')).not.toBeNull();
        expect(testId('connection-repair-reset')).toBeNull();
    });

    it('a save reads the list again, so the accounts column follows the new configuration', async () => {
        const { calls, root } = await mount({
            permissions: ALL,
            connections: [{
                name: 'wa',
                type: 'whatsapp',
                status: 'pairing',
                state: 'not_configured',
                editable: true,
            }],
            config: UNSET,
        });
        const lists = () => calls.filter((call) => call.url === '/connections').length;
        const before = lists();

        root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
        await flush();
        await flush();

        expect(calls).toContainEqual({ method: 'PUT', url: '/connections/wa/config' });
        expect(lists()).toBe(before + 1);
    });
});
