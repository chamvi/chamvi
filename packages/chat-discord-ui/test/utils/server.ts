/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import type { TestProject } from 'vitest/node';
import {
    configModule,
    createKeyring,
    createLogger,
    engineModule,
    httpModule,
    staticTokensModule,
} from '@chamvi/app';
import { createModuleHarness, memoryStoreModule } from '@chamvi/app/testing';
import type { ModuleHarness } from '@chamvi/app/testing';
import { discordModule } from '@chamvi/chat-discord/module';
import type { DiscordModuleOptions } from '@chamvi/chat-discord/module';
import { MODULE_TOKEN } from './constants.ts';

declare module 'vitest' {
    // Vitest's augmentation name is fixed by its public API.
    // eslint-disable-next-line @typescript-eslint/naming-convention
    export interface ProvidedContext {
        /** The port of the app the page specs talk to. */
        modulePort: number;
    }
}

let harness: ModuleHarness | undefined;

function freePort(): Promise<number> {
    return new Promise((resolve, reject) => {
        const server = createServer();

        server.once('error', reject);
        server.listen(0, '127.0.0.1', () => {
            const address = server.address();
            const free = typeof address === 'object' && address ? address.port : 0;

            server.close(() => resolve(free));
        });
    });
}

/**
 * A global setup: the real Discord module in an app, out of the specs'
 * happy-dom environment (the app's HTTP stack needs Node's own Response).
 * What `/connection-types`, `/connections` and the settings answer is the
 * module's; a spec reaches it on `inject('modulePort')`.
 */
export async function setup(project: TestProject): Promise<void> {
    const port = await freePort();

    harness = await createModuleHarness({
        env: {
            TOKENS: JSON.stringify([{
                value: MODULE_TOKEN,
                id: 'ops',
                permissions: '*',
            }]),
            HOST: '127.0.0.1',
            PORT: String(port),
        },
        keyring: createKeyring([{ id: 'k1', key: randomBytes(32) }]),
        modules: [
            configModule({ logger: createLogger({ write: () => undefined }) }),
            memoryStoreModule(),
            staticTokensModule(),
            engineModule(),
            httpModule({
                metrics: false,
                rateLimit: false,
                openapi: false,
            }),
            discordModule({
                env: {},
                resolveInvoker: () => undefined,
                // never read: without a token the module stays idle and opens no Chat SDK instance
                state: {} as DiscordModuleOptions['state'],
            }),
        ],
    });
    project.provide('modulePort', port);
}

export async function teardown(): Promise<void> {
    await harness?.stop();
}
