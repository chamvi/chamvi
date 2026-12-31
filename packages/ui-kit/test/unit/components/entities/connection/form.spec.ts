/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

// @vitest-environment happy-dom

import { Permission } from '@chamvi/access';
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
    shallowRef,
} from 'vue';
import type { App } from 'vue';
import { isObject } from 'smob';
import { ApiError } from '@chamvi/http-kit';
import type { ConnectionSettingsWire, ConnectionTypeWire } from '@chamvi/http-kit';
import ConnectionForm from '../../../../../src/components/entities/connection/ConnectionForm.vue';
import { BOT_START_FOLLOW_MS, CONNECTIONS_POLL_MS } from '../../../../../src/components/entities/connection/constants.ts';
import { APP_CONTEXT } from '../../../../../src/core/context/constants.ts';
import type { AppContext } from '../../../../../src/core/context/types.ts';
import { ME, routedClient } from '../../../../utils/client.ts';
import { installFormKit } from '../../../../utils/forms.ts';
import { ALL, verdicts } from '../../../../utils/permissions.ts';
import { flush } from '../../../../utils/timers.ts';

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

function view(overrides: Partial<ConnectionSettingsWire> = {}): ConnectionSettingsWire {
    return {
        type: 'mail',
        state: 'configured',
        settings: { host: 'imap.example.com', port: 993 },
        fields: [
            { key: 'host', source: { kind: 'store' } },
            { key: 'port', source: { kind: 'store' } },
            { key: 'security', source: { kind: 'unset' } },
            { key: 'user', source: { kind: 'unset' } },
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
        deletable: false,
        ...overrides,
    };
}

function withField(base: ConnectionSettingsWire, key: string, field: Partial<ConnectionSettingsWire['fields'][number]>): ConnectionSettingsWire {
    return { ...base, fields: base.fields.map((entry) => (entry.key === key ? { ...entry, ...field } : entry)) };
}

type Responder = (body: unknown) => unknown;
type Call = {
    method: string; 
    url: string; 
    body: unknown 
};

let mounted: App | undefined;

afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

async function mount(options: {
    name?: string;
    current?: ConnectionSettingsWire;
    routes?: Record<string, Responder>;
    /** The names the session's check allowed. */
    allowed?: readonly string[];
    type?: ConnectionTypeWire;
    embedded?: { title: string; unconfiguredText: string };
    bot?: boolean;
    /** The text of the `intro` slot. */
    intro?: string;
}) {
    const name = 'name' in options ? options.name : 'mail-work';
    const calls: Call[] = [];
    const routes: Record<string, Responder> = {
        'GET /connection-types': () => ({ data: [options.type ?? TYPE] }),
        [`GET /connections/${name}/config`]: () => options.current ?? view(),
        ...options.routes,
    };
    const send = async (url: string, init: { method?: string; body?: unknown } = {}) => {
        const method = init.method ?? 'GET';

        calls.push({
            method,
            url,
            body: init.body,
        });

        const responder = routes[`${method} ${url}`];

        if (!responder) {
            throw new Error(`unrouted ${method} ${url}`);
        }

        return new Response(JSON.stringify(await responder(init.body)));
    };
    const emitted: {
        changed: number;
        created: unknown[];
        deleted: unknown[]
    } = {
        changed: 0,
        created: [],
        deleted: [],
    };
    const root = document.createElement('div');

    document.body.append(root);

    const context = {
        client: routedClient(send),
        session: { principal: shallowRef(ME), ...verdicts(options.allowed ?? ALL) },
    } as unknown as AppContext;
    const app = createApp(defineComponent(() => () => h(ConnectionForm, {
        type: 'mail',
        ...(name === undefined ? {} : { name }),
        ...(options.embedded && { embedded: true, ...options.embedded }),
        ...(options.bot && { bot: true }),
        onChanged: () => {
            emitted.changed++;
        },
        onCreated: (created: unknown) => {
            emitted.created.push(created);
        },
        onDeleted: (deleted: unknown) => {
            emitted.deleted.push(deleted);
        },
    }, { ...(options.intro !== undefined && { intro: () => h('p', { 'data-testid': 'intro' }, options.intro) }) })));

    installFormKit(app);
    app.provide(APP_CONTEXT, context);
    app.mount(root);
    mounted = app;
    await flush();

    return {
        root,
        calls,
        emitted,
        field: (key: string) => root.querySelector<HTMLElement>(`[data-field="${CSS.escape(key)}"]`)!,
        input: (key: string) => root.querySelector<HTMLInputElement>(['input', 'textarea'].map((tag) => `[data-field="${CSS.escape(key)}"] ${tag}`).join(', ')),
        /** A select's trigger (vuecs/Reka: a button showing the chosen label). */
        select: (key: string) => root.querySelector<HTMLButtonElement>(`[data-field="${CSS.escape(key)}"] [role="combobox"]`),
        /** The validation message under a field. */
        message: (key: string) => root.querySelector(`[data-field="${CSS.escape(key)}"] .ch-field-msg`)?.textContent?.trim(),
        button: (text: string) => Array.from(root.querySelectorAll('button')).find((entry) => entry.textContent?.trim() === text),
        submit: async () => {
            root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
            await flush();
        },
        type: (input: HTMLInputElement, value: string) => {
            input.value = value;
            input.dispatchEvent(new Event('input'));
        },
    };
}

describe('ConnectionForm', () => {
    it('renders a locked field with Set from <VARIABLE>', async () => {
        const form = await mount({ current: withField(view(), 'user', { source: { kind: 'env', variable: 'MAIL_WORK_USER' } }) });

        expect(form.field('user').textContent).toContain('Set from');
        expect(form.field('user').textContent).toContain('MAIL_WORK_USER');
        expect(form.input('user')).toBeNull();
    });

    it('renders a field set in code as locked', async () => {
        const form = await mount({ current: withField(view(), 'host', { source: { kind: 'code' } }) });

        expect(form.field('host').textContent).toContain('Set in code');
        expect(form.input('host')).toBeNull();
    });

    it('renders a set secret as Set with Replace and Clear, never a value', async () => {
        const form = await mount({});
        const field = form.field('password');

        expect(field.textContent).toContain('Set');
        expect(form.input('password')).toBeNull();
        expect(Array.from(field.querySelectorAll('button')).map((button) => button.textContent?.trim())).toEqual(['Replace', 'Clear']);

        form.button('Replace')!.click();
        await flush();

        expect(form.input('password')?.type).toBe('password');
        expect(form.input('password')?.value).toBe('');
    });

    it('locks a secret set from the environment without Replace or Clear', async () => {
        const form = await mount({
            current: withField(view(), 'password', {
                source: { kind: 'env', variable: 'MAIL_WORK_PASSWORD' },
                set: true,
            }),
        });

        expect(form.field('password').textContent).toContain('MAIL_WORK_PASSWORD');
        expect(form.field('password').querySelectorAll('button')).toHaveLength(0);
    });

    it('clears the secret input after save', async () => {
        const unset = withField(view(), 'password', { source: { kind: 'unset' }, set: false });
        const put = vi.fn(() => withField(unset, 'password', { source: { kind: 'store' }, set: true }));
        const form = await mount({ current: unset, routes: { 'PUT /connections/mail-work/config': put } });

        form.type(form.input('password')!, 'hunter2');
        await form.submit();

        expect(put.mock.calls[0]![0 as never]).toMatchObject({ secrets: { set: { password: 'hunter2' } } });
        expect(form.input('password')).toBeNull();
        expect(form.root.innerHTML).not.toContain('hunter2');

        form.button('Replace')!.click();
        await flush();

        expect(form.input('password')?.value).toBe('');
    });

    it('locks every edit while a save is pending, so no change is lost to its answer', async () => {
        const { promise, resolve: answer } = Promise.withResolvers<ConnectionSettingsWire>();
        const put = vi.fn(() => promise);
        const form = await mount({ routes: { 'PUT /connections/mail-work/config': put } });

        form.type(form.input('host')!, 'imap.other');
        await form.submit();

        expect(put).toHaveBeenCalledTimes(1);
        expect(form.input('host')!.disabled).toBe(true);
        expect(form.select('security')!.disabled).toBe(true);
        expect(form.button('Replace')!.disabled).toBe(true);
        expect(form.button('Clear')!.disabled).toBe(true);

        answer(view({ settings: { host: 'imap.other', port: 993 } }));
        await flush();

        expect(form.input('host')!.disabled).toBe(false);
        expect(form.input('host')!.value).toBe('imap.other');
        expect(form.button('Replace')!.disabled).toBe(false);
    });

    it('sends the complete settings with an empty value unset and a number typed', async () => {
        const put = vi.fn(() => view());
        const form = await mount({ routes: { 'PUT /connections/mail-work/config': put } });

        form.type(form.input('port')!, '143');
        form.type(form.input('host')!, 'imap.other');
        await form.submit();

        expect(put.mock.calls[0]![0 as never]).toEqual({
            settings: {
                host: 'imap.other',
                port: 143,
                security: '',
                user: '',
            },
            revision: 3,
            generation: 'gen-1',
        });
    });

    it('leaves a locked field out of the settings', async () => {
        const put = vi.fn(() => view());
        const form = await mount({
            current: withField(view(), 'user', { source: { kind: 'env', variable: 'MAIL_WORK_USER' } }),
            routes: { 'PUT /connections/mail-work/config': put },
        });

        await form.submit();

        expect(put.mock.calls[0]![0 as never]).not.toHaveProperty('settings.user');
    });

    it('sends a list as an array and a boolean as a boolean, reading stored ones back', async () => {
        const type: ConnectionTypeWire = {
            ...TYPE,
            fields: [
                {
                    key: 'guilds', 
                    label: 'Guilds', 
                    kind: 'list', 
                },
                {
                    key: 'dms', 
                    label: 'DMs', 
                    kind: 'boolean', 
                },
                {
                    key: 'other', 
                    label: 'Other', 
                    kind: 'boolean', 
                },
            ],
        };
        const current = view({
            settings: { guilds: ['a', 'b'], dms: false },
            fields: [
                { key: 'guilds', source: { kind: 'store' } },
                { key: 'dms', source: { kind: 'store' } },
                { key: 'other', source: { kind: 'unset' } },
            ],
        });
        const put = vi.fn(() => current);
        const form = await mount({
            type,
            current,
            routes: { 'PUT /connections/mail-work/config': put },
        });

        expect(form.input('guilds')?.value).toBe('a, b');
        expect(form.select('dms')?.textContent).toContain('No');
        expect(form.select('other')?.textContent).toContain('Not set');

        form.type(form.input('guilds')!, 'a, , c');
        await form.submit();

        expect(put.mock.calls[0]![0 as never]).toEqual({
            settings: {
                guilds: ['a', 'c'],
                dms: false,
                other: '',
            },
            revision: 3,
            generation: 'gen-1',
        });
    });

    it('shows the banner when restartRequired', async () => {
        const form = await mount({ current: view({ restartRequired: true }) });

        expect(form.root.textContent).toContain('Saved. Restart the app to apply.');
    });

    it('shows no banner when nothing is pending, and shows it after a save', async () => {
        const form = await mount({ routes: { 'PUT /connections/mail-work/config': () => view({ restartRequired: true }) } });

        expect(form.root.textContent).not.toContain('Restart the app');

        await form.submit();

        expect(form.root.textContent).toContain('Saved. Restart the app to apply.');
    });

    describe('a change the app applies by itself', () => {
        const CONFIG = 'GET /connections/mail-work/config';
        const APPLYING = 'Saved. The change is being applied.';
        const APPLIED = 'Saved. The change is applied.';
        const RESTART = 'Saved. Restart the app to apply.';

        /** A form whose save answers applying, over a config route the test changes. */
        async function mountApplying() {
            // the clock also runs by itself, so `flush()` resolves
            vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'clearTimeout'] });

            const saved = view({ revision: 4, applying: true });
            const server = { current: view() };
            const form = await mount({
                routes: {
                    [CONFIG]: () => server.current,
                    'PUT /connections/mail-work/config': () => {
                        server.current = saved;

                        return saved;
                    },
                },
            });

            return {
                form,
                server,
                saved,
                notice: () => form.root.querySelector('[data-testid="connection-notice"]')?.textContent?.trim(),
                reads: () => form.calls.filter((call) => `${call.method} ${call.url}` === CONFIG).length,
                poll: async () => {
                    await vi.advanceTimersByTimeAsync(CONNECTIONS_POLL_MS);
                    await flush();
                },
            };
        }

        it('says so after a save, until a later view says it is applied', async () => {
            const {
                form,
                server,
                saved,
                notice,
                reads,
                poll,
            } = await mountApplying();

            expect(notice()).toBeUndefined();
            await poll();
            expect(reads()).toBe(1);

            await form.submit();
            expect(notice()).toBe(APPLYING);

            await poll();
            expect(notice()).toBe(APPLYING);

            form.type(form.input('host')!, 'imap.typed');
            server.current = { ...saved, applying: undefined };
            await poll();
            expect(notice()).toBe(APPLIED);
            // an edit made while the change was on its way stays
            expect(form.input('host')!.value).toBe('imap.typed');

            const settled = reads();

            await poll();
            expect(reads()).toBe(settled);
        });

        it('falls back to the restart notice, and follows a later retry that applied the change', async () => {
            const {
                form,
                server,
                saved,
                notice,
                reads,
                poll,
            } = await mountApplying();

            await form.submit();
            server.current = {
                ...saved, 
                applying: undefined, 
                restartRequired: true, 
            };
            await poll();

            expect(notice()).toBe(RESTART);

            form.type(form.input('host')!, 'imap.typed');
            await poll();
            expect(notice()).toBe(RESTART);

            server.current = { ...saved, applying: undefined };
            await poll();
            expect(notice()).toBe(APPLIED);
            expect(form.input('host')!.value).toBe('imap.typed');

            const settled = reads();

            await poll();
            expect(reads()).toBe(settled);
        });

        it('never reads again for a change only a restart applies', async () => {
            const {
                form, 
                server, 
                saved, 
                notice, 
                reads, 
                poll, 
            } = await mountApplying();

            Object.assign(saved, { applying: undefined, restartRequired: true });
            await form.submit();
            expect(server.current).toBe(saved);
            expect(notice()).toBe(RESTART);

            const before = reads();

            await poll();
            expect(reads()).toBe(before);
        });

        it('shows why the app refused the change instead of calling it applied', async () => {
            const {
                form,
                server,
                saved,
                notice,
                poll,
            } = await mountApplying();

            await form.submit();
            server.current = {
                ...saved,
                applying: undefined,
                state: 'incomplete',
                reason: 'host refused',
            };
            await poll();

            expect(notice()).toBeUndefined();
            expect(form.root.querySelector('[data-testid="connection-state"]')?.textContent).toContain('host refused');
        });

        it('turns stale, and keeps the version it was opened with, when another save landed meanwhile', async () => {
            const {
                form,
                server,
                saved,
                notice,
                poll,
            } = await mountApplying();

            await form.submit();
            server.current = {
                ...saved, 
                applying: undefined, 
                revision: 5, 
            };
            await poll();

            expect(notice()).toBeUndefined();
            expect(form.root.querySelector('[data-testid="connection-stale"]')).not.toBeNull();
            expect(form.button('Save')!.disabled).toBe(true);
        });

        it('drops a view read before a save that was answered first', async () => {
            const {
                form,
                server,
                notice,
                poll,
            } = await mountApplying();

            await form.submit();
            await poll();

            const { promise, resolve: answer } = Promise.withResolvers<ConnectionSettingsWire>();

            server.current = promise as never;
            await poll();
            await form.submit();
            answer(view({ revision: 4 }));
            await flush();

            expect(notice()).toBe(APPLYING);
            expect(form.root.querySelector('[data-testid="connection-stale"]')).toBeNull();
        });

        it('stops reading once the form is gone', async () => {
            const {
                form, 
                reads, 
                poll, 
            } = await mountApplying();

            await form.submit();
            mounted?.unmount();
            mounted = undefined;

            const before = reads();

            await poll();
            expect(reads()).toBe(before);
        });
    });

    describe('a connection that runs a bot', () => {
        const CONFIG = 'GET /connections/mail-work/config';
        const DETAIL = 'GET /connections/mail-work';
        const STARTING = 'Saved. The change is applied, the bot is still starting.';
        const APPLIED = 'Saved. The change is applied.';
        const RETRY = 'save again to retry';
        const UNSEEN = 'Saved. The change is applied, but the bot has not been seen connected yet. The connections list shows its status.';

        /** Runs what is due now, `work`'s own zero timers included, without real time. */
        async function drive<T>(work?: Promise<T>): Promise<T | undefined> {
            for (let round = 0; round < 5; round++) {
                await vi.advanceTimersByTimeAsync(0);
            }

            return work;
        }

        async function mountBot(options: {
            status?: string; 
            live?: boolean; 
            allowed?: readonly string[]; 
            current?: ConnectionSettingsWire 
        } = {}) {
            vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });

            const { live = true } = options;
            const server: {
                config: ConnectionSettingsWire; 
                status: string; 
                /** The replica that answers the status has not loaded the save yet. */
                pending?: boolean;
                fail?: boolean;
                /** The configuration cannot be read either. */
                down?: boolean;
                /** With `down`: the seconds its answer asks to wait. */
                retryAfter?: number;
                /** Runs once the status was read. */
                onStatus?: () => void;
                /** What the next save answers. */
                answer?: ConnectionSettingsWire 
            } = {
                config: options.current ?? view(),
                status: options.status ?? 'connected',
            };
            const form = (await drive(mount({
                bot: true,
                ...(options.allowed && { allowed: options.allowed }),
                routes: {
                    [CONFIG]: () => {
                        if (server.down) {
                            throw new ApiError(503, 'unavailable', 'down', server.retryAfter);
                        }

                        return server.config;
                    },
                    [DETAIL]: () => {
                        if (server.fail) {
                            throw new ApiError(502, 'bad_gateway', 'down');
                        }

                        const answer = {
                            name: 'mail-work',
                            type: 'mail',
                            status: server.status,
                            ...(!live && { live: false }),
                            ...(server.pending && { pending: true }),
                        };

                        server.onStatus?.();

                        return answer;
                    },
                    'PUT /connections/mail-work/config': () => {
                        server.config = server.answer ?? view({ revision: server.config.revision + 1, applying: true });

                        return server.config;
                    },
                },
            })))!;
            const text = (id: string) => form.root.querySelector(`[data-testid="${CSS.escape(id)}"]`)?.textContent?.replace(/\s+/g, ' ').trim();

            await drive();

            return {
                form,
                save: () => drive(form.submit()),
                server,
                notice: () => text('connection-notice'),
                state: () => text('connection-state'),
                failure: () => text('connection-bot-failed'),
                retry: () => text('connection-bot-retry'),
                reads: () => form.calls.filter((call) => `${call.method} ${call.url}` === DETAIL).length,
                /** The app applied the save; the bot is `status`. */
                apply: (status: string) => {
                    server.config = { ...server.config, applying: undefined };
                    server.status = status;
                },
                poll: async () => {
                    await vi.advanceTimersByTimeAsync(CONNECTIONS_POLL_MS);
                    await drive();
                },
            };
        }

        it.each(['connecting', 'disconnected'])('says it is still starting while it is %s, until it is connected', async (status) => {
            const page = await mountBot();

            await page.save();
            page.apply(status);
            await page.poll();
            expect(page.notice()).toBe(STARTING);

            page.form.type(page.form.input('host')!, 'imap.typed');
            await page.poll();
            expect(page.notice()).toBe(STARTING);

            page.server.status = 'connected';
            await page.poll();
            expect(page.notice()).toBe(APPLIED);
            expect(page.form.input('host')!.value).toBe('imap.typed');

            const settled = page.reads();

            await page.poll();
            expect(page.reads()).toBe(settled);
        });

        it.each(['connecting', 'disconnected'])('follows a bot that is %s when the save already answers the change as applied', async (status) => {
            const page = await mountBot();

            page.server.answer = view({ revision: 4 });
            page.server.status = status;
            await page.save();
            expect(page.notice()).toBe(STARTING);

            await page.poll();
            expect(page.notice()).toBe(STARTING);

            page.server.status = 'connected';
            await page.poll();
            expect(page.notice()).toBe(APPLIED);

            const settled = page.reads();

            await page.poll();
            expect(page.reads()).toBe(settled);
        });

        it('shows a bot that fails after a save that answered the change as applied', async () => {
            const page = await mountBot();

            page.server.answer = view({ revision: 4 });
            page.server.status = 'connecting';
            await page.save();
            page.server.status = 'failed';
            await page.poll();

            expect(page.notice()).toBeUndefined();
            expect(page.failure()).toContain('The bot has failed');
            expect(page.retry()).toContain(RETRY);
        });

        it('says the bot was not seen when its status cannot be read after a save that answered the change as applied', async () => {
            const page = await mountBot();

            page.server.answer = view({ revision: 4 });
            page.server.fail = true;
            await page.save();
            expect(page.notice()).toBe(UNSEEN);

            const { length } = page.form.calls;

            await page.poll();
            expect(page.form.calls).toHaveLength(length);
        });

        it('follows no bot when the page only opens on one that is not connected', async () => {
            const page = await mountBot({ status: 'connecting' });

            expect(page.notice()).toBeUndefined();

            const { length } = page.form.calls;

            await page.poll();
            expect(page.form.calls).toHaveLength(length);
        });

        it.each(['connected', 'failed'])('takes a %s bot of a replica still on the previous configuration for no outcome', async (status) => {
            const page = await mountBot();

            await page.save();
            page.server.pending = true;
            page.apply(status);
            await page.poll();
            expect(page.notice()).toBe(STARTING);
            expect(page.failure()).toBeUndefined();

            page.server.pending = false;
            page.server.status = 'connected';
            await page.poll();
            expect(page.notice()).toBe(APPLIED);
        });

        it('takes a bot held elsewhere for applied, as this replica cannot know more, and stops following', async () => {
            const page = await mountBot();

            await page.save();
            page.server.pending = true;
            page.apply('held_elsewhere');
            await page.poll();
            // held under the previous configuration
            expect(page.notice()).toBe(STARTING);

            page.server.pending = false;
            await page.poll();
            expect(page.notice()).toBe(APPLIED);
            expect(page.failure()).toBeUndefined();

            const { length } = page.form.calls;

            await page.poll();
            expect(page.form.calls).toHaveLength(length);
        });

        it('follows no bot held elsewhere after a save that answered the change as applied', async () => {
            const page = await mountBot({ status: 'held_elsewhere' });

            page.server.answer = view({ revision: 4 });
            await page.save();
            // neither starting nor unseen
            expect(page.notice()).toBeUndefined();

            const { length } = page.form.calls;

            await page.poll();
            expect(page.form.calls).toHaveLength(length);
        });

        it('stops following after 2 minutes when only a replica on the previous configuration answers', async () => {
            const page = await mountBot();

            await page.save();
            page.server.pending = true;
            page.apply('connected');
            await page.poll();

            for (let waited = 0; waited < BOT_START_FOLLOW_MS; waited += CONNECTIONS_POLL_MS) {
                expect(page.notice()).toBe(STARTING);
                await page.poll();
            }

            expect(page.notice()).toBe(UNSEEN);
        });

        it('shows the reason of a start that failed after the change was applied', async () => {
            const page = await mountBot();

            await page.save();
            page.apply('disconnected');
            await page.poll();
            expect(page.notice()).toBe(STARTING);

            page.server.config = {
                ...page.server.config,
                state: 'incomplete',
                reason: 'The channel could not be started: an unexpected error (Error).',
            };
            await page.poll();
            expect(page.notice()).toBeUndefined();
            expect(page.state()).toContain('The channel could not be started');
            // the view does not tell it apart from a refusal, which an unchanged save does not try again
            expect(page.retry()).toBeUndefined();
        });

        it('shows a bot that failed while it started, never the change as applied', async () => {
            const page = await mountBot();

            await page.save();
            page.apply('connecting');
            await page.poll();
            page.server.status = 'failed';
            await page.poll();

            expect(page.notice()).toBeUndefined();
            expect(page.failure()).toContain('The bot has failed');
            expect(page.retry()).toContain(RETRY);

            const settled = page.reads();

            await page.poll();
            expect(page.reads()).toBe(settled);

            // the save that retries it takes the failure off the page
            await page.save();
            expect(page.failure()).toBeUndefined();
            expect(page.notice()).toBe('Saved. The change is being applied.');
        });

        it.each(['connecting', 'disconnected'])('stops following a bot that stays %s after 2 minutes', async (status) => {
            const page = await mountBot();

            await page.save();
            page.apply(status);
            await page.poll();

            for (let waited = 0; waited < BOT_START_FOLLOW_MS; waited += CONNECTIONS_POLL_MS) {
                expect(page.notice()).toBe(STARTING);
                await page.poll();
            }

            expect(page.notice()).toBe(UNSEEN);

            const { length } = page.form.calls;

            await page.poll();
            await page.poll();
            expect(page.form.calls).toHaveLength(length);
            expect(page.notice()).toBe(UNSEEN);

            // the next save is followed from the start
            await page.save();
            expect(page.notice()).toBe('Saved. The change is being applied.');
            page.apply(status);
            await page.poll();
            expect(page.notice()).toBe(STARTING);
        });

        it('stops following a starting bot after 2 minutes also when nothing can be read', async () => {
            const page = await mountBot();

            await page.save();
            page.apply('connecting');
            await page.poll();
            page.server.down = true;

            for (let waited = 0; waited < BOT_START_FOLLOW_MS; waited += CONNECTIONS_POLL_MS) {
                expect(page.notice()).toBe(STARTING);
                await page.poll();
            }

            expect(page.notice()).toBe(UNSEEN);
        });

        it('stops following after 2 minutes also when the server asks to wait longer', async () => {
            const page = await mountBot();

            await page.save();
            page.apply('connecting');
            await page.poll();
            page.server.down = true;
            page.server.retryAfter = 600;
            await page.poll();
            expect(page.notice()).toBe(STARTING);

            const { length } = page.form.calls;

            await vi.advanceTimersByTimeAsync(BOT_START_FOLLOW_MS - CONNECTIONS_POLL_MS - 1);
            expect(page.notice()).toBe(STARTING);
            await vi.advanceTimersByTimeAsync(1);
            expect(page.notice()).toBe(UNSEEN);
            expect(page.form.calls).toHaveLength(length);
        });

        it('a page hidden meanwhile reads the status once more when it is shown again', async () => {
            const page = await mountBot();
            const visibility = vi.spyOn(document, 'visibilityState', 'get');

            await page.save();
            page.apply('connecting');
            await page.poll();
            visibility.mockReturnValue('hidden');
            await vi.advanceTimersByTimeAsync(BOT_START_FOLLOW_MS * 2);
            page.server.status = 'connected';
            visibility.mockReturnValue('visible');
            document.dispatchEvent(new Event('visibilitychange'));
            await drive();
            visibility.mockRestore();

            expect(page.notice()).toBe(APPLIED);
        });

        it.each(['connected', 'failed'])('takes a %s bot of another save for no outcome of its own', async (status) => {
            const page = await mountBot();

            // followed: the other save lands around a status read
            await page.save();
            page.apply(status);
            page.server.onStatus = () => {
                page.server.config = view({ revision: 5 });
            };
            await page.poll();
            expect(page.notice()).toBeUndefined();
            expect(page.failure()).toBeUndefined();
            expect(page.form.root.querySelector('[data-testid="connection-stale"]')).not.toBeNull();
            mounted?.unmount();

            // and after a save whose answer says applied already
            const applied = await mountBot();

            applied.server.answer = view({ revision: 4 });
            applied.server.status = status;
            applied.server.onStatus = () => {
                applied.server.config = view({ revision: 5 });
            };
            await applied.save();
            expect(applied.notice()).toBeUndefined();
            expect(applied.failure()).toBeUndefined();
            expect(applied.form.root.querySelector('[data-testid="connection-stale"]')).not.toBeNull();
        });

        it('applies the configuration when only the status cannot be read, and stops following', async () => {
            const page = await mountBot();

            await page.save();
            page.apply('connected');
            page.server.fail = true;
            await page.poll();
            expect(page.notice()).toBe(UNSEEN);

            const { length } = page.form.calls;

            await page.poll();
            expect(page.form.calls).toHaveLength(length);
        });

        it('a save that lands as incomplete while the bot starts takes the starting notice off at once', async () => {
            const page = await mountBot();

            await page.save();
            page.apply('connecting');
            await page.poll();
            expect(page.notice()).toBe(STARTING);

            page.server.answer = view({
                revision: 5, 
                state: 'incomplete', 
                missing: ['Password'], 
            });
            await page.save();
            expect(page.notice()).toBeUndefined();
            expect(page.state()).toContain('Password missing');
        });

        it.each([
            'discordModule: approvalUrl is required, or PUBLIC_URL for the dashboard\'s approvals page.',
            'The connection could not be loaded: an unexpected error (TypeError).',
        ])('offers no retry for a refusal an unchanged save does not lift: %s', async (reason) => {
            const page = await mountBot({ current: view({ state: 'incomplete', reason }), status: 'disconnected' });

            expect(page.state()).toContain(reason);
            expect(page.retry()).toBeUndefined();
        });

        it('says applied for a replica without the handle, whose status says nothing', async () => {
            const page = await mountBot({ live: false, status: 'disconnected' });

            await page.save();
            page.apply('disconnected');
            await page.poll();
            expect(page.notice()).toBe(APPLIED);
        });

        it('shows a failed bot when the page opens, with the retry only to a writer', async () => {
            const writer = await mountBot({ status: 'failed' });

            expect(writer.failure()).toContain('The bot has failed');
            expect(writer.retry()).toContain(RETRY);
            mounted?.unmount();

            const reader = await mountBot({ status: 'failed', allowed: [Permission.CONNECTION_READ] });

            expect(reader.failure()).toContain('The bot has failed');
            expect(reader.retry()).toBeUndefined();
        });

        it('offers no retry for a missing field or a healthy bot', async () => {
            const missing = await mountBot({ current: view({ state: 'incomplete', missing: ['Password'] }), status: 'disconnected' });

            expect(missing.retry()).toBeUndefined();
            mounted?.unmount();

            const healthy = await mountBot();

            expect(healthy.retry()).toBeUndefined();
            expect(healthy.failure()).toBeUndefined();
        });

        it('a form of any other connection never reads the live status', async () => {
            const form = await mount({});

            expect(form.calls.some((call) => call.url === '/connections/mail-work')).toBe(false);
        });
    });

    describe('a connection whose stored secrets cannot be read', () => {
        const CONFIG = 'GET /connections/mail-work/config';
        const RESET = 'POST /connections/mail-work/config/reset';
        const RESET_DONE = 'The stored secrets that could not be read were removed. Enter them again and save.';
        const REASON = 'The stored secrets cannot be read (decryption_failed): Decryption failed: the keyring holds no key "old".';
        const failed = view({
            state: 'failed', 
            reason: REASON, 
            resettable: true, 
        });
        const afterReset = withField(view({
            state: 'incomplete',
            missing: ['Password'],
            revision: 4,
            applying: true,
        }), 'password', { source: { kind: 'unset' }, set: false });

        const byId = (root: HTMLElement, id: string) => root.querySelector<HTMLElement>(`[data-testid="${CSS.escape(id)}"]`);

        async function mountFailed(routes: Record<string, Responder> = {}) {
            const server = { current: failed };
            const form = await mount({ routes: { [CONFIG]: () => server.current, ...routes } });

            return {
                form,
                server,
                reset: async () => {
                    byId(form.root, 'connection-repair-reset')!.click();
                    await flush();
                    byId(form.root, 'connection-repair-confirm')!.click();
                    await flush();
                    await flush();
                },
            };
        }

        it('renders the repair action under the failed reason and re-reads the view after a reset', async () => {
            const page = await mountFailed({
                [RESET]: () => {
                    page.server.current = afterReset;

                    return afterReset;
                },
            });
            const { root } = page.form;

            expect(byId(root, 'connection-state')?.textContent).toContain('no key "old"');
            expect(byId(root, 'connection-repair')).not.toBeNull();

            // typed before the reset: still what the connection needs
            page.form.button('Replace')!.click();
            await flush();
            page.form.type(page.form.input('password')!, 'typed');
            await page.reset();

            expect(page.form.calls.find((call) => `${call.method} ${call.url}` === RESET)?.body).toEqual({ revision: 3, generation: 'gen-1' });
            expect(byId(root, 'connection-repair')).toBeNull();
            expect(byId(root, 'connection-state')?.textContent).toContain('Password missing');
            expect(byId(root, 'connection-notice')?.textContent?.trim()).toBe(RESET_DONE);
            expect(root.querySelector('[data-testid="secret-set"]')).toBeNull();
            expect(page.form.input('password')?.value).toBe('typed');
            expect(page.form.input('host')?.value).toBe('imap.example.com');
        });

        it('renders no repair action for a failed connection the server does not call resettable, for a session without chamvi_connection_write, and for any other state', async () => {
            const cases: Parameters<typeof mount>[0][] = [
                // ENCRYPTION_KEYS unset, or a view the server would not reset: the reason stays, the action goes
                { current: view({ state: 'failed', reason: 'The stored secrets cannot be read: ENCRYPTION_KEYS is not set.' }) },
                { current: failed, allowed: [Permission.CONNECTION_READ] },
                { current: view({ state: 'incomplete', reason: 'The host is refused.' }) },
                { current: view({ state: 'not_configured' }) },
                { current: view() },
            ];

            for (const options of cases) {
                const form = await mount(options);

                expect(byId(form.root, 'connection-repair')).toBeNull();
                mounted?.unmount();
            }
        });

        it.each([
            { restartRequired: true },
            { applying: true },
        ])('keeps the repair action while a settings-only save is pending: %o', async (pending) => {
            const form = await mount({ current: view({ resettable: true, ...pending }) });

            expect(byId(form.root, 'connection-repair')).not.toBeNull();
        });

        it('shows the sentence of a reset that lost its lease and offers it again', async () => {
            const message = 'The change of the connection "mail-work" took too long and was not made: try again.';
            const page = await mountFailed({
                [RESET]: () => {
                    throw new ApiError(409, 'conflict', message);
                },
            });

            await page.reset();

            expect(byId(page.form.root, 'connection-form-failure')?.textContent?.trim()).toBe(message);
            expect(byId(page.form.root, 'connection-repair-reset')).not.toBeNull();
            // while the form reads again the focus goes to it, so it is never disabled
            expect(document.activeElement).toBe(byId(page.form.root, 'connection-repair-reset'));
        });

        it('renders no repair action in an embedded form, whose panel has the reset of the session', async () => {
            const form = await mount({ current: failed, embedded: { title: 'Access policy', unconfiguredText: 'Nobody.' } });

            expect(byId(form.root, 'connection-state')?.textContent).toContain('no key "old"');
            expect(byId(form.root, 'connection-repair')).toBeNull();
        });

        it('offers the repair in the embedded form of a bot, which has no session to reset', async () => {
            const form = await mount({
                current: failed,
                embedded: { title: 'Bot', unconfiguredText: 'No bot.' },
                bot: true,
            });

            expect(byId(form.root, 'connection-repair-reset')).not.toBeNull();
        });

        it('names the account in the question as the heading does', async () => {
            const page = await mountFailed();

            byId(page.form.root, 'connection-repair-reset')!.click();
            await flush();

            expect(page.form.root.querySelector('h1')?.textContent?.trim()).toBe('Mail account: work');
            expect(page.form.root.querySelector('[role="alertdialog"] b')?.textContent).toBe('work');
        });

        it('after a reset asks for the secrets, and calls an untouched one required only after an attempt to save', async () => {
            const page = await mountFailed({
                [RESET]: () => {
                    page.server.current = afterReset;

                    return afterReset;
                },
                'PUT /connections/mail-work/config': () => view({ revision: 5, applying: true }),
            });

            await page.reset();
            expect(page.form.message('password')).toBeUndefined();

            // a touched field shows its issue
            page.form.type(page.form.input('host')!, '');
            await flush();
            expect(page.form.message('host')).toBe('The value is required');
            expect(page.form.message('password')).toBeUndefined();
            page.form.type(page.form.input('host')!, 'imap.example.com');

            await page.form.submit();
            expect(page.form.message('password')).toBe('The value is required');
            expect(byId(page.form.root, 'connection-notice')?.textContent?.trim()).toBe(RESET_DONE);

            page.form.type(page.form.input('password')!, 'again');
            await page.form.submit();
            expect(byId(page.form.root, 'connection-notice')?.textContent?.trim()).toBe('Saved. The change is being applied.');
        });

        it.each([
            ['connection_changed', 'The connection "mail-work" was changed.'],
            ['conflict', 'The stored secrets can be read: there is nothing to reset.'],
        ])('a reset answered 409 %s re-reads the view, shows the sentence and keeps what was typed', async (code, message) => {
            const page = await mountFailed({
                [RESET]: () => {
                    page.server.current = view({ revision: 5, settings: { host: 'imap.changed', port: 993 } });

                    throw new ApiError(409, code, message);
                },
                'PUT /connections/mail-work/config': () => view({ revision: 6 }),
            });

            page.form.type(page.form.input('port')!, '143');
            await page.reset();

            expect(byId(page.form.root, 'connection-repair')).toBeNull();
            expect(byId(page.form.root, 'connection-form-failure')?.textContent?.trim()).toBe(message);
            expect(page.form.input('host')?.value).toBe('imap.changed');
            expect(page.form.input('port')?.value).toBe('143');

            await page.form.submit();
            expect(page.form.calls.at(-1)?.body).toMatchObject({ revision: 5, settings: { host: 'imap.changed', port: 143 } });
        });

        describe('a typed secret over a configuration read again', () => {
            const BOUND: ConnectionTypeWire = {
                ...TYPE,
                fields: TYPE.fields.map((field) => (['host', 'port'].includes(field.key) ? { ...field, bindsSecrets: true } : field)),
            };

            /** A refused reset, after which the store holds `current`, over a form the test filled. */
            async function refuseReset(current: ConnectionSettingsWire, fill: (form: Awaited<ReturnType<typeof mount>>) => Promise<void>) {
                const server = { current: failed };
                const form = await mount({
                    type: BOUND,
                    routes: {
                        [CONFIG]: () => server.current,
                        [RESET]: () => {
                            server.current = current;

                            throw new ApiError(409, 'connection_changed', 'The connection "mail-work" was changed.');
                        },
                        'PUT /connections/mail-work/config': () => view({ revision: 6 }),
                    },
                });

                await fill(form);
                byId(form.root, 'connection-repair-reset')!.click();
                await flush();
                byId(form.root, 'connection-repair-confirm')!.click();
                await flush();
                await flush();

                return form;
            }

            const replacePassword = async (form: Awaited<ReturnType<typeof mount>>) => {
                form.button('Replace')!.click();
                await flush();
                form.type(form.input('password')!, 'typed');
                await flush();
            };

            it.each([
                ['host', { revision: 5, settings: { host: 'imap.other', port: 993 } }],
                ['account', { revision: 3, generation: 'gen-2' }],
            ])('drops it when the stored %s is another one now', async (_what, change) => {
                const form = await refuseReset(view(change), replacePassword);

                expect(form.input('password')).toBeNull();

                await form.submit();
                expect(form.calls.at(-1)?.method).toBe('PUT');
                expect(JSON.stringify(form.calls.at(-1)?.body)).not.toContain('typed');
            });

            it('drops it when another part of an edited destination changed, and asks for it again', async () => {
                const form = await refuseReset(view({ revision: 5, settings: { host: 'imap.example.com', port: 143 } }), async (filled) => {
                    filled.type(filled.input('host')!, 'imap.typed');
                    await flush();
                    filled.type(filled.input('password')!, 'typed');
                    await flush();
                });

                expect(form.input('host')!.value).toBe('imap.typed');
                expect(form.input('password')?.value).toBe('');
            });

            it('keeps it, its input open, when the stored destination is the edited one by now', async () => {
                const form = await refuseReset(view({ revision: 5, settings: { host: 'imap.typed', port: 993 } }), async (filled) => {
                    filled.type(filled.input('host')!, 'imap.typed');
                    await flush();
                    filled.type(filled.input('password')!, 'typed');
                    await flush();
                });

                expect(form.input('password')?.value).toBe('typed');

                await form.submit();
                expect(form.calls.at(-1)?.body).toMatchObject({ revision: 5, secrets: { set: { password: 'typed' } } });
            });
        });

        it('offers no reset while a test runs, and no save or test while a reset runs', async () => {
            const test = Promise.withResolvers<unknown>();
            const reset = Promise.withResolvers<unknown>();
            const page = await mountFailed({
                'POST /connections/mail-work/test': () => test.promise,
                [RESET]: () => reset.promise,
            });
            const { root } = page.form;
            const isDisabled = (id: string) => (byId(root, id) as HTMLButtonElement).disabled;

            byId(root, 'connection-repair-reset')!.click();
            await flush();
            page.form.button('Test')!.click();
            await flush();
            expect(isDisabled('connection-repair-confirm')).toBe(true);

            test.resolve({ ok: true });
            await flush();
            expect(isDisabled('connection-repair-confirm')).toBe(false);

            byId(root, 'connection-repair-confirm')!.click();
            await flush();
            expect(page.form.button('Test')!.disabled).toBe(true);
            expect(page.form.button('Save')!.disabled).toBe(true);

            page.server.current = afterReset;
            reset.resolve(afterReset);
            await flush();
            await flush();
            expect(byId(root, 'connection-notice')?.textContent?.trim()).toBe(RESET_DONE);
            expect(page.form.button('Save')!.disabled).toBe(false);
        });

        it.each([
            [409, 'connection_held', 'The connection "mail-work" is held elsewhere.'],
            [403, 'forbidden', 'Missing permission.'],
        ])('a reset refused with %i %s shows the sentence and changes nothing', async (status, code, message) => {
            const page = await mountFailed({
                [RESET]: () => {
                    throw new ApiError(status, code, message);
                },
            });

            await page.reset();

            expect(byId(page.form.root, 'connection-repair-error')?.textContent).toContain(message);
            expect(byId(page.form.root, 'connection-state')?.textContent).toContain('no key "old"');
            expect(page.form.calls.filter((call) => `${call.method} ${call.url}` === CONFIG)).toHaveLength(1);
        });

        it('repairs without the button by a save that sets the secret, and names what a save left out', async () => {
            let saves = 0;
            const page = await mountFailed({
                'PUT /connections/mail-work/config': () => {
                    saves += 1;

                    if (saves === 1) {
                        throw new ApiError(409, 'conflict', 'The stored secrets of the connection "mail-work" cannot be read: set SMTP password too, or reset the connection.');
                    }

                    return view({ revision: 4, applying: true });
                },
            });

            page.form.button('Replace')!.click();
            await flush();
            page.form.type(page.form.input('password')!, 'again');
            await page.form.submit();

            expect(byId(page.form.root, 'connection-form-failure')?.textContent).toContain('set SMTP password too');
            expect(page.form.input('password')?.value).toBe('again');

            await page.form.submit();

            expect(page.form.calls.at(-1)?.body).toMatchObject({ secrets: { set: { password: 'again' } } });
            expect(byId(page.form.root, 'connection-repair')).toBeNull();
            expect(byId(page.form.root, 'connection-notice')?.textContent).toContain('The change is being applied.');
        });
    });

    it('reports a field issue at its field and keeps a typed secret for another try', async () => {
        const unset = withField(view(), 'password', { source: { kind: 'unset' }, set: false });
        const form = await mount({
            current: unset,
            routes: {
                'PUT /connections/mail-work/config': () => {
                    throw new ApiError(400, 'validation_error', 'Invalid input', undefined, [
                        {
                            type: 'item', 
                            code: 'value_invalid', 
                            path: ['settings', 'host'], 
                            message: 'is required',
                        },
                    ]);
                },
            },
        });

        form.type(form.input('password')!, 'hunter2');
        await form.submit();

        // the server's own wording, not the catalog's generic text for its value_invalid code
        expect(form.message('host')).toBe('is required');
        expect(form.root.querySelector('[data-testid="connection-form-failure"]')).toBeNull();
        expect(form.input('password')?.value).toBe('hunter2');

        // editing the field drops the server's issue there
        form.type(form.input('host')!, 'imap.fixed');
        await flush();

        expect(form.message('host')).toBeUndefined();
    });

    it('checks the fields before sending: a required one empty and a number that is none', async () => {
        const put = vi.fn(() => view());
        const form = await mount({ routes: { 'PUT /connections/mail-work/config': put } });

        form.type(form.input('host')!, '  ');
        form.type(form.input('port')!, 'many');
        await form.submit();

        expect(put).not.toHaveBeenCalled();
        expect(form.message('host')).toBe('The value is required');
        expect(form.message('port')).toBe('The value must be numeric');
        expect(form.field('port').querySelector('input')!.classList).toContain('is-invalid');

        form.type(form.input('host')!, 'imap.example.com');
        form.type(form.input('port')!, '993');
        await form.submit();

        expect(put).toHaveBeenCalledOnce();
        expect(form.message('host')).toBeUndefined();
    });

    it.each([
        ['1e400', '1e400'],
        ['Infinity', 'Infinity'],
        ['-Infinity', '-Infinity'],
        ['0x10', '0x10'],
        ['1e3', '1e3'],
        ['400 nines', '9'.repeat(400)],
    ])('refuses %s in a number field before sending', async (_label, draft) => {
        const put = vi.fn(() => view());
        const form = await mount({ routes: { 'PUT /connections/mail-work/config': put } });

        form.type(form.input('port')!, draft);
        await form.submit();

        expect(put).not.toHaveBeenCalled();
        expect(form.message('port')).toBe('The value must be numeric');
    });

    it('sends a plain decimal number', async () => {
        const bodies: unknown[] = [];
        const form = await mount({
            routes: {
                'PUT /connections/mail-work/config': (body) => {
                    bodies.push(body);

                    return view();
                },
            },
        });

        form.type(form.input('port')!, ' -1.5 ');
        await form.submit();

        expect(bodies).toEqual([{
            settings: expect.objectContaining({ port: -1.5 }), 
            revision: 3, 
            generation: 'gen-1', 
        }]);
    });

    it('needs an account id and a required secret while adding', async () => {
        const post = vi.fn(() => ({ name: 'mail-work', ...view() }));
        const form = await mount({ name: undefined, routes: { 'POST /connection-types/mail/connections': post } });

        form.type(form.input('host')!, 'imap.example.com');
        await form.submit();

        expect(post).not.toHaveBeenCalled();
        expect(form.message('account')).toBe('The value is required');
        expect(form.message('password')).toBe('The value is required');
        expect(form.emitted.created).toEqual([]);
    });

    it('needs a field another one decides only while that one holds the value', async () => {
        const post = vi.fn(() => ({ name: 'mail-work', ...view() }));
        const fields = TYPE.fields.map((field) => (field.key === 'password' ?
            {
                ...field,
                required: false,
                requiredWhen: { field: 'user', in: ['keyed'] },
            } :
            field));
        const form = await mount({
            name: undefined,
            type: { ...TYPE, fields },
            routes: { 'POST /connection-types/mail/connections': post },
        });
        const isMarked = () => form.field('password').querySelector('label')!.textContent!.includes('*');

        form.type(form.input('account')!, 'work');
        form.type(form.input('host')!, 'imap.example.com');
        expect(isMarked()).toBe(false);

        form.type(form.input('user')!, 'keyed');
        await flush();
        expect(isMarked()).toBe(true);
        expect(form.input('password')!.getAttribute('aria-required')).toBe('true');
        await form.submit();
        expect(post).not.toHaveBeenCalled();
        expect(form.message('password')).toBe('The value is required');

        form.type(form.input('user')!, 'open');
        await flush();
        expect(isMarked()).toBe(false);
        await form.submit();
        expect(post).toHaveBeenCalledOnce();
    });

    it('labels every control by its field', async () => {
        const form = await mount({ name: undefined });

        const labelled = (key: string) => document.getElementById(form.field(key).querySelector('label')!.getAttribute('for')!);

        for (const key of ['account', 'host', 'port', 'password']) {
            expect(labelled(key)).toBe(form.input(key));
        }

        expect(labelled('security')).toBe(form.select('security'));
    });

    /** What a screen reader reads after a control's name. */
    const description = (control: Element | null) => (control?.getAttribute('aria-describedby') ?? '')
        .split(' ')
        .map((id) => document.getElementById(id))
        .flatMap((element) => (element?.querySelector('p') ? Array.from(element.children) : [element]))
        .map((element) => element?.textContent?.trim())
        .join(' ');

    it('describes every control by its hints and its message', async () => {
        const fields = TYPE.fields.map((field) => ({
            ...field,
            ...(field.key === 'security' ? { description: 'Default tls.' } : {}),
            ...(field.key === 'port' ? { description: 'Default 993.' } : {}),
            ...(field.key === 'user' ? { kind: 'list' as const, description: 'Who may write.' } : {}),
        }));
        const form = await mount({ name: undefined, type: { ...TYPE, fields } });

        expect(description(form.input('account'))).toContain('Lower-case letters, digits and dashes');
        expect(description(form.input('port'))).toBe('Default 993.');
        expect(description(form.select('security'))).toBe('Default tls.');
        expect(description(form.input('user'))).toBe('Who may write. Comma separated.');

        await form.submit();

        expect(description(form.input('account'))).toMatch(/^The value is required Lower-case/);
    });

    it('labels a field without a control with plain text', async () => {
        const form = await mount({ current: withField(view(), 'user', { source: { kind: 'env', variable: 'MAIL_WORK_USER' } }) });

        for (const [key, text] of [['user', 'User'], ['password', 'Password *']] as const) {
            expect(form.field(key).querySelector('label')).toBeNull();
            expect(form.field(key).querySelector('span.ch-field-label')?.textContent).toBe(text);
        }

        // Replace brings the password's control back, and its label with it
        form.button('Replace')!.click();
        await flush();

        expect(form.field('password').querySelector('label')?.getAttribute('for')).toBe(form.input('password')!.id);
    });

    it('chooses an option of a select and sends it', async () => {
        const put = vi.fn(() => view());
        const form = await mount({ routes: { 'PUT /connections/mail-work/config': put } });
        const trigger = form.select('security')!;

        trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        await flush();

        const option = Array.from(document.querySelectorAll<HTMLElement>('[role="option"]')).find((entry) => entry.textContent?.includes('tls'));

        expect(option).toBeDefined();
        option!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        await flush();

        expect(trigger.textContent).toContain('tls');

        await form.submit();

        expect(put.mock.calls[0]![0 as never]).toMatchObject({ settings: { security: 'tls' } });
    });

    describe('a save made from an older state', () => {
        const changed = () => {
            throw new ApiError(409, 'connection_changed', 'The connection "mail-work" changed; load it again and retry.');
        };

        it('sends the revision and generation of the view it was made from', async () => {
            const put = vi.fn(() => view({ revision: 4 }));
            const form = await mount({ routes: { 'PUT /connections/mail-work/config': put } });

            await form.submit();
            expect(put.mock.calls[0]![0 as never]).toMatchObject({ revision: 3, generation: 'gen-1' });

            // the next save sends what the last answer said
            await form.submit();
            expect(put.mock.calls[1]![0 as never]).toMatchObject({ revision: 4, generation: 'gen-1' });
        });

        it('sends revision 0 and no generation for a connection without a row', async () => {
            const empty = view({ revision: 0 });

            delete empty.generation;

            const put = vi.fn(() => view());
            const form = await mount({ current: empty, routes: { 'PUT /connections/mail-work/config': put } });

            await form.submit();

            expect(put.mock.calls[0]![0 as never]).toMatchObject({ revision: 0 });
            expect(put.mock.calls[0]![0 as never]).not.toHaveProperty('generation');
        });

        it('keeps the typed values, says the connection changed and disables Save until reloaded', async () => {
            const form = await mount({ routes: { 'PUT /connections/mail-work/config': changed } });

            form.type(form.input('host')!, 'imap.mine');
            await form.submit();

            expect(form.root.textContent).toContain('This connection changed since you opened it.');
            expect(form.input('host')?.value).toBe('imap.mine');
            expect(form.button('Save')?.disabled).toBe(true);
            expect(form.button('Reload values')).toBeDefined();
        });

        it('Reload values fetches the stored config, drops the edits and enables Save again', async () => {
            let current = view();
            const form = await mount({
                routes: {
                    'GET /connections/mail-work/config': () => current,
                    'PUT /connections/mail-work/config': changed,
                },
            });

            form.type(form.input('host')!, 'imap.mine');
            await form.submit();
            current = view({ settings: { host: 'imap.theirs', port: 993 }, revision: 5 });
            form.button('Reload values')!.click();
            await flush();

            expect(form.input('host')?.value).toBe('imap.theirs');
            expect(form.root.textContent).not.toContain('This connection changed since you opened it.');
            expect(form.button('Save')?.disabled).toBe(false);
        });

        it('a stale clear of a secret shows the same notice', async () => {
            const form = await mount({ current: view({ deletable: true }), routes: { 'PUT /connections/mail-work/config': changed } });

            form.button('Clear')!.click();
            await flush();
            form.button('Clear secret')!.click();
            await flush();

            expect(form.root.textContent).toContain('This connection changed since you opened it.');
            expect(form.root.querySelector('[role="alertdialog"]')).toBeNull();
        });

        it('adding an account shows a connection_changed refusal as a message, never the reload notice', async () => {
            const form = await mount({ name: undefined, routes: { 'POST /connection-types/mail/connections': changed } });

            form.type(form.input('account')!, 'work');
            form.type(form.input('host')!, 'imap.example.com');
            form.type(form.input('password')!, 'hunter2');
            await form.submit();

            expect(form.root.textContent).toContain('changed; load it again and retry.');
            expect(form.root.textContent).not.toContain('This connection changed since you opened it.');
            expect(form.button('Save')?.disabled).toBe(false);
        });

        it('a clear whose answer holds another save keeps the unsaved edits and asks for a reload', async () => {
            const put = vi.fn((body: unknown) => {
                // the clear committed revision 4; another tab saved revision 5 before the answer was read
                if (isObject(body) && isObject(body.secrets)) {
                    return withField(view({ settings: { host: 'imap.theirs', port: 993 }, revision: 5 }), 'password', { source: { kind: 'unset' }, set: false });
                }

                return view();
            });
            const form = await mount({ current: view({ deletable: true }), routes: { 'PUT /connections/mail-work/config': put } });

            form.type(form.input('host')!, 'imap.mine');
            form.button('Clear')!.click();
            await flush();
            form.button('Clear secret')!.click();
            await flush();

            expect(form.input('host')?.value).toBe('imap.mine');
            expect(form.root.textContent).toContain('This connection changed since you opened it.');
            expect(form.button('Save')?.disabled).toBe(true);
            await form.submit();
            expect(put).toHaveBeenCalledTimes(1);
        });

        it('a clear answered with exactly its own write lets the next save send the new revision', async () => {
            const put = vi.fn((body: unknown) => (isObject(body) && isObject(body.secrets) ?
                withField(view({ revision: 4, deletable: true }), 'password', { source: { kind: 'unset' }, set: false }) :
                view({ revision: 5 })));
            const form = await mount({ current: view({ deletable: true }), routes: { 'PUT /connections/mail-work/config': put } });

            form.type(form.input('host')!, 'imap.mine');
            form.button('Clear')!.click();
            await flush();
            form.button('Clear secret')!.click();
            await flush();

            expect(form.root.textContent).not.toContain('This connection changed since you opened it.');
            form.type(form.input('password')!, 'new-secret');
            await form.submit();
            expect(put.mock.calls[1]![0 as never]).toMatchObject({
                settings: { host: 'imap.mine' }, 
                revision: 4, 
                generation: 'gen-1', 
            });
        });

        it('another 409 shows its message and no reload', async () => {
            const form = await mount({
                routes: {
                    'PUT /connections/mail-work/config': () => {
                        throw new ApiError(409, 'conflict', 'An account with the same identity already exists.');
                    },
                },
            });

            await form.submit();

            expect(form.root.textContent).toContain('An account with the same identity already exists.');
            expect(form.root.textContent).not.toContain('This connection changed since you opened it.');
            expect(form.button('Reload values')).toBeUndefined();
        });
    });

    it('reports a refused save at the form', async () => {
        const form = await mount({
            routes: {
                'PUT /connections/mail-work/config': () => {
                    throw new ApiError(409, 'conflict', 'ENCRYPTION_KEYS is not set');
                },
            },
        });

        await form.submit();

        expect(form.root.textContent).toContain('ENCRYPTION_KEYS is not set');
    });

    it('offers delete only when deletable', async () => {
        const fixed = await mount({ current: view({ deletable: false }) });

        expect(fixed.button('Delete')).toBeUndefined();
        fixed.root.remove();
        mounted?.unmount();
        mounted = undefined;

        const stored = await mount({ current: view({ deletable: true }) });

        expect(stored.button('Delete')).toBeDefined();
    });

    it('confirms a delete in the page, never with a browser dialog', async () => {
        const confirm = vi.fn();

        vi.stubGlobal('confirm', confirm);

        const remove = vi.fn(() => ({ restartRequired: true }));
        const form = await mount({
            current: view({ deletable: true }),
            routes: { 'DELETE /connections/mail-work': remove },
        });

        form.button('Delete')!.click();
        await flush();

        expect(remove).not.toHaveBeenCalled();
        expect(form.root.querySelector('[role="alertdialog"]')?.textContent).toContain('work');

        form.button('Keep account')!.click();
        await flush();

        expect(form.root.querySelector('[role="alertdialog"]')).toBeNull();

        form.button('Delete')!.click();
        await flush();
        form.button('Delete account')!.click();
        await flush();

        expect(remove).toHaveBeenCalledOnce();
        expect(form.emitted.deleted).toEqual([{ name: 'mail-work', restartRequired: true }]);
        expect(confirm).not.toHaveBeenCalled();
    });

    it('shows why a delete was refused', async () => {
        const form = await mount({
            current: view({ deletable: true }),
            routes: {
                'DELETE /connections/mail-work': () => {
                    throw new ApiError(409, 'conflict', 'The connection is held.');
                },
            },
        });

        form.button('Delete')!.click();
        await flush();
        form.button('Delete account')!.click();
        await flush();

        expect(form.root.textContent).toContain('The connection is held.');
        expect(form.emitted.deleted).toEqual([]);
    });

    it('clears a secret after a confirmation in the page, leaving unsaved edits alone', async () => {
        const confirm = vi.fn();

        vi.stubGlobal('confirm', confirm);

        const put = vi.fn(() => withField(view({
            restartRequired: true, 
            deletable: true, 
            revision: 4, 
        }), 'password', { source: { kind: 'unset' }, set: false }));
        const form = await mount({
            current: view({ deletable: true }),
            routes: { 'PUT /connections/mail-work/config': put },
        });

        form.type(form.input('host')!, 'imap.unsaved');
        form.button('Clear')!.click();
        await flush();

        expect(put).not.toHaveBeenCalled();
        expect(form.root.querySelector('[role="alertdialog"]')?.textContent).not.toContain('next start');

        form.button('Clear secret')!.click();
        await flush();

        expect(put.mock.calls[0]![0 as never]).toEqual({
            secrets: { clear: ['password'] }, 
            revision: 3, 
            generation: 'gen-1', 
        });
        expect(form.input('password')?.value).toBe('');
        expect(form.input('host')?.value).toBe('imap.unsaved');
        expect(form.root.textContent).toContain('Saved. Restart the app to apply.');
        expect(form.root.textContent).not.toContain('This connection changed since you opened it.');
        expect(confirm).not.toHaveBeenCalled();
    });

    it('warns that clearing a required secret of an env-declared account stops the next start', async () => {
        const form = await mount({ current: view({ deletable: false }) });

        form.button('Clear')!.click();
        await flush();

        expect(form.root.querySelector('[role="alertdialog"]')?.textContent).toContain('stops the next start until it is set again');
    });

    it('warns when another field comes from the environment', async () => {
        const form = await mount({ current: withField(view({ deletable: true }), 'user', { source: { kind: 'env', variable: 'MAIL_WORK_USER' } }) });

        form.button('Clear')!.click();
        await flush();

        expect(form.root.querySelector('[role="alertdialog"]')?.textContent).toContain('stops the next start until it is set again');
    });

    it('shows why a connection is incomplete and that nothing is configured, not a configured one', async () => {
        const incomplete = await mount({ current: view({ state: 'incomplete', missing: ['Password'] }) });

        expect(incomplete.root.querySelector('[data-testid="connection-state"]')?.textContent).toContain('Incomplete: Password missing.');

        const refused = await mount({ current: view({ state: 'incomplete', reason: 'PUBLIC_URL is required.' }) });

        expect(refused.root.querySelector('[data-testid="connection-state"]')?.textContent).toContain('PUBLIC_URL');

        const empty = await mount({ current: view({ state: 'not_configured' }) });

        expect(empty.root.querySelector('[data-testid="connection-state"]')?.textContent).toContain('Not configured');

        const fine = await mount({});

        expect(fine.root.querySelector('[data-testid="connection-state"]')).toBeNull();
    });

    describe('a field that decides where the secrets go', () => {
        const BOUND: ConnectionTypeWire = {
            ...TYPE,
            fields: TYPE.fields.map((field) => (field.key === 'host' ? { ...field, bindsSecrets: true } : field)),
        };

        it('asks for the secret again once the field changed, and sends it', async () => {
            const bodies: unknown[] = [];
            const form = await mount({
                type: BOUND,
                routes: {
                    'PUT /connections/mail-work/config': (body) => {
                        bodies.push(body);

                        return view();
                    },
                },
            });

            expect(form.input('password')).toBeNull();
            expect(form.root.querySelector('[data-testid="connection-rebind"]')).toBeNull();

            form.type(form.input('host')!, 'other.example.com');
            await flush();

            expect(form.root.querySelector('[data-testid="connection-rebind"]')?.textContent).toContain('enter Password again');

            form.type(form.input('password')!, 'typed-again');
            await form.submit();

            expect(bodies).toEqual([{
                settings: expect.objectContaining({ host: 'other.example.com' }),
                secrets: { set: { password: 'typed-again' } },
                revision: 3,
                generation: 'gen-1',
            }]);
        });

        it('never sends a secret typed into an input that closed again', async () => {
            const bodies: unknown[] = [];
            const form = await mount({
                type: BOUND,
                routes: {
                    'PUT /connections/mail-work/config': (body) => {
                        bodies.push(body);

                        return view();
                    },
                },
            });

            form.type(form.input('host')!, 'other.example.com');
            await flush();
            form.type(form.input('password')!, 'not-for-the-old-host');
            form.type(form.input('host')!, 'imap.example.com');
            await flush();

            expect(form.input('password')).toBeNull();
            expect(form.field('password').querySelector('[data-testid="secret-set"]')).not.toBeNull();

            await form.submit();

            expect(bodies).toEqual([{
                settings: expect.objectContaining({ host: 'imap.example.com' }), 
                revision: 3, 
                generation: 'gen-1', 
            }]);

            // the input opens empty again, the dropped text is gone
            form.type(form.input('host')!, 'other.example.com');
            await flush();

            expect(form.input('password')?.value).toBe('');
        });

        it('says the change cannot be made for a secret from the environment', async () => {
            const form = await mount({
                type: BOUND,
                current: withField(view(), 'password', { source: { kind: 'env', variable: 'MAIL_WORK_PASSWORD' } }),
            });

            form.type(form.input('host')!, 'other.example.com');
            await flush();

            expect(form.root.querySelector('[data-testid="connection-rebind"]')?.textContent).toContain('cannot change here');
        });

        it('warns about nothing when the field keeps its value', async () => {
            const form = await mount({ type: BOUND });

            form.type(form.input('port')!, '1993');
            await flush();

            expect(form.root.querySelector('[data-testid="connection-rebind"]')).toBeNull();
            expect(form.input('password')).toBeNull();
        });
    });

    it('shows the result of Test in the page', async () => {
        const form = await mount({ routes: { 'POST /connections/mail-work/test': () => ({ ok: false, message: 'Login refused.' }) } });

        form.button('Test')!.click();
        await flush();

        expect(form.root.querySelector('[data-testid="connection-test-result"]')?.textContent).toContain('Login refused.');
    });

    it('shows a working test, and a refused one as a failure', async () => {
        const ok = await mount({ routes: { 'POST /connections/mail-work/test': () => ({ ok: true }) } });

        ok.button('Test')!.click();
        await flush();

        expect(ok.root.querySelector('[data-testid="connection-test-result"]')?.textContent).toContain('work');
        ok.root.remove();
        mounted?.unmount();
        mounted = undefined;

        const refused = await mount({
            routes: {
                'POST /connections/mail-work/test': () => {
                    throw new ApiError(409, 'conflict', 'Save Password first.');
                },
            },
        });

        refused.button('Test')!.click();
        await flush();

        expect(refused.root.querySelector('[data-testid="connection-test-result"]')?.textContent).toContain('Save Password first.');
    });

    it('drops a test result once a secret was cleared, since it tested other values', async () => {
        const form = await mount({
            current: view({ deletable: true }),
            routes: {
                'POST /connections/mail-work/test': () => ({ ok: true }),
                'PUT /connections/mail-work/config': () => withField(view({ deletable: true, revision: 4 }), 'password', { source: { kind: 'unset' }, set: false }),
            },
        });

        form.button('Test')!.click();
        await flush();

        expect(form.root.querySelector('[data-testid="connection-test-result"]')).not.toBeNull();

        form.button('Clear')!.click();
        await flush();
        form.button('Clear secret')!.click();
        await flush();

        expect(form.root.querySelector('[data-testid="connection-test-result"]')).toBeNull();
    });

    it('offers no Test for a type without one', async () => {
        const form = await mount({ type: { ...TYPE, testable: false } });

        expect(form.button('Test')).toBeUndefined();
    });

    it('creates an account through POST with an account id', async () => {
        const post = vi.fn(() => ({ name: 'mail-work', ...view() }));
        const form = await mount({ name: undefined, routes: { 'POST /connection-types/mail/connections': post } });

        form.type(form.input('account')!, 'work');
        form.type(form.input('host')!, 'imap.example.com');
        form.type(form.input('password')!, 'hunter2');
        await form.submit();

        expect(post.mock.calls[0]![0 as never]).toEqual({
            account: 'work',
            settings: {
                host: 'imap.example.com',
                port: '',
                security: '',
                user: '',
            },
            secrets: { password: 'hunter2' },
        });
        expect(form.emitted.created).toEqual([{ name: 'mail-work', restartRequired: false }]);
        expect(form.root.innerHTML).not.toContain('hunter2');
    });

    it('offers neither Test nor Delete while adding', async () => {
        const form = await mount({ name: undefined });

        expect(form.button('Test')).toBeUndefined();
        expect(form.button('Delete')).toBeUndefined();
        expect(form.root.textContent).not.toContain('Restart the app');
    });

    it('is read-only for a session not allowed chamvi_connection_write', async () => {
        const form = await mount({ allowed: [Permission.CONNECTION_READ] });

        expect(form.input('host')?.disabled).toBe(true);
        expect(form.button('Save')).toBeUndefined();
        expect(form.button('Test')).toBeUndefined();
        expect(form.button('Replace')).toBeUndefined();
        expect(form.button('Clear')).toBeUndefined();
        expect(form.root.querySelector('[data-testid="connection-form-readonly"]')?.textContent).toContain('chamvi_connection_write');
    });

    it('shows the write controls to a session allowed chamvi_connection_write', async () => {
        const form = await mount({ allowed: [Permission.CONNECTION_WRITE] });

        expect(form.input('host')?.disabled).toBe(false);
        expect(form.button('Save')).toBeDefined();
        expect(form.button('Test')).toBeDefined();
        expect(form.root.querySelector('[data-testid="connection-form-readonly"]')).toBeNull();
    });

    it('offers no Save for a connection set in code, Test stays', async () => {
        const form = await mount({ current: view({ editable: false }) });

        expect(form.button('Save')).toBeUndefined();
        expect(form.button('Test')).toBeDefined();
    });

    it('keeps the newlines of a multi-line secret, in a textarea, and clears it after save', async () => {
        const pem = '-----BEGIN KEY-----\nline\n-----END KEY-----\n';
        const type: ConnectionTypeWire = {
            ...TYPE,
            fields: TYPE.fields.map((field) => (field.key === 'password' ? { ...field, multiline: true } : field)),
        };
        const unset = withField(view(), 'password', { source: { kind: 'unset' }, set: false });
        const put = vi.fn(() => withField(unset, 'password', { source: { kind: 'store' }, set: true }));
        const form = await mount({
            type,
            current: unset,
            routes: { 'PUT /connections/mail-work/config': put },
        });
        const area = form.root.querySelector<HTMLTextAreaElement>('[data-field="password"] textarea')!;

        expect(form.root.querySelector('[data-field="password"] input')).toBeNull();

        form.type(area as unknown as HTMLInputElement, pem);

        // the typed secret never reaches the markup (vuecs renders an empty value attribute)
        expect(area.getAttribute('value') ?? '').not.toContain('line');
        expect(form.root.innerHTML).not.toContain('BEGIN KEY');

        await form.submit();

        expect(put.mock.calls[0]![0 as never]).toMatchObject({ secrets: { set: { password: pem } } });
        expect(form.root.querySelector('[data-field="password"] textarea')).toBeNull();

        form.button('Replace')!.click();
        await flush();

        expect(form.root.querySelector<HTMLTextAreaElement>('[data-field="password"] textarea')!.value).toBe('');
    });

    it('renders a multi-line string as a textarea and sends it unchanged', async () => {
        const type: ConnectionTypeWire = {
            ...TYPE,
            fields: [{
                key: 'host',
                label: 'Notes',
                kind: 'string',
                multiline: true,
            }],
        };
        const current = view({ settings: { host: 'a\nb' }, fields: [{ key: 'host', source: { kind: 'store' } }] });
        const put = vi.fn(() => current);
        const form = await mount({
            type,
            current,
            routes: { 'PUT /connections/mail-work/config': put },
        });
        const area = form.root.querySelector<HTMLTextAreaElement>('[data-field="host"] textarea')!;

        expect(area.value).toBe('a\nb');

        await form.submit();

        expect(put.mock.calls[0]![0 as never]).toEqual({
            settings: { host: 'a\nb' }, 
            revision: 3, 
            generation: 'gen-1', 
        });
    });

    it('shows the issues of a clear that failed', async () => {
        const form = await mount({
            routes: {
                'PUT /connections/mail-work/config': () => {
                    throw new ApiError(400, 'validation_error', 'Invalid input', undefined, [{
                        type: 'item',
                        code: 'value_invalid',
                        path: ['secrets', 'set', 'password'],
                        message: 'is required',
                    } as never]);
                },
            },
        });

        form.button('Clear')!.click();
        await flush();
        form.button('Clear secret')!.click();
        await flush();

        expect(form.root.querySelector('[role="alertdialog"]')?.textContent).toContain('Password is required');
    });

    it('explains a connection it cannot load', async () => {
        const form = await mount({
            routes: {
                'GET /connections/mail-work/config': () => {
                    throw new ApiError(403, 'forbidden', 'Missing permission');
                },
            },
        });

        expect(form.root.textContent).toContain('chamvi_connection_read');
    });

    it('renders the intro slot above the fields', async () => {
        const form = await mount({ intro: 'Ids are numbers.' });
        const intro = form.root.querySelector('[data-testid="intro"]')!;

        expect(intro.textContent).toBe('Ids are numbers.');
        expect(intro.compareDocumentPosition(form.root.querySelector('form')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('embedded renders no heading', async () => {
        const embedded = { title: 'Access policy', unconfiguredText: 'Nobody can start a run.' };
        const current = view({ state: 'not_configured' });
        const state = (root: HTMLElement) => root.querySelector('[data-testid="connection-state"]')?.textContent?.trim();
        const page = await mount({ current });

        expect(page.root.querySelectorAll('h1')).toHaveLength(1);
        expect(page.root.querySelector('h2')).toBeNull();
        expect(state(page.root)).toBe('Not configured yet.');
        mounted?.unmount();

        // the page's heading is the panel's: the form is a section of it, and says what the missing configuration means
        const form = await mount({ current, embedded });

        expect(form.root.querySelector('h1')).toBeNull();
        expect(form.root.querySelector('h2')?.textContent?.trim()).toBe('Access policy');
        expect(state(form.root)).toBe('Nobody can start a run.');
        mounted?.unmount();

        const refused = await mount({ current: view({ state: 'incomplete', reason: 'The host is refused.' }), embedded });

        expect(state(refused.root)).toBe('Incomplete: The host is refused.');
    });

    it('emits changed when a save answered, not for the first load', async () => {
        const form = await mount({ routes: { 'PUT /connections/mail-work/config': () => view({ revision: 4, applying: true }) } });

        expect(form.emitted.changed).toBe(0);
        await form.submit();
        await flush();
        expect(form.emitted.changed).toBe(1);
    });
});
