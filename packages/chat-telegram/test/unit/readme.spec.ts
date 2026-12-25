/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import type { IApp } from '@chamvi/app';
import { mockModel, textModel } from '@chamvi/test-kit';
import { createTelegramApp } from '../fixtures/readme-example.ts';
import {
    OTHER_USER,
    SENTINEL_TOKEN,
    USER,
    createFakeBotApi,
    createMemoryState,
    telegramMessage,
    telegramUpdate,
} from '../utils/telegram.ts';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

const TOKENS = JSON.stringify([{
    value: 'a-static-token-of-length',
    id: 'ops',
    permissions: '*',
}]);

const apps: IApp[] = [];

afterEach(async () => {
    vi.unstubAllEnvs();
    await Promise.all(apps.map((app) => app.stop().catch(() => undefined)));
    apps.length = 0;
});

function stubEnv() {
    vi.stubEnv('TELEGRAM_TOKEN', SENTINEL_TOKEN);
    vi.stubEnv('TELEGRAM_USERS', String(USER));
    vi.stubEnv('APP_URL', 'https://chamvi.example');
}

function freePort(): Promise<number> {
    return new Promise((resolve, reject) => {
        const server = createServer();

        server.once('error', reject);
        server.listen(0, '127.0.0.1', () => {
            const address = server.address();
            const port = typeof address === 'object' && address ? address.port : 0;

            server.close(() => resolve(port));
        });
    });
}

describe('README example', () => {
    it('is the code of test/fixtures/readme-example.ts', () => {
        const readme = read('../../README.md');
        const blocks = readme.matchAll(/```typescript\n([\s\S]*?)```/g).map((m) => m[1]).toArray();

        expect(blocks).toContain(read('../fixtures/readme-example.ts'));
    });

    it('imports only the public entries and never a test helper', () => {
        const imports = read('../fixtures/readme-example.ts').matchAll(/from '([^']+)'/g).map((m) => m[1]).toArray();

        expect(imports.sort()).toEqual([
            '@chamvi/app',
            '@chamvi/app',
            '@chamvi/chat-telegram',
            '@chamvi/chat-telegram',
            '@chamvi/chat/module',
            'ai',
            'zod',
        ]);
    });

    it('calls nothing before the app starts, not even under start --check', async () => {
        stubEnv();

        const fake = createFakeBotApi();
        const stateCalls: string[] = [];
        const app = createTelegramApp(textModel(), { state: createMemoryState(stateCalls), fetch: fake.fetch });

        apps.push(app);

        await expect(app.check({
            env: {
                TOKENS,
                PORT: '4997',
                LOG_LEVEL: 'error',
            },
        })).resolves.toEqual({ issues: [] });

        expect(fake.calls).toEqual([]);
        expect(stateCalls).toEqual([]);
    });

    it('answers an allowed user in the same chat and ignores a stranger', async () => {
        stubEnv();

        const fake = createFakeBotApi();
        const skipped = Promise.withResolvers<void>();
        const sent = Promise.withResolvers<void>();
        const app = createTelegramApp(mockModel([
            {
                parts: [{
                    type: 'tool-call',
                    toolName: 'reply',
                    input: { text: 'Hello Ada.' },
                }],
            },
            { parts: [{ type: 'text', text: 'done' }] },
        ]), {
            state: createMemoryState(),
            fetch: (async (input: string, init?: RequestInit) => {
                const response = await fake.fetch(input, init);

                const isSkipped = fake.calls.some((call) => call.payload.offset === -1);

                if (isSkipped) {
                    skipped.resolve();
                }

                if (fake.sent.length > 0) {
                    sent.resolve();
                }

                return response;
            }) as typeof fetch,
        });

        apps.push(app);

        const port = await freePort();

        await app.start({
            env: {
                HOST: '127.0.0.1',
                PORT: String(port),
                TOKENS,
                LOG_LEVEL: 'error',
            },
        });
        // past the first start, which skips what was sent before it
        await skipped.promise;
        fake.deliver(
            telegramUpdate(1, telegramMessage({
                chat: { id: OTHER_USER, type: 'private' },
                from: {
                    id: OTHER_USER,
                    is_bot: false,
                    first_name: 'Eve',
                },
            })),
            telegramUpdate(2, telegramMessage({ message_id: 2 })),
        );
        await sent.promise;
        await app.stop();

        expect(fake.sent).toEqual([{
            chat_id: USER,
            text: 'Hello Ada.',
            link_preview_options: { is_disabled: true },
        }]);
    });

    it('needs the bot settings and the app URL', () => {
        stubEnv();
        vi.stubEnv('TELEGRAM_USERS', '');

        expect(() => createTelegramApp(textModel(), { state: createMemoryState() })).toThrow('TELEGRAM_USERS');
    });
});
