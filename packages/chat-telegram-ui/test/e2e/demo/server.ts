/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { createApp, defineSimpleAgent, http } from '@chamvi/app';
import { telegramModule } from '@chamvi/chat-telegram/module';
import type { TelegramModuleOptions } from '@chamvi/chat-telegram/module';
import { chatTelegramUiModule } from '@chamvi/chat-telegram-ui/module';
import { uiModule } from '@chamvi/ui/module';
import { demoBotApi } from './bot-api.ts';
import { E2E_PORT, E2E_SUPPORT_TOKEN, E2E_TOKEN } from './constants.ts';

const env = {
    HOST: '127.0.0.1',
    PORT: String(E2E_PORT),
    PUBLIC_URL: `http://127.0.0.1:${E2E_PORT}`,
    TOKENS: JSON.stringify([{
        value: E2E_TOKEN,
        id: 'e2e',
        permissions: '*',
    }]),
    ENCRYPTION_KEYS: `e2e:${Buffer.alloc(32, 7).toString('base64')}`,
    CONNECTIONS_POLL_MS: '1000',
    // the second bot comes from the environment: locked on the page, polling from the start
    TELEGRAM_SUPPORT_TOKEN: E2E_SUPPORT_TOKEN,
    TELEGRAM_SUPPORT_USERS: '100000001',
};

/** What a bot that gets no message asks of the Chat SDK's state, in memory. */
function demoState(): TelegramModuleOptions['state'] {
    const values = new Map<string, unknown>();

    return {
        connect: async () => undefined,
        disconnect: async () => undefined,
        get: async (key: string) => values.get(key) ?? null,
        set: async (key: string, value: unknown) => {
            values.set(key, value);
        },
    } as unknown as TelegramModuleOptions['state'];
}

function demoBot(name?: string) {
    return telegramModule({
        ...(name !== undefined && { name }),
        env,
        fetch: demoBotApi,
        resolveInvoker: () => undefined,
        state: demoState(),
    });
}

const app = createApp({
    agents: [defineSimpleAgent({
        name: 'noop',
        channels: [http.on()],
        run: async () => 'ok',
    })],
    modules: [
        demoBot(),
        demoBot('support'),
        uiModule({ env }),
        chatTelegramUiModule(),
    ],
});

await app.start({ env });
