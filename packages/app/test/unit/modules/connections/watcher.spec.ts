/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { randomBytes } from 'node:crypto';
import { createConnectionConfigStore, createKeyring } from '@chamvi/core';
import { ConflictError } from '@chamvi/errors';
import type {
    ConnectionReload,
    ConnectionTypeDefinition,
    DeclaredConnection,
    IConnectionTypeProvider,
} from '@chamvi/core';
import { ControllableClock } from '@chamvi/test-kit';
import {
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { createConnectionsWatcher } from '../../../../src/modules/connections/watcher.ts';
import { createRecordingLogger } from '../../../utils/logger.ts';
import { createTestStore } from '../../../utils/store.ts';
import type { TestStore } from '../../../utils/store.ts';

const POLL_MS = 1_000;
const TIMEOUT_MS = 60_000;

/** Lets a pass run without waiting for its hooks. */
async function flush(): Promise<void> {
    for (let i = 0; i < 5; i++) {
        await new Promise<void>((resolve) => {
            setImmediate(resolve);
        });
    }
}
const keyring = createKeyring([{ id: 'k1', key: randomBytes(32) }]);

function definitionOf(type: string, multiple: boolean): ConnectionTypeDefinition {
    return {
        type,
        label: type,
        multiple,
        fields: [{
            key: 'host',
            label: 'Host',
            kind: 'string',
        }],
    };
}

function declare(name: string, overrides: Partial<DeclaredConnection> = {}): DeclaredConnection {
    return {
        name,
        editable: true,
        deletable: false,
        resolved: {
            name,
            values: {},
            sources: {},
            missing: [],
            state: 'not_configured',
        },
        ...overrides,
    };
}

/** A replica over `store`: its config store, its watcher and helpers to build providers that load what the store holds. */
function replica(store: TestStore = createTestStore()) {
    const clock = new ControllableClock();
    const logger = createRecordingLogger(clock);
    const configs = createConnectionConfigStore({
        connectionService: store.connectionService,
        lockService: store.lockService,
        keyring: () => keyring,
        clock,
    });
    const providers: IConnectionTypeProvider[] = [];
    const watcher = createConnectionsWatcher({
        providers: () => providers,
        connectionService: store.connectionService,
        // read per call: a spec replaces `configs.describe`
        connectionConfigService: { describeStored: (name) => configs.describe(name) },
        clock,
        logger,
        pollMs: POLL_MS,
    });
    const rowOf = async (name: string) => {
        const view = await configs.describe(name);

        return view && { loadedRevision: view.revision, loadedGeneration: view.generation };
    };

    return {
        store,
        clock,
        logger,
        configs,
        providers,
        watcher,
        component: watcher.component,
        /** One pass and the hooks it started. */
        async poll() {
            try {
                await watcher.poll(new AbortController().signal);
            } finally {
                await watcher.component.settled();
            }
        },
        /** `poll()` whose hooks fail: the pass rejects already when they failed before it ended, the next one does for sure. */
        async failingPoll() {
            await this.poll().catch((error: unknown) => {
                expect(error).toBeInstanceOf(AggregateError);
            });
        },
        /** One interval of the started component. */
        async tick() {
            clock.advance(POLL_MS);
            await watcher.component.settled();
        },
        /** A single-instance connection whose hook loads its row; `before` runs first. */
        single(name: string, before: ConnectionReload = async () => {}) {
            const reload = vi.fn<ConnectionReload>(async (signal) => {
                await before(signal);
                list = [declare(name, { reload, ...await rowOf(name) })];
            });
            let list = [declare(name, { reload })];

            providers.push({
                definition: definitionOf(name, false),
                creatable: () => false,
                connections: () => list,
            });

            return reload;
        },
        /** A `multiple` type whose hook loads every row of the type. */
        multiple(type: string, initial: DeclaredConnection[] = []) {
            let list = initial;
            const reload = vi.fn<ConnectionReload>(async () => {
                const rows = (await store.connectionService.find()).filter((row) => row.type === type);

                list = await Promise.all(rows.map(async (row) => declare(row.name, { deletable: true, ...await rowOf(row.name) })));
            });

            providers.push({
                definition: definitionOf(type, true),
                creatable: () => true,
                connections: () => list,
                reload,
            });

            return reload;
        },
        save: (name: string, host: string) => configs.update(name, { settings: { host } }),
        create: (name: string, type: string) => configs.create(name, type, { settings: { host: 'h' } }),
    };
}

const warningsOf = (logger: ReturnType<typeof createRecordingLogger>) => logger.entries.filter((entry) => entry.level === 'warn');
const errorsOf = (logger: ReturnType<typeof createRecordingLogger>) => logger.entries.filter((entry) => entry.level === 'error');

describe('the connections watcher', () => {
    it('calls the hook of a connection whose stored revision moved, once, and not again when it loaded it', async () => {
        const world = replica();
        const reload = world.single('github');

        await world.create('github', 'github');
        await world.poll();
        expect(reload).toHaveBeenCalledTimes(1);

        await world.save('github', 'two');
        await world.poll();
        await world.poll();
        expect(reload).toHaveBeenCalledTimes(2);
        expect(warningsOf(world.logger)).toEqual([]);
    });

    it('calls it when the row was deleted and created again with the same revision', async () => {
        const world = replica();
        const reload = world.single('github');

        await world.create('github', 'github');
        await world.poll();

        const first = await world.configs.describe('github');

        await world.configs.delete('github', 'test');
        await world.create('github', 'github');

        const second = await world.configs.describe('github');

        expect(second?.revision).toBe(first?.revision);
        expect(second?.generation).not.toBe(first?.generation);
        await world.poll();
        expect(reload).toHaveBeenCalledTimes(2);
    });

    it('calls a declared connection\'s hook when its first row appears, and when its row is gone', async () => {
        const world = replica();
        const reload = world.single('github');

        await world.poll();
        expect(reload).not.toHaveBeenCalled();

        await world.create('github', 'github');
        await world.poll();
        expect(reload).toHaveBeenCalledTimes(1);

        await world.configs.delete('github', 'test');
        await world.poll();
        await world.poll();
        expect(reload).toHaveBeenCalledTimes(2);
    });

    it('calls a multiple type\'s provider hook once when a row appears, changes or disappears', async () => {
        const world = replica();
        const reload = world.multiple('mail');

        await world.poll();
        expect(reload).not.toHaveBeenCalled();

        // two rows at once are one call
        await world.create('mail-a', 'mail');
        await world.create('mail-b', 'mail');
        await world.poll();
        await world.poll();
        expect(reload).toHaveBeenCalledTimes(1);

        await world.save('mail-a', 'two');
        await world.poll();
        await world.poll();
        expect(reload).toHaveBeenCalledTimes(2);

        await world.configs.delete('mail-b', 'test');
        await world.poll();
        await world.poll();
        expect(reload).toHaveBeenCalledTimes(3);
        expect(warningsOf(world.logger)).toEqual([]);
    });

    it('never calls a connection without a hook, a non-editable one, or a type whose rows did not change', async () => {
        const world = replica();
        const pinned = vi.fn<ConnectionReload>(async () => {});
        const mail = world.multiple('mail', [declare('mail-code', { editable: false })]);

        world.providers.push(
            {
                definition: definitionOf('plain', false),
                creatable: () => false,
                connections: () => [declare('plain')],
            },
            {
                definition: definitionOf('pinned', false),
                creatable: () => false,
                connections: () => [declare('pinned', { editable: false, reload: pinned })],
            },
        );

        for (const name of ['plain', 'pinned']) {
            await world.create(name, name);
        }

        // a leftover row of a pinned account, one that names no account and one of another type under the prefix
        await world.create('mail-code', 'mail');
        await world.create('mail', 'mail');
        await world.create('mail-other', 'plain');
        await world.poll();

        expect(pinned).not.toHaveBeenCalled();
        expect(mail).not.toHaveBeenCalled();
    });

    it('leaves the store unread while no connection offers a hook', async () => {
        const world = replica();
        const find = vi.spyOn(world.store.connectionService, 'find');

        world.providers.push({
            definition: definitionOf('plain', false),
            creatable: () => false,
            connections: () => [declare('plain')],
        });
        await world.poll();

        expect(find).not.toHaveBeenCalled();
    });

    it('does not overlap calls for one connection and reloads once more for a change that arrived meanwhile', async () => {
        const world = replica();
        const entered = Promise.withResolvers<void>();
        const gate = Promise.withResolvers<void>();
        let loads = 0;
        const reload = vi.fn<ConnectionReload>(async () => {
            // the row is read first, the rest of the reload takes long
            const view = (await world.configs.describe('github'))!;

            if (++loads === 1) {
                entered.resolve();
                await gate.promise;
            }

            list = [declare('github', {
                reload, 
                loadedRevision: view.revision, 
                loadedGeneration: view.generation, 
            })];
        });
        let list = [declare('github', { reload })];

        world.providers.push({
            definition: definitionOf('github', false),
            creatable: () => false,
            connections: () => list,
        });
        await world.create('github', 'github');
        await world.component.start();
        world.clock.advance(POLL_MS);
        await entered.promise;
        await world.save('github', 'two');
        await flush();
        world.clock.advance(POLL_MS);
        await flush();
        world.clock.advance(POLL_MS);
        await flush();
        expect(reload).toHaveBeenCalledTimes(1);

        gate.resolve();
        await world.component.settled();
        expect(reload).toHaveBeenCalledTimes(1);
        await world.tick();
        expect(reload).toHaveBeenCalledTimes(2);
        await world.tick();
        expect(reload).toHaveBeenCalledTimes(2);
        expect(warningsOf(world.logger)).toEqual([]);
        await world.component.stop();
    });

    it('retries a rejecting hook on every pass, still reloads the other connections, rejects those passes and logs the first failure and the recovery', async () => {
        const world = replica();
        let failing = true;
        const broken = world.single('github', async () => {
            if (failing) {
                throw new Error('store down');
            }
        });
        const other = world.single('discord');

        await world.create('github', 'github');
        await world.create('discord', 'discord');

        await world.failingPoll();
        expect(other).toHaveBeenCalledTimes(1);
        // a pass does not wait for its hooks: the next one reports the failure at the latest, while it retries
        await expect(world.poll()).rejects.toBeInstanceOf(AggregateError);
        await expect(world.poll()).rejects.toBeInstanceOf(AggregateError);
        expect(broken).toHaveBeenCalledTimes(3);

        failing = false;
        // the hook succeeds in this pass or right after it
        await world.failingPoll();
        await world.poll();
        expect(broken).toHaveBeenCalledTimes(4);
        expect(other).toHaveBeenCalledTimes(1);
        expect(errorsOf(world.logger)).toEqual([expect.objectContaining({ msg: 'connection reload failed', connection: 'github' })]);
        expect(world.logger.entries.filter((entry) => entry.level === 'info')).toEqual([
            expect.objectContaining({
                msg: 'connection reload recovered', 
                connection: 'github', 
                failures: 3, 
            }),
        ]);

        // a later failure is a new one
        failing = true;
        await world.save('github', 'two');
        await world.failingPoll();
        expect(errorsOf(world.logger)).toHaveLength(2);
    });

    it('a failed read of the rows calls no hook and is recorded in the component status', async () => {
        const world = replica();
        const reload = world.single('github');

        await world.create('github', 'github');
        vi.spyOn(world.store.connectionService, 'find')
            .mockRejectedValueOnce(new Error('store down'))
            .mockRejectedValueOnce(new Error('store down'));
        await world.component.start();
        await world.tick();
        await world.tick();

        expect(reload).not.toHaveBeenCalled();
        expect(errorsOf(world.logger)).toEqual([expect.objectContaining({ msg: 'connections poll failed', reason: 'Error' })]);
        expect(world.component.status().lastErrorAt).toBe(world.clock.now());

        await world.tick();
        expect(reload).toHaveBeenCalledTimes(1);
        expect(world.component.status().lastSuccessAt).toBe(world.clock.now());
        await world.component.stop();
    });

    it('a read of the rows that never answers is a failed pass after 60 s, logged once, and the next pass runs', async () => {
        const world = replica();
        const reload = world.single('github');
        const find = vi.spyOn(world.store.connectionService, 'find')
            .mockReturnValueOnce(new Promise(() => {}))
            .mockReturnValueOnce(new Promise(() => {}));

        await world.create('github', 'github');
        await world.component.start();

        for (let i = 1; i <= 2; i++) {
            world.clock.advance(POLL_MS);
            await flush();
            world.clock.advance(TIMEOUT_MS - 1);
            await flush();
            expect(world.component.status().runningSince).toBeDefined();
            world.clock.advance(1);
            await flush();
            expect(world.component.status()).toMatchObject({ lastErrorAt: world.clock.now(), runningSince: undefined });
            expect(find).toHaveBeenCalledTimes(i);
        }

        expect(reload).not.toHaveBeenCalled();
        expect(errorsOf(world.logger)).toEqual([expect.objectContaining({ msg: 'connections poll failed', code: 'Timeout' })]);

        await world.tick();
        expect(reload).toHaveBeenCalledTimes(1);
        expect(world.logger.entries).toContainEqual(expect.objectContaining({ msg: 'connections poll recovered', failures: 2 }));
        await world.component.stop();
    });

    it('a read of one row that never answers fails that connection only, and the next pass reloads it', async () => {
        const world = replica();
        const github = world.single('github');
        const discord = world.single('discord');
        const { describe: read } = world.configs;
        let hung = true;

        await world.create('github', 'github');
        await world.create('discord', 'discord');
        vi.spyOn(world.configs, 'describe').mockImplementation((name) => {
            if (hung && name === 'github') {
                hung = false;

                return new Promise(() => {});
            }

            return read.call(world.configs, name);
        });
        await world.component.start();
        world.clock.advance(POLL_MS);
        await flush();
        expect(discord).toHaveBeenCalledTimes(1);
        world.clock.advance(TIMEOUT_MS);
        await flush();

        expect(github).not.toHaveBeenCalled();
        expect(errorsOf(world.logger)).toEqual([expect.objectContaining({
            msg: 'connection reload failed',
            connection: 'github',
            code: 'Timeout',
        })]);

        await world.tick();
        expect(github).toHaveBeenCalledTimes(1);
        expect(discord).toHaveBeenCalledTimes(1);
        await world.component.stop();
    });

    it('a hook that rejects on every pass is given up in the view after 5 rejections and still retried; its first success clears that', async () => {
        const world = replica();
        let failing = true;
        const reload = world.single('github', async () => {
            if (failing) {
                throw new Error('store down');
            }
        });

        world.single('discord');
        await world.create('github', 'github');

        const { revision, generation } = (await world.configs.describe('github'))!;
        const isAbandoned = (name: string) => world.watcher.isReloadAbandoned({
            name,
            type: name,
            revision,
            generation,
        });

        for (let i = 1; i <= 4; i++) {
            await world.failingPoll();
            expect(isAbandoned('github')).toBe(false);
        }

        await world.failingPoll();
        expect(isAbandoned('github')).toBe(true);
        expect(isAbandoned('discord')).toBe(false);
        await world.failingPoll();
        expect(reload).toHaveBeenCalledTimes(6);
        expect(isAbandoned('github')).toBe(true);

        failing = false;
        await world.failingPoll();
        expect(reload).toHaveBeenCalledTimes(7);
        expect(isAbandoned('github')).toBe(false);

        // a later failure starts a new count
        failing = true;
        await world.save('github', 'two');
        await world.failingPoll();
        expect(isAbandoned('github')).toBe(false);
    });

    it('five timeouts in a row give a hook up in the view too, each settled after its abort; its first success clears that', async () => {
        const world = replica();
        let stuck = true;
        const reload = world.single('github', (signal) => (stuck ?
            new Promise((_resolve, reject) => {
                signal.addEventListener('abort', () => reject(signal.reason));
            }) :
            Promise.resolve()));

        await world.create('github', 'github');

        const { revision, generation } = (await world.configs.describe('github'))!;
        // the settings view asks for a restart by this answer, else it says `applying`
        const isAbandoned = () => world.watcher.isReloadAbandoned({
            name: 'github',
            type: 'github',
            revision,
            generation,
        });

        for (let i = 1; i <= 5; i++) {
            // rejects once an earlier timeout is on record
            await world.watcher.poll(new AbortController().signal).catch((error: unknown) => {
                expect(error).toBeInstanceOf(AggregateError);
            });
            expect(reload).toHaveBeenCalledTimes(i);
            world.clock.advance(TIMEOUT_MS);
            // the hook settled: what is left is the count, not the call in flight
            await world.component.settled();
            expect(isAbandoned()).toBe(i === 5);
        }

        stuck = false;
        await world.failingPoll();
        expect(reload).toHaveBeenCalledTimes(6);
        expect(isAbandoned()).toBe(false);
    });

    it('failed reads of a connection are no rejections of its hook', async () => {
        const world = replica();

        world.single('github');
        await world.create('github', 'github');

        const { revision, generation } = (await world.configs.describe('github'))!;

        vi.spyOn(world.configs, 'describe').mockRejectedValue(new Error('store down'));

        for (let i = 0; i < 6; i++) {
            await world.failingPoll();
        }

        expect(world.watcher.isReloadAbandoned({
            name: 'github',
            type: 'github',
            revision,
            generation,
        })).toBe(false);
    });

    it('does not call a hook again for the same stored marker it settled on without loading', async () => {
        const world = replica();
        const reload = vi.fn<ConnectionReload>(async () => {});

        world.providers.push({
            definition: definitionOf('github', false),
            creatable: () => false,
            connections: () => [declare('github', { reload })],
        });
        await world.create('github', 'github');

        for (let i = 0; i < 4; i++) {
            await world.poll();
        }

        const { revision, generation } = (await world.configs.describe('github'))!;
        const connection = {
            name: 'github',
            type: 'github',
            revision,
            generation,
        };

        expect(reload).toHaveBeenCalledTimes(1);
        expect(warningsOf(world.logger)).toEqual([expect.objectContaining({ connection: 'github' })]);
        // the view asks for the restart that alone applies this state
        expect(world.watcher.isReloadAbandoned(connection)).toBe(true);
        expect(world.watcher.isReloadAbandoned({ ...connection, revision: revision + 1 })).toBe(false);
        expect(world.watcher.isReloadAbandoned({ ...connection, name: 'other' })).toBe(false);

        await world.save('github', 'two');
        await world.poll();
        expect(reload).toHaveBeenCalledTimes(2);
    });

    it('a hook that never settles holds up no other connection; it is aborted after 60 s, logged once and retried', async () => {
        const world = replica();
        const signals: AbortSignal[] = [];
        let stuck = true;
        const github = world.single('github', (signal) => {
            signals.push(signal);

            return stuck ?
                new Promise((_resolve, reject) => {
                    signal.addEventListener('abort', () => reject(signal.reason));
                }) :
                Promise.resolve();
        });
        const discord = world.single('discord');

        await world.create('github', 'github');
        await world.component.start();
        world.clock.advance(POLL_MS);
        await flush();
        expect(github).toHaveBeenCalledTimes(1);

        await world.create('discord', 'discord');
        world.clock.advance(POLL_MS);
        await flush();
        expect(discord).toHaveBeenCalledTimes(1);
        expect(github).toHaveBeenCalledTimes(1);

        world.clock.advance(TIMEOUT_MS - POLL_MS - 1);
        await flush();
        expect(signals[0]!.aborted).toBe(false);
        expect(errorsOf(world.logger)).toEqual([]);
        world.clock.advance(1);
        await flush();
        expect(signals[0]!.aborted).toBe(true);
        expect(errorsOf(world.logger)).toEqual([expect.objectContaining({
            msg: 'connection reload failed',
            connection: 'github',
            code: 'Timeout',
        })]);

        // retried, and stuck again: no second line
        world.clock.advance(POLL_MS);
        await flush();
        expect(github).toHaveBeenCalledTimes(2);
        // the pass due meanwhile runs before the abort, not beside it
        world.clock.advance(TIMEOUT_MS - 1);
        await flush();
        world.clock.advance(1);
        await flush();
        expect(signals[1]!.aborted).toBe(true);
        expect(errorsOf(world.logger)).toHaveLength(1);

        stuck = false;
        world.clock.advance(POLL_MS);
        await flush();
        expect(github).toHaveBeenCalledTimes(3);
        world.clock.advance(POLL_MS);
        await flush();
        expect(github).toHaveBeenCalledTimes(3);
        expect(world.component.status().lastSuccessAt).toBe(world.clock.now());
        await world.component.stop();
    });

    it('a hook that ignores its abort is never overlapped: abandoned until it settles, then retried', async () => {
        const world = replica();
        const gate = Promise.withResolvers<void>();
        const reload = world.single('github', () => (reload.mock.calls.length === 1 ? gate.promise : Promise.resolve()));
        const stored = async () => {
            const view = (await world.configs.describe('github'))!;

            return {
                name: 'github',
                type: 'github',
                revision: view.revision,
                generation: view.generation,
            };
        };

        await world.create('github', 'github');
        await world.component.start();
        world.clock.advance(POLL_MS);
        await flush();
        expect(world.watcher.isReloadAbandoned(await stored())).toBe(false);
        world.clock.advance(TIMEOUT_MS);
        await flush();
        world.clock.advance(POLL_MS);
        await flush();
        expect(reload).toHaveBeenCalledTimes(1);
        expect(world.watcher.isReloadAbandoned(await stored())).toBe(true);

        gate.resolve();
        await world.component.settled();
        expect(world.watcher.isReloadAbandoned(await stored())).toBe(false);
        await world.save('github', 'two');
        await world.tick();
        expect(reload).toHaveBeenCalledTimes(2);
        await world.component.stop();
    });

    it('settled() waits for the hooks in flight after a stop', async () => {
        const world = replica();
        const gate = Promise.withResolvers<void>();

        world.single('github', () => gate.promise);
        await world.create('github', 'github');
        await world.component.start();
        world.clock.advance(POLL_MS);
        await flush();
        await world.component.stop();

        let settled = false;
        const settling = world.component.settled().then(() => {
            settled = true;
        });

        await flush();
        expect(settled).toBe(false);
        gate.resolve();
        await settling;
    });

    it('a hook that throws at once is a failed reload like any other and is retried', async () => {
        const world = replica();
        const reload = vi.fn<ConnectionReload>(() => {
            throw new TypeError('not a promise');
        });

        world.providers.push({
            definition: definitionOf('github', false),
            creatable: () => false,
            connections: () => [declare('github', { reload })],
        });
        await world.create('github', 'github');
        await world.failingPoll();
        await expect(world.poll()).rejects.toBeInstanceOf(AggregateError);
        expect(reload).toHaveBeenCalledTimes(2);
    });

    it('two passes at once start one hook', async () => {
        const world = replica();
        const reload = world.single('github');

        await world.create('github', 'github');
        await Promise.all([world.poll(), world.poll()]);
        expect(reload).toHaveBeenCalledTimes(1);
    });

    it('logs a ChamviError with its code and message, any other error by its class only', async () => {
        const world = replica();

        world.single('github', async () => {
            throw new ConflictError({ message: 'The connection "github" is busy.' });
        });
        world.single('discord', async () => {
            throw new TypeError('connect ECONNREFUSED imap.internal as peter');
        });
        await world.create('github', 'github');
        await world.create('discord', 'discord');
        await world.failingPoll();

        expect(errorsOf(world.logger)).toEqual([
            expect.objectContaining({
                connection: 'github', 
                code: 'conflict', 
                reason: 'The connection "github" is busy.', 
            }),
            expect.objectContaining({ connection: 'discord', reason: 'TypeError' }),
        ]);
        expect(world.logger.lines.join('\n')).not.toContain('imap.internal');
        expect(world.logger.lines.join('\n')).not.toContain('stack');
    });

    it('aborts the hook signal when the component stops', async () => {
        const world = replica();
        const entered = Promise.withResolvers<AbortSignal>();

        world.single('github', (signal) => new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () => reject(signal.reason));
            entered.resolve(signal);
        }));
        await world.create('github', 'github');
        await world.component.start();
        world.clock.advance(POLL_MS);

        const signal = await entered.promise;

        expect(signal.aborted).toBe(false);
        await world.component.stop();
        await world.component.settled();
        expect(signal.aborted).toBe(true);
        // a stop is no failure
        expect(errorsOf(world.logger)).toEqual([]);
    });

    it('calls no hook once the signal aborted while the rows were read', async () => {
        const world = replica();
        const reload = world.single('github');
        const controller = new AbortController();
        const find = world.store.connectionService.find.bind(world.store.connectionService);

        await world.create('github', 'github');
        vi.spyOn(world.store.connectionService, 'find').mockImplementationOnce(async () => {
            controller.abort();

            return find();
        });
        await world.watcher.poll(controller.signal);
        expect(reload).not.toHaveBeenCalled();
    });

    it.each(['find', 'describe'] as const)('a stop ends a pass whose store read (%s) never answers, without a failure', async (read) => {
        const world = replica();
        const reload = world.single('github');
        const entered = Promise.withResolvers<void>();
        const hang = () => {
            entered.resolve();

            return new Promise<never>(() => {});
        };

        await world.create('github', 'github');

        if (read === 'find') {
            vi.spyOn(world.store.connectionService, 'find').mockImplementation(hang);
        } else {
            vi.spyOn(world.configs, 'describe').mockImplementation(hang);
        }

        await world.component.start();
        world.clock.advance(POLL_MS);
        await entered.promise;

        let settled = false;

        await world.component.stop();
        void world.component.settled().then(() => {
            settled = true;
        });
        await flush();

        // the clock did not move: the 60 s bound of the read is not what ended it
        expect(settled).toBe(true);
        expect(reload).not.toHaveBeenCalled();
        expect(errorsOf(world.logger)).toEqual([]);
    });

    it('a save through one config store reaches the hook of a second watcher sharing the memory store within one poll', async () => {
        const first = replica();
        const second = replica(first.store);
        const reload = second.single('github');

        await second.component.start();
        await first.create('github', 'github');
        await second.tick();
        expect(reload).toHaveBeenCalledTimes(1);

        await first.save('github', 'two');
        await second.tick();
        expect(reload).toHaveBeenCalledTimes(2);
        await second.component.stop();
    });
});
