/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { randomBytes } from 'node:crypto';
import { HolderPermissionEvaluator, Permission } from '@chamvi/access';
import { createConnectionConfigStore, createKeyring } from '@chamvi/core';
import type {
    ActorContext,
    DeclaredConnection,
    IConnectionConfigService,
    IConnectionTypeProvider,
} from '@chamvi/core';
import { ControllableClock } from '@chamvi/test-kit';
import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';
import {
    AppToken,
    ENV_ENCRYPTION_KEYS,
    configModule,
    engineModule,
} from '@chamvi/app';
import type { Env, IModule } from '@chamvi/app';
import { resolveConnectionConfigReader, resolveConnectionConfigService } from '../../../src/module/helpers/index.ts';
import { buildHarness } from '../../utils/harness.ts';
import type { Harness, HarnessOptions } from '../../utils/harness.ts';
import { createRecordingLogger } from '../../utils/logger.ts';
import { createTestStore, storeModuleOf } from '../../utils/store.ts';
import type { TestStore } from '../../utils/store.ts';

const KEY = randomBytes(32);
const KEYS = `k1:${KEY.toString('base64')}`;
const PASSWORD = 'hunter2-plaintext-secret';

let harnesses: Harness[] = [];

afterEach(async () => {
    await Promise.all(harnesses.map((harness) => harness.stop()));
    harnesses = [];
});

/** A store shared with the app, as a database is between a start and a job. */
function createSeeds() {
    const clock = new ControllableClock(new Date('2026-11-09T00:00:00Z'));
    const store = createTestStore({ clock });
    const seeds = createConnectionConfigStore({
        connectionService: store.connectionService,
        lockService: store.lockService,
        clock,
        keyring: () => createKeyring([{ id: 'k1', key: KEY }]),
    });

    return {
        clock,
        store,
        seeds,
    };
}

async function boot(store: TestStore, clock: ControllableClock, options: HarnessOptions = {}): Promise<{
    service: IConnectionConfigService;
    reader: ReturnType<typeof resolveConnectionConfigReader>;
}> {
    const harness = buildHarness({
        modules: [configModule({ clock, logger: createRecordingLogger(clock) }), storeModuleOf(store)],
        ...options,
    });

    harnesses.push(harness);

    await harness.setup();

    return { service: resolveConnectionConfigService(harness.container), reader: resolveConnectionConfigReader(harness.container) };
}

/** A module contributing the `mail` type with `connections`. */
function providerModule(connections: readonly DeclaredConnection[] = []): IModule {
    return {
        name: 'provider',
        async setup(container) {
            container.registerMany(AppToken.CONNECTION_TYPES, {
                useValue: {
                    definition: {
                        type: 'mail',
                        label: 'Mail',
                        multiple: true,
                        fields: [],
                    },
                    creatable: () => true,
                    connections: () => connections,
                },
            });
        },
    };
}

/** Reads, writes and creates every connection. */
function adminOf(clock: ControllableClock): ActorContext {
    return {
        permissionEvaluator: new HolderPermissionEvaluator({
            bindings: [
                Permission.CONNECTION_READ,
                Permission.CONNECTION_WRITE,
                Permission.CONNECTION_CREATE,
            ].map((name) => ({ permission: { name } })),
        }, { now: () => new Date(clock.now()) }),
    };
}

/** An env that records which variables were read. */
function recordingEnv(values: Env): { env: Env; reads: string[] } {
    const reads: string[] = [];
    const env = new Proxy(values, {
        get(target, name, receiver) {
            if (typeof name === 'string') {
                reads.push(name);
            }

            return Reflect.get(target, name, receiver);
        },
    });

    return { env, reads };
}

describe('the app\'s connection configuration service', () => {
    it('does not read ENCRYPTION_KEYS until a secret is touched', async () => {
        const {
            store, 
            clock, 
            seeds, 
        } = createSeeds();

        await seeds.create('mail-work', 'mail', { settings: { host: 'imap.example.org' }, secrets: { set: { password: PASSWORD } } });

        const { env, reads } = recordingEnv({ [ENV_ENCRYPTION_KEYS]: KEYS });
        const { reader } = await boot(store, clock, { env });

        await expect(reader.describe('mail-work')).resolves.toMatchObject({ secretsSet: ['password'] });
        expect(reads).not.toContain(ENV_ENCRYPTION_KEYS);

        await expect(reader.read('mail-work')).resolves.toMatchObject({ values: { password: PASSWORD } });
        expect(reads).toContain(ENV_ENCRYPTION_KEYS);
    });

    it('is one instance per app, the engine\'s', async () => {
        const { store, clock } = createSeeds();
        const harness = buildHarness({
            modules: [
                configModule({ clock, logger: createRecordingLogger(clock) }),
                storeModuleOf(store),
                engineModule(),
            ],
        });

        harnesses.push(harness);
        await harness.setup();

        expect(harness.container.resolve(AppToken.ENGINE).connectionConfigService).toBe(resolveConnectionConfigService(harness.container));
    });

    it('no token or engine service hands out the store or the unchecked reads', async () => {
        const { store, clock } = createSeeds();
        const { service } = await boot(store, clock);

        expect(service).not.toHaveProperty('readStored');
        expect(service).not.toHaveProperty('describeStored');
        expect(AppToken).not.toHaveProperty('CONNECTION_CONFIG_READER');
        expect(AppToken).not.toHaveProperty('CONNECTION_CONFIGS');
        expect(AppToken).not.toHaveProperty('CONNECTION_CONFIG_SERVICE');
    });

    it('a save that needs a key without the variable is refused naming it', async () => {
        const { store, clock } = createSeeds();
        const { service, reader } = await boot(store, clock, {
            modules: [
                configModule({ clock, logger: createRecordingLogger(clock) }),
                storeModuleOf(store),
                providerModule(),
            ],
        });

        await expect(service.create('mail', {
            account: 'work',
            settings: {},
        }, adminOf(clock))).rejects.toThrow(/ENCRYPTION_KEYS is not set/);
        await expect(reader.describe('mail-work')).resolves.toBeUndefined();
    });

    it('lists the declared connections and saves nothing on a store without connections', async () => {
        const { store, clock } = createSeeds();
        const declared: DeclaredConnection = {
            name: 'mail-env',
            editable: false,
            deletable: false,
            resolved: {
                name: 'mail-env',
                values: {},
                sources: {},
                missing: [],
                state: 'configured',
            },
        };
        const { service, reader } = await boot(store, clock, {
            modules: [
                configModule({ clock, logger: createRecordingLogger(clock) }),
                storeModuleOf({ ...store, connectionRepository: null }),
                providerModule([declared]),
            ],
        });

        await expect(service.list(adminOf(clock))).resolves.toMatchObject([{ name: 'mail-env', editable: false }]);
        await expect(reader.read('mail-env')).resolves.toBeUndefined();
        await expect(service.create('mail', { account: 'work' }, adminOf(clock))).rejects.toMatchObject({ code: 'conflict' });
    });
});

describe('the connection configuration service in a job', () => {
    it('a run-job start with no stored secrets needs no key', async () => {
        const {
            store, 
            clock, 
            seeds, 
        } = createSeeds();

        await seeds.create('mail-work', 'mail', { settings: { host: 'imap.example.org' } });

        const { reader } = await boot(store, clock, { mode: 'job', job: { agent: 'triage' } });

        await expect(reader.read('mail-work')).resolves.toMatchObject({ values: { host: 'imap.example.org' } });
    });

    it('run-job reads a stored secret when the key is set', async () => {
        const {
            store, 
            clock, 
            seeds, 
        } = createSeeds();

        await seeds.create('mail-work', 'mail', { secrets: { set: { password: PASSWORD } } });

        const { reader } = await boot(store, clock, {
            mode: 'job',
            job: { agent: 'triage' },
            env: { [ENV_ENCRYPTION_KEYS]: KEYS },
        });

        await expect(reader.read('mail-work')).resolves.toMatchObject({ values: { password: PASSWORD } });
    });

    it('run-job fails naming the variable for a stored secret without the key', async () => {
        const {
            store, 
            clock, 
            seeds, 
        } = createSeeds();

        await seeds.create('mail-work', 'mail', { secrets: { set: { password: PASSWORD } } });

        const { reader } = await boot(store, clock, { mode: 'job', job: { agent: 'triage' } });

        await expect(reader.read('mail-work')).rejects.toThrow(/ENCRYPTION_KEYS is not set/);
    });
});

describe('AppToken.CONNECTION_TYPES', () => {
    it('collects the contributed providers', async () => {
        const provider: IConnectionTypeProvider = {
            definition: {
                type: 'mail',
                label: 'Mail',
                multiple: true,
                fields: [],
            },
            creatable: () => true,
            connections: () => [],
        };
        const harness = buildHarness({
            modules: [{
                name: 'provider',
                async setup(container) {
                    container.registerMany(AppToken.CONNECTION_TYPES, { useValue: provider });
                },
            }],
        });

        harnesses.push(harness);
        await harness.setup();

        expect(harness.container.resolveAll(AppToken.CONNECTION_TYPES)).toEqual([provider]);
    });
});
