/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import {
    AppToken,
    HolderPermissionEvaluator,
    Permission,
    componentsModule,
    connectionsModule,
} from '@chamvi/app';
import type { ModuleHarness } from '@chamvi/app/testing';
import { ConnectionConfigService } from '@chamvi/core';
import type { ConnectionConfigUpdate } from '@chamvi/core';
import { KEYS, createModuleWorld } from '../../utils/module.ts';
import {
    ALICE,
    BOT_JID,
    GROUP,
    MALLORY,
    settle,
    waMessage,
} from '../../utils/whatsapp.ts';

const LOCK = 'connection:bot';
const harnesses: ModuleHarness[] = [];

afterEach(async () => {
    vi.restoreAllMocks();
    await Promise.all(harnesses.splice(0).map((harness) => harness.stop()));
});

/** The started app, its module without a code policy and its session connected. */
async function start(input: { stored?: ConnectionConfigUpdate; watch?: boolean } = {}) {
    const world = createModuleWorld({
        env: { ENCRYPTION_KEYS: KEYS, CONNECTIONS_POLL_MS: '1000' },
        patch: { policy: undefined },
        ...(input.stored && { stored: input.stored }),
        ...(input.watch && { modules: [connectionsModule(), componentsModule()] }),
    });

    harnesses.push(world.harness);
    await world.harness.setup();
    world.sockets.last().open();
    await settle();

    const { container } = world.harness;
    const engine = container.resolve(AppToken.ENGINE);
    const configs = container.resolve(AppToken.CONNECTION_CONFIGS);
    const connectionService = world.connections();
    const lockService = world.lockService();
    const service = new ConnectionConfigService({
        types: world.types,
        configs,
        connectionService,
        clock: world.clock,
    });
    const actor = {
        permissionEvaluator: new HolderPermissionEvaluator(
            { bindings: [Permission.CONNECTION_READ, Permission.CONNECTION_WRITE].map((name) => ({ permission: { name } })) },
            { now: () => new Date(world.clock.now()) },
        ),
    };
    let delivered = 0;

    return {
        ...world,
        configs,
        engine,
        /** What the dashboard's form reads. */
        view: async () => service.getOne('bot', actor),
        /** The dashboard's save, on the state its form read. */
        save: async (settings: Record<string, unknown>) => {
            const stored = await configs.describe('bot');

            return service.save('bot', {
                settings,
                revision: stored?.revision ?? 0,
                ...(stored && { generation: stored.generation }),
            }, actor, 'test');
        },
        reload: (signal = new AbortController().signal) => world.connection().reload!(signal),
        /** One pass of the app's watcher (`watch`) and its reload. */
        poll: async () => {
            world.clock.advance(1000);
            await settle();
            await container.resolve(AppToken.COMPONENT_LIST).find((entry) => entry.name === 'connections-watcher')!.component.settled?.();
            await settle();
        },
        /** The senders whose message started a run, one direct message each. */
        admitted: async (...senders: string[]) => {
            const before = new Set((await engine.runService.find({})).data.map((run) => run.id));

            world.sockets.last().deliver(...senders.map((chat) => waMessage({ chat, id: `reload-${delivered++}` })));
            await settle();
            await engine.idle();

            return (await engine.runService.find({})).data
                .filter((run) => !before.has(run.id))
                .map((run) => run.trigger.invoker?.id);
        },
        /** Everything a dropped session would touch, recorded from here on. */
        watchSession: () => {
            const changes = vi.fn();

            world.handle().subscribe(changes);

            return {
                changes,
                acquire: vi.spyOn(lockService, 'acquire'),
                release: vi.spyOn(lockService, 'release'),
                writeEntries: vi.spyOn(connectionService, 'writeEntries'),
                replace: vi.spyOn(connectionService, 'replace'),
            };
        },
        entries: async () => {
            const keys = await connectionService.findEntryKeys('bot', { prefix: 'key:', limit: 100 });

            return connectionService.findEntries('bot', ['creds', ...keys]);
        },
    };
}

describe('a stored WhatsApp policy changed while the session runs', () => {
    it('a stored senders list saved while connected admits that sender\'s next message', async () => {
        const app = await start();

        expect(await app.admitted(ALICE)).toEqual([]);
        await app.save({ senders: [ALICE] });
        await app.reload();
        expect(await app.admitted(ALICE, MALLORY)).toEqual([ALICE]);

        await app.save({ senders: [MALLORY] });
        await app.reload();
        expect(await app.admitted(ALICE, MALLORY)).toEqual([MALLORY]);
    });

    it('groups and the mention rule apply too', async () => {
        const app = await start({ stored: { settings: { senders: [ALICE] } } });
        const post = async (id: string, mentions: string[]) => {
            app.sockets.last().deliver(waMessage({
                chat: GROUP,
                participant: ALICE,
                id,
                mentions,
            }));
            await settle();

            return (await app.engine.runService.find({})).data.length;
        };

        expect(await post('g1', [BOT_JID])).toBe(0);
        await app.save({ senders: [ALICE], groups: [GROUP] });
        await app.reload();
        expect(await post('g2', [])).toBe(0);
        expect(await post('g3', [BOT_JID])).toBe(1);
        await app.save({ senders: [ALICE] });
        await app.reload();
        expect(await post('g4', [BOT_JID])).toBe(1);
    });

    it('the app\'s watcher applies a save without a restart', async () => {
        const app = await start({ watch: true });

        await app.save({ senders: [ALICE] });
        expect(await app.admitted(ALICE)).toEqual([]);
        await app.poll();
        expect(await app.admitted(ALICE)).toEqual([ALICE]);
        expect(app.sockets.sockets).toHaveLength(1);
    });

    it('a reload keeps the session: no acquire, release, socket end, entry write or status change', async () => {
        const app = await start({ stored: { settings: { senders: [ALICE] } } });

        await app.sockets.last().config.auth.keys.set({ session: { 'alice.0': new Uint8Array([1]) } });
        await settle();

        const entries = await app.entries();
        const session = app.watchSession();

        expect(entries.size).toBeGreaterThan(0);
        await app.save({ senders: [MALLORY] });
        await app.reload();
        await app.save({ senders: ['refused'] });
        await app.reload();
        await app.save({});
        await app.reload();
        await settle();

        expect(app.sockets.sockets).toHaveLength(1);
        expect(app.sockets.last().ended).toBe(0);
        expect(app.module.status()).toBe('connected');
        expect(session.changes).not.toHaveBeenCalled();
        expect(session.acquire).not.toHaveBeenCalled();
        expect(session.release).not.toHaveBeenCalled();
        expect(session.writeEntries).not.toHaveBeenCalled();
        expect(session.replace).not.toHaveBeenCalled();
        expect(await app.entries()).toEqual(entries);
        // still held by the session
        expect(await app.lockService().acquire(LOCK, 'probe', 1000)).toBeFalsy();

        // the records do see a session that ends
        await app.harness.stop();
        expect(app.sockets.last().ended).toBe(1);
        expect(session.changes).toHaveBeenCalled();
        expect(session.release).toHaveBeenCalled();
    });

    it('the first policy save for a row the vault created updates that row and keeps its entries', async () => {
        const app = await start();

        await app.sockets.last().config.auth.keys.set({ session: { 'alice.0': new Uint8Array([1]) } });
        await settle();

        const row = await app.configs.describe('bot');
        const entries = await app.entries();

        expect(row).toMatchObject({ revision: 0, settings: {} });
        expect(entries.size).toBeGreaterThan(0);

        await app.save({ senders: [ALICE] });
        await app.reload();

        expect(await app.configs.describe('bot')).toMatchObject({
            revision: 1,
            generation: row!.generation,
            settings: { senders: [ALICE] },
        });
        expect(await app.entries()).toEqual(entries);
        expect(app.connection().resolved.state).toBe('configured');
    });

    it('a session reset keeps the stored policy; the reload after its revision bump changes nothing', async () => {
        const app = await start({ stored: { settings: { senders: [ALICE] } } });
        const before = (await app.configs.describe('bot'))!;

        await app.handle().actions.reset!();
        await settle();
        expect(await app.configs.describe('bot')).toMatchObject({
            revision: before.revision + 1,
            generation: before.generation,
            settings: { senders: [ALICE] },
        });

        app.sockets.last().open();
        await app.reload();
        expect(app.sockets.sockets).toHaveLength(2);
        expect(app.sockets.last().ended).toBe(0);
        expect(app.connection().resolved.state).toBe('configured');
        expect(await app.admitted(ALICE, MALLORY)).toEqual([ALICE]);
    });

    it('a refused stored policy on a reload admits nobody and lists incomplete; the session stays connected', async () => {
        const app = await start({ stored: { settings: { senders: [ALICE] } } });

        await app.save({ senders: [ALICE, 'not-a-jid-491'] });
        await app.reload();

        expect(app.connection().resolved).toMatchObject({ state: 'incomplete', reason: expect.stringContaining('policy.senders[1]') });
        expect(await app.admitted(ALICE)).toEqual([]);
        expect(app.module.status()).toBe('connected');
        expect(app.sockets.sockets).toHaveLength(1);
        expect(app.lines.join('\n')).not.toContain('not-a-jid-491');

        await app.save({ senders: [ALICE] });
        await app.reload();
        expect(app.connection().resolved.state).toBe('configured');
        expect(await app.admitted(ALICE)).toEqual([ALICE]);
    });

    it.each([
        ['groups', { groups: [GROUP] }],
        ['the mention rule', { requireGroupMention: false }],
        ['an empty senders list', { senders: [], groups: [GROUP] }],
    ])('a stored row with %s but no sender is not_configured: nobody is admitted', async (_name, settings) => {
        const app = await start({ stored: { settings } });

        expect(app.connection().resolved.state).toBe('not_configured');
        await app.save({ senders: [ALICE], groups: [GROUP] });
        await app.reload();
        expect(app.connection().resolved.state).toBe('configured');

        await app.save(settings);
        await app.reload();
        expect(app.connection().resolved.state).toBe('not_configured');
        expect(await app.admitted(ALICE)).toEqual([]);

        expect(await app.view()).toMatchObject({ state: 'not_configured', restartRequired: false });
    });

    it('warns of a missing policy once, and again only after one existed', async () => {
        const app = await start();
        const warnings = () => app.lines.filter((line) => line.includes('has no policy')).length;

        await app.reload();
        await app.save({ groups: [GROUP] });
        await app.reload();
        expect(warnings()).toBe(1);

        await app.save({ senders: [ALICE] });
        await app.reload();
        await app.save({});
        await app.reload();
        await app.reload();
        expect(warnings()).toBe(2);
    });

    it('a reload with no row is not_configured and admits nobody', async () => {
        const app = await start({ stored: { settings: { senders: [ALICE] } } });

        // no route deletes this row (the connection is not deletable): the store lost it
        vi.spyOn(app.connections(), 'find').mockResolvedValue([]);
        await app.reload();

        expect(app.connection().resolved.state).toBe('not_configured');
        expect(app.connection().loadedRevision).toBeUndefined();
        expect(app.connection().loadedGeneration).toBeUndefined();
        expect(await app.admitted(ALICE)).toEqual([]);
        expect(app.module.status()).toBe('connected');
    });

    it('connections() carries the stored revision and generation after a reload', async () => {
        const app = await start({ stored: { settings: { senders: [ALICE] } } });

        await app.save({ senders: [MALLORY] });
        await app.reload();

        const stored = (await app.configs.describe('bot'))!;

        expect(app.connection()).toMatchObject({
            editable: true,
            deletable: false,
            loadedRevision: stored.revision,
            loadedGeneration: stored.generation,
            reload: expect.any(Function),
        });
    });

    it('rejects when the store read fails or the signal aborted, the policy unchanged', async () => {
        const app = await start({ stored: { settings: { senders: [ALICE] } } });
        const before = app.connection();
        const controller = new AbortController();
        const read = Promise.withResolvers<never>();

        await app.save({ senders: [MALLORY] });

        const find = vi.spyOn(app.connections(), 'find').mockRejectedValue(new Error('the store is down'));

        await expect(app.reload()).rejects.toThrow('the store is down');

        // aborted while the store does not answer
        find.mockReturnValue(read.promise);

        const reload = app.reload(controller.signal);

        controller.abort(new Error('given up'));
        await expect(reload).rejects.toThrow('given up');

        find.mockRestore();
        expect(app.connection()).toBe(before);
        expect(await app.admitted(ALICE, MALLORY)).toEqual([ALICE]);
    });
});
