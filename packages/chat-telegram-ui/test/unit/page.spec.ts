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
import { Client } from '@chamvi/http-kit';
import type { ConnectionSettingsWire, ConnectionTypeWire, ConnectionWire } from '@chamvi/http-kit';
import { CONNECTIONS_POLL_MS, install, installVuecs } from '@chamvi/ui-kit';
import type { AppContext } from '@chamvi/ui-kit';
import Page from '../../app/App.vue';

const TYPE: ConnectionTypeWire = {
    type: 'telegram',
    label: 'Telegram bot',
    multiple: false,
    creatable: false,
    testable: true,
    fields: [
        {
            key: 'token',
            label: 'Bot token',
            kind: 'secret',
            required: true,
        },
        {
            key: 'users',
            label: 'Users',
            kind: 'list',
        },
        {
            key: 'chats',
            label: 'Chats',
            kind: 'list',
        },
        {
            key: 'requireMention',
            label: 'Require mention',
            kind: 'boolean',
        },
    ],
};

const SETTINGS: ConnectionSettingsWire = {
    type: 'telegram',
    state: 'configured',
    settings: { users: ['1', '2'] },
    fields: [
        {
            key: 'token',
            source: { kind: 'store' },
            set: true,
        },
        { key: 'users', source: { kind: 'store' } },
        { key: 'chats', source: { kind: 'unset' } },
        { key: 'requireMention', source: { kind: 'unset' } },
    ],
    revision: 1,
    generation: 'gen-1',
    restartRequired: false,
    editable: true,
    deletable: false,
};

const BOT: ConnectionWire = {
    name: 'telegram',
    type: 'telegram',
    status: 'connected',
    state: 'configured',
    editable: true,
};

const ALL = ['chamvi_connection_read', 'chamvi_connection_write'];

let mounted: App | undefined;

afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    vi.useRealTimers();
    document.body.innerHTML = '';
    globalThis.history.replaceState({}, '', '/');
});

async function flush(): Promise<void> {
    for (let round = 0; round < 20; round++) {
        await new Promise((resolve) => {
            setImmediate(resolve);
        });
    }
}

async function mount(options: {
    connections?: ConnectionWire[];
    /** What the configuration answers, a save included. */
    config?: ConnectionSettingsWire | ((method: string) => ConnectionSettingsWire);
    permissions?: readonly string[];
    /** While it answers true, the list of connections fails. */
    listDown?: () => boolean;
} = {}) {
    const connections = options.connections ?? [BOT];
    const permissions = options.permissions ?? ALL;
    const calls: { method: string; url: string }[] = [];
    let stream: ReadableStreamDefaultController<Uint8Array> | undefined;

    const send = async (url: string, method = 'GET') => {
        calls.push({ method, url });

        if (url.endsWith('/events')) {
            return new Response(new ReadableStream<Uint8Array>({
                start(controller) {
                    stream = controller;
                },
            }), { headers: { 'content-type': 'text/event-stream' } });
        }

        if (url.endsWith('/config')) {
            const { config = SETTINGS } = options;

            return new Response(JSON.stringify(typeof config === 'function' ? config(method) : config));
        }

        if (url === '/connections' && options.listDown?.()) {
            return new Response(JSON.stringify({ code: 'database_unavailable', message: 'The database is away.' }), { status: 503 });
        }

        const detail = connections.find((entry) => url === `/connections/${entry.name}`);
        const body: Record<string, unknown> = {
            '/ui-pages': { data: [] },
            '/connection-types': { data: [TYPE] },
            '/connections': { data: connections },
        };

        return new Response(JSON.stringify(detail ? {
            ...detail,
            // the server sends widgets to a writer only
            ...(permissions.includes('chamvi_connection_write') && { widgets: [], canReset: false }),
        } : body[url]));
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
            client: new Client({ baseURL: '', transport: { dispatch: (request) => send(request.url, request.method) } }),
            session: {
                principal: shallowRef({ id: 'a', kind: 'token' }),
                permissions: shallowRef(new Set(permissions)),
                allowed: (name: string) => permissions.includes(name),
            },
        } as unknown as AppContext,
    });
    app.mount(root);
    mounted = app;
    await flush();

    const testId = (id: string) => root.querySelector<HTMLElement>(`[data-testid="${CSS.escape(id)}"]`);

    return {
        root,
        calls,
        testId,
        text: (id: string) => testId(id)?.textContent?.trim(),
        emit: async (status: string) => {
            stream?.enqueue(new TextEncoder().encode(`event: status\ndata: ${JSON.stringify({ status })}\n\n`));
            await flush();
        },
    };
}

describe('the Telegram page', () => {
    it('shows the status of the bot above the form, under one heading', async () => {
        const {
            root,
            testId,
            text,
        } = await mount();
        const form = root.querySelector('form')!;

        expect(text('connection-status')).toBe('connected');
        expect(root.querySelectorAll('h1')).toHaveLength(1);
        expect(root.querySelector('h2')?.textContent?.trim()).toBe('Bot and access');
        expect(testId('connection-status')!.compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('renders the token as a write-only secret and list fields for users and chats', async () => {
        const { root } = await mount();
        const field = (key: string) => root.querySelector(`[data-field="${CSS.escape(key)}"]`)!;

        // set: no input and no value until Replace
        expect(field('token').querySelector('[data-testid="secret-set"]')).not.toBeNull();
        expect(field('token').querySelector('input')).toBeNull();
        expect(field('users').querySelector('input')?.value).toMatch(/^1,\s*2$/);
        expect(field('chats').textContent).toContain('Comma separated.');
        expect(field('requireMention').querySelector('[role="combobox"]')).not.toBeNull();
    });

    it('explains the ids and an empty user list above the fields', async () => {
        const { root, testId } = await mount();
        const hints = testId('telegram-hints')!;

        expect(hints.textContent).toContain('numeric ids');
        expect(hints.textContent).toContain('getUpdates');
        expect(hints.textContent).toContain('do not call it on a running one');
        expect(hints.textContent).toContain('Without users the bot answers nobody');
        expect(hints.textContent).not.toContain('locked');
        expect(hints.compareDocumentPosition(root.querySelector('form')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('says how to change a locked field only when there is one', async () => {
        const { text } = await mount({
            config: {
                ...SETTINGS,
                fields: SETTINGS.fields.map((field) => (field.key === 'token' ?
                    { ...field, source: { kind: 'env', variable: 'TELEGRAM_TOKEN' } } :
                    field)),
            },
        });

        expect(text('telegram-hints')).toContain('A locked field is set in the environment or in code');
    });

    it('follows the live status and says what held elsewhere means while it lasts', async () => {
        const {
            emit,
            testId,
            text,
        } = await mount();

        expect(testId('telegram-held')).toBeNull();

        await emit('held_elsewhere');
        expect(text('connection-status')).toBe('held elsewhere');
        expect(text('telegram-held')).toContain('Another replica or instance polls this bot');

        await emit('connected');
        expect(testId('telegram-held')).toBeNull();
    });

    it('takes a save on a bot held elsewhere for applied, and never says the bot is connected', async () => {
        // setImmediate stays real: flush() runs on it
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

        const { root, text } = await mount({
            connections: [{ ...BOT, status: 'held_elsewhere' }],
            config: (method) => ({
                ...SETTINGS,
                revision: 2,
                ...(method === 'PUT' && { applying: true }),
            }),
        });

        root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
        await flush();
        expect(text('connection-notice')).toBe('Saved. The change is being applied.');

        await vi.advanceTimersByTimeAsync(CONNECTIONS_POLL_MS);
        await flush();
        expect(text('connection-notice')).toBe('Saved. The change is applied.');
        expect(text('connection-status')).toBe('held elsewhere');
        expect(text('telegram-held')).toContain('polls for this connection, it applies a saved change at its own next check');
        // the lock is per bot: the poller may run another connection with the same token
        expect(text('telegram-held')).toContain('Another connection or app with the same token keeps its own users and chats');
        expect(root.textContent).not.toContain('connected');
    });

    it('says that a failed bot is retried by saving again', async () => {
        const { text } = await mount({ connections: [{ ...BOT, status: 'failed' }] });

        expect(text('connection-status')).toBe('failed');
        expect(text('connection-bot-failed')).toContain('The bot has failed');
        expect(text('connection-bot-retry')).toContain('save again to retry');
        // an unchanged save that reaches a healthy replica writes nothing
        expect(text('connection-bot-retry')).toContain('With several replicas an unchanged save retries only when it reaches one whose bot failed');
    });

    it('offers Reset for a stored token that cannot be read, and only then', async () => {
        const failed = await mount({
            config: {
                ...SETTINGS,
                state: 'failed',
                resettable: true,
            },
        });

        expect(failed.testId('connection-repair-reset')).not.toBeNull();
        mounted?.unmount();

        const incomplete = await mount({ config: { ...SETTINGS, state: 'incomplete' } });

        expect(incomplete.testId('connection-repair-reset')).toBeNull();
    });

    it('names what a bot without any configuration lacks, once', async () => {
        const { root } = await mount({
            connections: [{
                ...BOT,
                status: 'disconnected',
                state: 'not_configured',
            }],
            config: {
                ...SETTINGS,
                state: 'not_configured',
                settings: {},
                fields: SETTINGS.fields.map(({ key }) => ({ key, source: { kind: 'unset' } })),
                revision: 0,
            },
        });

        expect(Array.from(root.querySelectorAll('[data-testid="connection-state"]')).map((note) => note.textContent?.trim()))
            .toEqual(['No bot configured yet: enter the token from BotFather and the users who may start runs.']);
    });

    it('shows a reader the status, says what saving needs, and opens no stream', async () => {
        const {
            calls,
            testId,
            text,
        } = await mount({ permissions: ['chamvi_connection_read'] });

        expect(text('connection-status')).toBe('connected');
        expect(testId('connection-form-readonly')).not.toBeNull();
        // nothing to pair, so nothing is missing at the status
        expect(testId('connection-readonly')).toBeNull();
        expect(calls.some((call) => call.url.endsWith('/events'))).toBe(false);
    });

    it('shows no form for a bot set in code', async () => {
        const { calls, root } = await mount({ connections: [{ ...BOT, editable: false }] });

        expect(root.querySelector('form')).toBeNull();
        expect(calls.some((call) => call.url.endsWith('/config'))).toBe(false);
    });

    it.each(['other', 'gone'])('opens the first bot for ?connection=%s, not a foreign or stale connection', async (name) => {
        globalThis.history.replaceState({}, '', `/ui/ext/chat-telegram/?connection=${name}`);

        const { calls, root } = await mount({
            connections: [{
                name: 'other',
                type: 'mail',
                status: 'disconnected',
            }, BOT],
        });

        expect(root.querySelector('[data-account="other"]')).toBeNull();
        expect(calls.some((call) => call.url.startsWith(`/connections/${name}`))).toBe(false);
        expect(root.querySelector('h1')?.textContent).toContain('telegram');
    });

    it('opens a second bot and keeps it in the query', async () => {
        const { root } = await mount({ connections: [BOT, { ...BOT, name: 'support' }] });

        root.querySelector<HTMLElement>('[data-account="support"]')!.click();
        await flush();

        expect(root.querySelector('h1')?.textContent).toContain('support');
        expect(new URLSearchParams(globalThis.location.search).get('connection')).toBe('support');
    });

    it('says so when the app has no Telegram bot', async () => {
        const { text } = await mount({ connections: [] });

        expect(text('connections-empty')).toBe('No Telegram bot in this app.');
    });

    it('shows a failed list as an error, never as an app without a bot, until a later poll answers', async () => {
        // setImmediate stays real: flush() runs on it
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

        let down = true;
        const {
            root,
            testId,
            text,
        } = await mount({ listDown: () => down });

        expect(text('connections-error')).toBe('database_unavailable · The database is away.');
        expect(testId('connections-empty')).toBeNull();
        expect(root.textContent).not.toContain('No accounts yet.');

        down = false;
        await vi.advanceTimersByTimeAsync(CONNECTIONS_POLL_MS);
        await flush();
        expect(testId('connections-error')).toBeNull();
        expect(text('connection-status')).toBe('connected');
    });

    it('keeps the open bot when a later read of the list fails', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

        let down = false;
        const { root, testId } = await mount({ listDown: () => down });

        down = true;
        await vi.advanceTimersByTimeAsync(CONNECTIONS_POLL_MS);
        await flush();
        expect(testId('connections-error')).toBeNull();
        expect(root.querySelector('[data-account="telegram"]')).not.toBeNull();
        expect(root.querySelector('form')).not.toBeNull();
    });

    it('a save reads the list again, so the accounts column follows the new configuration', async () => {
        const { calls, root } = await mount();
        const lists = () => calls.filter((call) => call.url === '/connections').length;
        const before = lists();

        root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
        await flush();

        expect(calls).toContainEqual({ method: 'PUT', url: '/connections/telegram/config' });
        expect(lists()).toBe(before + 1);
    });
});
