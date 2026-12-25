/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

// @vitest-environment happy-dom

import { request as httpRequest } from 'node:http';
import type { ClientRequest } from 'node:http';
import {
    afterEach,
    describe,
    expect,
    inject,
    it,
} from 'vitest';
import { createApp, shallowRef } from 'vue';
import type { App } from 'vue';
import { Client } from '@chamvi/http-kit';
import { APP_CONTEXT, installVuecs } from '@chamvi/ui-kit';
import type { AppContext } from '@chamvi/ui-kit';
import Page from '../../app/App.vue';
import { MODULE_TOKEN } from '../utils/constants.ts';

let mounted: App | undefined;
/** The page's requests still waiting for an answer. */
let pending = 0;
/** The event streams the page holds open. */
const streams = new Set<ClientRequest>();

/** One request to the app `test/utils/server.ts` started, over node:http (happy-dom's fetch would apply the page's CORS rules). */
function call(method: string, path: string, body?: string): Promise<Response> {
    return new Promise((resolve, reject) => {
        const request = httpRequest({
            host: '127.0.0.1',
            port: inject('modulePort'),
            path,
            method,
            headers: {
                authorization: `Bearer ${MODULE_TOKEN}`,
                ...(body !== undefined && { 'content-type': 'application/json' }),
            },
        }, (response) => {
            // the live status: it ends with the page, so only its head is an answer
            if (response.headers['content-type']?.startsWith('text/event-stream')) {
                streams.add(request);
                resolve(new Response(new ReadableStream({
                    start(controller) {
                        response.on('data', (chunk: Buffer) => controller.enqueue(new Uint8Array(chunk)));
                    },
                }), { headers: { 'content-type': 'text/event-stream' } }));

                return;
            }

            const chunks: Buffer[] = [];

            response.on('data', (chunk: Buffer) => {
                chunks.push(chunk);
            });
            response.on('end', () => {
                resolve(new Response(Buffer.concat(chunks).toString('utf8'), {
                    status: response.statusCode,
                    headers: { 'content-type': String(response.headers['content-type'] ?? 'application/json') },
                }));
            });
        });

        request.on('error', reject);
        request.end(body);
    });
}

afterEach(() => {
    mounted?.unmount();
    mounted = undefined;

    for (const stream of streams) {
        stream.destroy();
    }

    streams.clear();
    document.body.innerHTML = '';
});

/**
 * The text of every text node under `root`, whitespace collapsed, one per
 * line, then `[attribute=value]` for each aria-label, title, placeholder and
 * alt: what the page says, pinned so a restyle or a catalog keeps it.
 */
function renderedText(root: HTMLElement): string {
    const attributes = ['aria-label', 'title', 'placeholder', 'alt'];
    const collapse = (value: string) => value.replace(/\s+/g, ' ').trim();
    const lines: string[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);

    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = collapse(node.textContent ?? '');

        if (text && !node.parentElement?.closest('script, style, template')) {
            lines.push(text);
        }
    }

    for (const element of Array.from(root.querySelectorAll(attributes.map((name) => `[${name}]`).join(', ')))) {
        for (const name of attributes) {
            const value = collapse(element.getAttribute(name) ?? '');

            if (value) {
                lines.push(`[${name}=${value}]`);
            }
        }
    }

    return lines.join('\n');
}

async function mount(): Promise<HTMLElement> {
    const permissions = ['chamvi_connection_read', 'chamvi_connection_write', 'chamvi_connection_create'];
    const root = document.createElement('div');

    document.body.append(root);

    const app = createApp(Page);

    installVuecs(app);

    app.provide(APP_CONTEXT, {
        config: {
            apiBase: '',
            uiBase: '/ui',
            auth: { tokens: true },
        },
        // every request of the page goes to the real app
        client: new Client({
            baseURL: '',
            transport: {
                dispatch: async (request) => {
                    pending++;

                    try {
                        return await call(
                            request.method ?? 'GET',
                            request.url,
                            typeof request.body === 'string' ? request.body : undefined,
                        );
                    } finally {
                        pending--;
                    }
                },
            },
        }),
        session: {
            principal: shallowRef({ id: 'ops', kind: 'token' }),
            permissions: shallowRef(new Set(permissions)),
            allowed: (name: string) => permissions.includes(name),
        },
    } as unknown as AppContext);
    app.mount(root);
    mounted = app;

    // the page's requests go over a real socket: wait until none is open for a while, then for the render
    for (let quiet = 0; quiet < 5;) {
        await new Promise((resolve) => {
            setTimeout(resolve, 20);
        });
        quiet = pending === 0 ? quiet + 1 : 0;
    }

    return root;
}

describe('the Telegram page text, over the real module', () => {
    it('shows the connection the module declares', async () => {
        expect(renderedText(await mount())).toMatchInlineSnapshot(`
          "chamvi
          Operate
          Agents
          Runs
          Approvals
          Schedules
          Connections
          localhost:3000
          OP
          ops
          token · 3 permissions
          Accounts
          telegram
          not configured
          telegram
          disconnected
          type
          telegram
          Bot and access
          No bot configured yet: enter the token from BotFather and the users who may start runs.
          Users and chats take numeric Telegram ids, never names: a user id is positive, a group id negative. To find them, write to the bot before its token is saved here, then call getUpdates of the Bot API: message.from.id is the user, message.chat.id the group.
          An empty user list admits nobody: a bot with a token but no users still polls, answers nobody, and the messages it gets meanwhile are lost.
          A locked field is set in the environment or in code: change it there and restart the app.
          Bot token
          *
          The value is required
          Users
          User ids that may start runs, in a private chat and in the chats.
          Comma separated.
          Chats
          Group ids (negative numbers) whose messages may start runs; empty: private chats only.
          Comma separated.
          Require mention
          Not set
          ▾
          A group message must mention the bot or reply to it. Default true.
          Save
          Test
          [aria-label=Main]
          [title=localhost:3000]
          [aria-label=Dark mode]
          [title=Dark mode]
          [aria-label=Sign out]
          [title=Sign out]
          [aria-label=Accounts]
          [title=Not configured yet.]
          [aria-label=not configured]
          [title=not configured]
          [title=Tests the saved values]"
        `);
    });

    it('says after a save that the change is being applied: Telegram takes it without a restart', async () => {
        const saved = await call('PUT', '/connections/telegram/config', JSON.stringify({
            revision: 0,
            settings: { users: ['100000001'] },
            secrets: { set: { token: '100:made-up-token-of-this-spec' } },
        }));

        expect(saved.status).toBe(200);

        const text = renderedText(await mount());

        expect(text).toContain('Saved. The change is being applied.');
        expect(text).not.toContain('Restart the app');
        expect(text).not.toContain('made-up-token');
    });
});
