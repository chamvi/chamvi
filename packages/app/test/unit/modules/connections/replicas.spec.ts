/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { randomBytes } from 'node:crypto';
import { createKeyring } from '@chamvi/core';
import type { ConnectionValues } from '@chamvi/core';
import { MemoryRegistry } from '@chamvi/store-memory';
import { ControllableClock } from '@chamvi/test-kit';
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
    loadConnectionAccounts,
    storeModule,
} from '@chamvi/app';
import type { Env, IModule } from '@chamvi/app';
import { createTestConnectionConfigStore, memoryStoreModule } from '@chamvi/app/testing';
import { createTestDatabaseUrl, describePostgres } from '../../../utils/database.ts';
import { createHarness } from '../../../utils/harness.ts';
import type { Harness } from '../../../utils/harness.ts';
import { createRecordingLogger } from '../../../utils/logger.ts';

const POLL_MS = 1_000;
const keyring = createKeyring([{ id: 'k1', key: randomBytes(32) }]);

const harnesses: Harness[] = [];

afterEach(async () => {
    for (const harness of harnesses.splice(0)) {
        await harness.stop();
    }
});

type Account = { id: string; values: ConnectionValues };

/** One replica of an app whose module loads and reloads the stored accounts of a type. */
async function startReplica(store: IModule, env: Env) {
    const clock = new ControllableClock();
    const applied: Account[][] = [];
    const harness = await createHarness({
        env: { CONNECTIONS_POLL_MS: String(POLL_MS), ...env },
        keyring,
        modules: [
            configModule({ clock, logger: createRecordingLogger(clock) }),
            store,
            connectionsModule(),
            componentsModule(),
            {
                name: 'test:fake',
                dependencies: [ModuleName.CONFIG, ModuleName.STORE],
                async setup(container) {
                    await loadConnectionAccounts<never, Account>(container, {
                        definition: {
                            type: 'fake',
                            label: 'Fake',
                            multiple: true,
                            fields: [
                                {
                                    key: 'host',
                                    label: 'Host',
                                    kind: 'string',
                                    required: true,
                                },
                                {
                                    key: 'password',
                                    label: 'Password',
                                    kind: 'secret',
                                    required: true,
                                },
                            ],
                        },
                        variable: 'FAKE_ACCOUNTS',
                        declared: [],
                        pinned: false,
                        env,
                        idOf: () => '',
                        preset: () => ({}),
                        account: ({ id, values }) => ({ id, values }),
                        apply: async (accounts) => {
                            applied.push(accounts);
                        },
                    });
                },
            },
        ],
    });

    harnesses.push(harness);

    return {
        applied,
        configs: createTestConnectionConfigStore(harness.container),
        listed: () => harness.container.resolveAll(AppToken.CONNECTION_TYPES)[0]!.connections(),
        async poll() {
            const watcher = harness.container.resolve(AppToken.COMPONENT_LIST).find((entry) => entry.name === 'connections-watcher')!;

            clock.advance(POLL_MS);
            await watcher.component.settled?.();
        },
    };
}

type Replica = Awaited<ReturnType<typeof startReplica>>;

async function expectSaveApplied(first: Replica, second: Replica): Promise<void> {
    await first.configs.create('fake-a', 'fake', { settings: { host: 'one' }, secrets: { set: { password: 's1' } } });
    await second.poll();
    expect(second.applied).toEqual([[{ id: 'a', values: { host: 'one', password: 's1' } }]]);

    await first.configs.update('fake-a', { settings: { host: 'two' }, secrets: { set: { password: 's2' } } });
    await second.poll();

    const updated = [[{ id: 'a', values: { host: 'two', password: 's2' } }]];
    const view = await first.configs.describe('fake-a');

    expect(second.applied.slice(1)).toEqual(updated);
    expect(second.listed()).toMatchObject([{ loadedRevision: view!.revision, loadedGeneration: view!.generation }]);

    // and it is loaded: a later poll applies nothing again
    await second.poll();
    expect(second.applied.slice(1)).toEqual(updated);

    await first.configs.delete('fake-a', 'test');
    await second.poll();
    expect(second.applied.at(-1)).toEqual([]);
    expect(second.listed()).toEqual([]);

    // the replica that saved applies its own changes by the same poll
    await first.configs.create('fake-b', 'fake', { settings: { host: 'three' }, secrets: { set: { password: 's3' } } });
    await first.poll();
    expect(first.applied).toEqual([[{ id: 'b', values: { host: 'three', password: 's3' } }]]);
}

const TITLE = 'a save through one replica\'s config store applies on a second replica sharing the store within one poll';

describe('two replicas on one memory store', () => {
    it(TITLE, async () => {
        const registry = new MemoryRegistry();

        await expectSaveApplied(
            await startReplica(memoryStoreModule({ registry }), {}),
            await startReplica(memoryStoreModule({ registry }), {}),
        );
    });
});

describePostgres('two replicas on one Postgres database', () => {
    it(TITLE, async () => {
        const env = { DATABASE_URL: await createTestDatabaseUrl() };

        await expectSaveApplied(await startReplica(storeModule(), env), await startReplica(storeModule(), env));
    });
});
