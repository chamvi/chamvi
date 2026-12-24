/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { randomBytes } from 'node:crypto';
import { createConnectionConfigStore, createKeyring } from '@chamvi/core';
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
        connectionConfigs: configs,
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
        poll: () => watcher.poll(new AbortController().signal),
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
        world.clock.advance(POLL_MS);
        world.clock.advance(POLL_MS);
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

    it('retries a rejecting hook on the next pass, still reloads the other connections in that pass, and the pass rejects', async () => {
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

        await expect(world.poll()).rejects.toBeInstanceOf(AggregateError);
        expect(other).toHaveBeenCalledTimes(1);
        expect(errorsOf(world.logger)).toEqual([expect.objectContaining({ msg: 'connection reload failed', connection: 'github' })]);

        failing = false;
        await world.poll();
        await world.poll();
        expect(broken).toHaveBeenCalledTimes(2);
        expect(other).toHaveBeenCalledTimes(1);
        expect(errorsOf(world.logger)).toHaveLength(1);
    });

    it('a failed read of the rows calls no hook and is recorded in the component status', async () => {
        const world = replica();
        const reload = world.single('github');

        await world.create('github', 'github');
        vi.spyOn(world.store.connectionService, 'find').mockRejectedValueOnce(new Error('store down'));
        await world.component.start();
        await world.tick();

        expect(reload).not.toHaveBeenCalled();
        expect(errorsOf(world.logger).map((entry) => entry.msg)).toEqual(['connections poll failed']);
        expect(world.component.status().lastErrorAt).toBe(world.clock.now());

        await world.tick();
        expect(reload).toHaveBeenCalledTimes(1);
        expect(world.component.status().lastSuccessAt).toBe(world.clock.now());
        await world.component.stop();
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

        expect(reload).toHaveBeenCalledTimes(1);
        expect(warningsOf(world.logger)).toEqual([expect.objectContaining({ connection: 'github' })]);

        await world.save('github', 'two');
        await world.poll();
        expect(reload).toHaveBeenCalledTimes(2);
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
