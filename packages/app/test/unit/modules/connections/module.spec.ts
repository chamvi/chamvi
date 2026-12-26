/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { IConnectionTypeProvider } from '@chamvi/core';
import type { ConnectionSettingsView } from '@chamvi/core-kit';
import { ControllableClock } from '@chamvi/test-kit';
import type { IContainer } from 'eldin';
import type { IModule } from 'orkos';
import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';
import {
    AppToken,
    ModuleName,
    componentsModule,
    configModule,
    connectionsModule,
    createApp,
} from '@chamvi/app';
import type { IApp } from '@chamvi/app';
import { createTestConnectionConfigStore, memoryStoreModule } from '@chamvi/app/testing';
import { TOKEN, TOKENS } from '../../../utils/app.ts';
import { buildHarness } from '../../../utils/harness.ts';
import type { Harness, HarnessOptions } from '../../../utils/harness.ts';
import { createRecordingLogger } from '../../../utils/logger.ts';
import { freePort } from '../../../utils/port.ts';

const POLL_MS = 1_000;

let harnesses: Harness[] = [];
let apps: IApp[] = [];

afterEach(async () => {
    await Promise.all(harnesses.map((harness) => harness.stop()));
    await Promise.all(apps.map((app) => app.stop().catch(() => {})));
    harnesses = [];
    apps = [];
});

async function componentNames(options: HarnessOptions & { connections?: boolean } = {}): Promise<string[]> {
    const { connections, ...rest } = options;
    const clock = new ControllableClock();
    const harness = buildHarness({
        modules: [
            configModule({ clock, logger: createRecordingLogger(clock) }),
            memoryStoreModule({ connections }),
            connectionsModule(),
            componentsModule(),
        ],
        ...rest,
    });

    harnesses.push(harness);
    await harness.setup();

    return harness.container.resolveAll(AppToken.COMPONENTS).map((entry) => entry.name);
}

describe('connectionsModule', () => {
    it('contributes connections-watcher in start mode with a connection service', async () => {
        expect(connectionsModule().name).toBe(ModuleName.CONNECTIONS);
        expect(await componentNames()).toContain('connections-watcher');
    });

    it.each([
        ['a check', { check: true }],
        ['a job', { mode: 'job' as const }],
        ['migrate mode', { mode: 'migrate' as const, env: { DATABASE_URL: 'postgres://chamvi@127.0.0.1:1/chamvi' } }],
        ['a store without connections', { connections: false }],
    ])('contributes nothing in %s', async (_, options) => {
        expect(await componentNames(options)).not.toContain('connections-watcher');
    });

    it('tells the settings view of a change its watcher gave up: a restart is asked for until the next save', async () => {
        const clock = new ControllableClock();
        const port = await freePort();
        let container: IContainer | undefined;
        const fake: IModule = {
            name: 'test:fake',
            dependencies: [ModuleName.STORE],
            async setup(target) {
                container = target;
                target.registerMany(AppToken.CONNECTION_TYPES, {
                    useValue: {
                        definition: {
                            type: 'fake',
                            label: 'Fake',
                            multiple: true,
                            fields: [],
                        },
                        creatable: () => true,
                        connections: () => [],
                        // resolves without loading anything
                        reload: async () => {},
                    },
                });
            },
        };
        const app = createApp({ agents: [], modules: [configModule({ clock, logger: createRecordingLogger(clock) }), fake] });

        apps.push(app);
        await app.start({
            env: {
                HOST: '127.0.0.1',
                PORT: String(port),
                TOKENS,
                ENCRYPTION_KEYS: `k1:${Buffer.alloc(32, 7).toString('base64')}`,
                CONNECTIONS_POLL_MS: String(POLL_MS),
                CLOSE_TIMEOUT_MS: '0',
            },
        });

        const configs = createTestConnectionConfigStore(container!);
        const poll = async () => {
            clock.advance(POLL_MS);
            await container!.resolve(AppToken.COMPONENT_LIST).find((entry) => entry.name === 'connections-watcher')!.component.settled!();
        };
        const view = async () => {
            const response = await fetch(`http://127.0.0.1:${port}/connections/fake-a/config`, { headers: { authorization: `Bearer ${TOKEN}` } });

            expect(response.status).toBe(200);

            return await response.json() as ConnectionSettingsView;
        };

        await configs.create('fake-a', 'fake', { settings: {} });
        expect(await view()).toMatchObject({ applying: true, restartRequired: false });
        await poll();
        await poll();

        const abandoned = await view();

        expect(abandoned.restartRequired).toBe(true);
        expect(abandoned).not.toHaveProperty('applying');

        await configs.update('fake-a', { settings: { any: 'x' } });
        expect(await view()).toMatchObject({ applying: true, restartRequired: false });
    });

    it('polls every CONNECTIONS_POLL_MS and stops the watcher before the engine drains its channels', async () => {
        const events: string[] = [];
        const clock = new ControllableClock();
        const entered = Promise.withResolvers<void>();
        const provider: IConnectionTypeProvider = {
            definition: {
                type: 'fake',
                label: 'Fake',
                multiple: true,
                fields: [],
            },
            creatable: () => true,
            connections: () => [],
            reload: (signal) => new Promise((resolve) => {
                signal.addEventListener('abort', () => {
                    events.push('watcher stopped');
                    resolve();
                });
                entered.resolve();
            }),
        };
        let save = async (): Promise<unknown> => undefined;
        const fake: IModule = {
            name: 'test:fake',
            dependencies: [ModuleName.STORE],
            async setup(container) {
                container.registerMany(AppToken.CONNECTION_TYPES, { useValue: provider });
                container.registerMany(AppToken.CHANNELS, {
                    useValue: {
                        name: 'recorder',
                        start: async () => {},
                        stop: async () => {
                            events.push('channel stopped');
                        },
                    },
                });
                save = () => createTestConnectionConfigStore(container).create('fake-a', 'fake', {});
            },
        };
        const app = createApp({
            agents: [],
            modules: [configModule({ clock, logger: createRecordingLogger(clock) }), fake],
        });

        apps.push(app);
        await app.start({
            env: {
                HOST: '127.0.0.1',
                PORT: String(await freePort()),
                TOKENS,
                ENCRYPTION_KEYS: `k1:${Buffer.alloc(32, 7).toString('base64')}`,
                CONNECTIONS_POLL_MS: String(POLL_MS),
                CLOSE_TIMEOUT_MS: '0',
            },
        });
        await save();
        clock.advance(POLL_MS);
        await entered.promise;
        expect(events).toEqual([]);
        await app.stop();

        expect(events).toEqual(['watcher stopped', 'channel stopped']);
    });
});
