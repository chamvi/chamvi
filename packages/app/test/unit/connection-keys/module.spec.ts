/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { randomBytes } from 'node:crypto';
import { MemoryRegistry } from '@chamvi/store-memory';
import type { IContainer } from 'eldin';
import type { IModule } from 'orkos';
import { describe, expect, it } from 'vitest';
import {
    AppToken,
    ModuleName,
    createApp,
    createKeyring,
    parseKeyring,
    rewrapAppConnections,
} from '@chamvi/app';
import type { IApp } from '@chamvi/app';
import { memoryStoreModule } from '@chamvi/app/testing';

const entry = (id: string) => `${id}:${randomBytes(32).toString('base64')}`;

/** A store kept in memory although DATABASE_URL is set; `seen` lists what was set up and torn down. */
function setup(overrides: Partial<IModule> = {}) {
    const seen: string[] = [];
    const base = memoryStoreModule({ registry: new MemoryRegistry() });
    const watch = (module: IModule): IModule => ({
        ...module,
        setup: async (container: IContainer) => {
            seen.push(`setup ${module.name}`);
            await module.setup(container);
        },
        teardown: async () => {
            seen.push(`teardown ${module.name}`);
        },
    });
    const app = createApp({
        modules: [
            watch({ name: 'other', setup: async () => undefined }),
            watch({ name: 'store-helper', setup: async () => undefined }),
            watch({
                ...base,
                dependencies: [ModuleName.CONFIG, 'store-helper'],
                ...overrides,
            }),
        ],
    });

    return {
        app, 
        seen, 
        base, 
    };
}

const DATABASE_URL = 'postgres://localhost/unused';

describe('rewrapAppConnections', () => {
    it('sets up the config and store modules with their dependencies only, rewraps and tears down', async () => {
        const [k1, k2] = [entry('k1'), entry('k2')];
        const { wrapped } = createKeyring(parseKeyring(k1)).createDataKey('connection:mail');
        const {
            app, 
            seen, 
            base, 
        } = setup({
            setup: async (container: IContainer) => {
                await base.setup(container);

                const repository = container.resolve(AppToken.CONNECTION_REPOSITORY);
                const now = new Date(0);

                await repository.save(repository.create({
                    id: '01890000-0000-7000-8000-000000000001',
                    name: 'mail',
                    type: 'mail',
                    keyId: wrapped.keyId,
                    wrappedKey: wrapped.wrapped,
                    settings: {},
                    configRevision: 0,
                    createdAt: now,
                    updatedAt: now,
                }));
            },
        });

        expect(await rewrapAppConnections(app, { env: { DATABASE_URL, ENCRYPTION_KEYS: `${k2},${k1}` } }))
            .toEqual([{
                name: 'mail', 
                keyId: 'k1', 
                status: 'rewrapped', 
            }]);
        expect(seen).toEqual([
            'setup store-helper',
            `setup ${ModuleName.STORE}`,
            `teardown ${ModuleName.STORE}`,
            'teardown store-helper',
        ]);
    });

    it('needs DATABASE_URL, before anything is set up', async () => {
        const { app, seen } = setup();

        await expect(rewrapAppConnections(app, { env: { ENCRYPTION_KEYS: entry('k1') } }))
            .rejects.toMatchObject({ code: 'invalid_agent_definition', message: expect.stringContaining('DATABASE_URL') });
        expect(seen).toEqual([]);
    });

    it('needs ENCRYPTION_KEYS, and tears down', async () => {
        const { app, seen } = setup();

        await expect(rewrapAppConnections(app, { env: { DATABASE_URL } }))
            .rejects.toMatchObject({ code: 'invalid_agent_definition', message: expect.stringContaining('ENCRYPTION_KEYS') });
        expect(seen).toContain(`teardown ${ModuleName.STORE}`);
    });

    it('refuses an app of another @chamvi/app copy', async () => {
        await expect(rewrapAppConnections({} as IApp, { env: { DATABASE_URL } }))
            .rejects.toMatchObject({ code: 'invalid_agent_definition' });
    });
});
