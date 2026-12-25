/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { randomBytes } from 'node:crypto';
import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';
import {
    InvalidAgentDefinitionError,
    createConnectionConfigStore,
    createConnectionVault,
    createKeyring,
} from '@chamvi/core';
import { AppToken } from '@chamvi/app';
import type { ModuleHarness } from '@chamvi/app/testing';
import { whatsappModule } from '@chamvi/chat-whatsapp/module';
import { createModuleWorld } from '../../utils/module.ts';
import type { ModuleWorldInput } from '../../utils/module.ts';
import {
    ALICE,
    GROUP,
    MALLORY,
    WA_VERSION,
    createFakeSockets,
    createMemoryState,
    settle,
    waMessage,
} from '../../utils/whatsapp.ts';

const QR = '2@SECRET-MODULE-QR,abc';
const harnesses: ModuleHarness[] = [];

afterEach(async () => {
    await Promise.all(harnesses.map((harness) => harness.stop()));
    harnesses.length = 0;
});

function world(input: ModuleWorldInput = {}) {
    const value = createModuleWorld(input);

    harnesses.push(value.harness);

    return value;
}

describe('whatsappModule', () => {
    it('contributes the channel and a connection handle', async () => {
        const w = world();

        await w.harness.setup();

        const engine = w.harness.container.resolve(AppToken.ENGINE);

        expect(engine.getChannel('chat')).toBe(w.module.channel);
        expect(w.harness.container.resolveAll(AppToken.CONNECTIONS)).toEqual([w.module.handle]);
        expect(w.handle().name).toBe('bot');
        expect(w.handle().type).toBe('whatsapp');
        expect(w.module.name).toBe('chamvi:channel:chat');

        // started: the lease is taken, the socket built
        expect(w.sockets.sockets).toHaveLength(1);
        expect(w.handle().status()).toBe('connecting');
        expect(await w.connections().findOne('bot')).toMatchObject({ type: 'whatsapp', keyId: 'k1' });
    });

    it('shows the pairing QR through the handle only while pairing, and never logs it', async () => {
        const w = world();
        const seen: string[] = [];

        await w.harness.setup();

        const handle = w.handle();
        const unsubscribe = handle.subscribe(() => {
            seen.push(`${handle.status()}:${handle.widgets().length}`);
        });
        const socket = w.sockets.last();

        socket.emit('connection.update', { qr: QR });

        expect(handle.status()).toBe('pairing');
        expect(handle.widgets()).toEqual([{ kind: 'qr', value: QR }]);

        socket.open();

        expect(handle.status()).toBe('connected');
        expect(handle.widgets()).toEqual([]);
        expect(seen.at(-1)).toBe('connected:0');
        unsubscribe();

        socket.close(401);
        expect(handle.status()).toBe('logged_out');

        await w.harness.stop();
        expect(handle.status()).toBe('disconnected');
        expect(w.lines.join('\n')).not.toContain('SECRET-MODULE-QR');
    });

    it('never logs the QR a throwing subscriber carries', async () => {
        const w = world();

        await w.harness.setup();
        w.handle().subscribe(() => {
            throw new Error(`could not render ${QR}`);
        });
        w.sockets.last().emit('connection.update', { qr: QR });

        expect(w.lines.join('\n')).toContain('A connection subscriber threw.');
        expect(w.lines.join('\n')).not.toContain('SECRET-MODULE-QR');
    });

    it('reset through the handle clears the session and pairs again', async () => {
        const w = world();

        await w.harness.setup();

        const first = w.sockets.last();

        await first.config.auth.keys.set({ session: { 'alice.0': new Uint8Array([1]) } });
        first.open();
        await w.handle().actions.reset!();

        expect(w.sockets.sockets).toHaveLength(2);
        expect(await w.connections().findEntry('bot', 'key:session:alice.0')).toBeUndefined();

        w.sockets.last().emit('connection.update', { qr: QR });
        expect(w.handle().widgets()).toEqual([{ kind: 'qr', value: QR }]);
    });

    it('a session stored under a removed key is failed, not a failed configuration; the handle\'s reset gives it a new key and pairs again', async () => {
        const w = world({
            patch: { policy: undefined },
            modules: [{
                name: 'test:removed-key',
                dependencies: ['chamvi:store'],
                setup: async (container) => {
                    const options = {
                        connectionService: container.resolve(AppToken.CONNECTION_SERVICE),
                        lockService: container.resolve(AppToken.LOCK_SERVICE),
                        clock: container.resolve(AppToken.CLOCK),
                    };
                    const keyring = createKeyring([{ id: 'removed', key: randomBytes(32) }]);
                    const session = await createConnectionVault({ ...options, keyring }).open('bot', { type: 'whatsapp', owner: 'before' });

                    await session.write({ set: { 'key:session:alice.0': new Uint8Array([1]) } });
                    await session.close();
                    await createConnectionConfigStore({ ...options, keyring: () => keyring }).update('bot', { settings: { senders: [ALICE] } });
                },
            }],
        });

        await w.harness.setup();

        // the app runs: the status says so and the log why. The row holds no secret, so its configuration is fine
        expect(w.sockets.sockets).toHaveLength(0);
        expect(w.handle().status()).toBe('failed');
        expect(w.handle().widgets()).toEqual([]);
        expect(w.connection().resolved).toMatchObject({ state: 'configured', values: { senders: [ALICE] } });
        expect(w.lines.join('\n')).toContain('Acquiring the WhatsApp session failed; the connection retries.');

        const before = await w.connections().findOneOrFail('bot');

        await w.handle().actions.reset!();

        expect(w.sockets.sockets).toHaveLength(1);
        expect(await w.connections().findOneOrFail('bot')).toMatchObject({ id: before.id, keyId: 'k1' });
        expect(await w.connections().findEntry('bot', 'key:session:alice.0')).toBeUndefined();
        // the stored policy is no part of the session
        expect((await w.connections().findConfig('bot'))!.settings).toEqual({ senders: [ALICE] });

        const socket = w.sockets.last();

        socket.emit('connection.update', { qr: QR });
        expect(w.handle().status()).toBe('pairing');
        expect(w.handle().widgets()).toEqual([{ kind: 'qr', value: QR }]);

        // the new session is sealed under the new key
        await socket.config.auth.keys.set({ session: { 'bob.0': new Uint8Array([2]) } });
        socket.open();
        expect(w.handle().status()).toBe('connected');
        expect(await w.connections().findEntry('bot', 'key:session:bob.0')).toBeInstanceOf(Uint8Array);
    });

    it('acquires nothing and writes nothing in a check', async () => {
        const w = world({ check: true });

        await w.harness.setup();
        await settle();

        expect(w.sockets.sockets).toEqual([]);
        expect(await w.connections().find()).toEqual([]);
        expect(await w.lockService().acquire('connection:bot', 'probe', 1000)).toBeTypeOf('number');
    });

    it('a check still refuses a malformed keyring without echoing it', async () => {
        const w = world({ check: true, env: { ENCRYPTION_KEYS: 'k1:not-a-key' } });

        await expect(w.harness.setup()).rejects.toThrow(/^ENCRYPTION_KEYS: /);
        await expect(w.harness.setup()).rejects.not.toThrow(/not-a-key/);
    });

    it('fails setup naming the variable when the keyring is missing', async () => {
        const w = world({ env: {} });

        await expect(w.harness.setup()).rejects.toThrow(InvalidAgentDefinitionError);
        await expect(w.harness.setup()).rejects.toThrow(/ENCRYPTION_KEYS is not set/);
        expect(w.sockets.sockets).toEqual([]);
    });

    it('refuses malformed options when the factory is called', () => {
        expect(() => whatsappModule({ connection: 'Not A Name' } as never)).toThrow(InvalidAgentDefinitionError);
        expect(() => whatsappModule({
            connection: 'bot',
            account: '',
            policy: { senders: [] },
            resolveInvoker: () => undefined,
            state: createMemoryState(),
        })).toThrow(InvalidAgentDefinitionError);
        expect(() => whatsappModule({ connection: 'bot', leaseTtlMs: 2_147_483_648 } as never)).toThrow(/leaseTtlMs/);
        expect(() => whatsappModule({ connection: 'bot', approvalUrl: 'https://chamvi.example' } as never)).toThrow(/approvalUrl/);
    });

    it('passes answers through to the channel, which checks them', () => {
        expect(() => world({ patch: { answers: {} } })).not.toThrow();
        expect(() => world({ patch: { answers: { timeoutMs: 0 } } })).toThrow(/answers\.timeoutMs/);
    });

    it('needs an approval url or PUBLIC_URL', async () => {
        const w = world({ patch: { approvalUrl: undefined } });

        await expect(w.harness.setup()).rejects.toThrow(/PUBLIC_URL/);
    });

    it('a module with a code policy lists its connection configured, not editable, without a reload hook', async () => {
        const w = world({
            patch: { policy: { senders: [ALICE], groups: [GROUP] } },
            // an earlier deployment left a row: code wins and the store is not read
            stored: { settings: { senders: [MALLORY] } },
        });

        await w.harness.setup();

        const connection = w.connection();

        expect(connection).toMatchObject({
            name: 'bot',
            editable: false,
            deletable: false,
            resolved: {
                state: 'configured',
                values: {
                    senders: [ALICE],
                    groups: [GROUP],
                    requireGroupMention: true,
                },
                sources: { senders: { kind: 'code' } },
            },
        });
        expect(connection.reload).toBeUndefined();

        w.sockets.last().open();
        w.sockets.last().deliver(waMessage({ chat: MALLORY }));
        await settle();
        expect((await w.harness.container.resolve(AppToken.ENGINE).runService.find({})).data).toEqual([]);
    });

    it('an open code policy is configured and not editable', async () => {
        const w = world({ patch: { policy: { open: true } } });

        await w.harness.setup();
        expect(w.connection()).toMatchObject({ editable: false, resolved: { state: 'configured' } });
    });

    it('without a code policy and without a row nobody may write and the connection is not_configured, while the session still pairs', async () => {
        const w = world({ patch: { policy: undefined } });

        await w.harness.setup();
        w.sockets.last().emit('connection.update', { qr: QR });

        expect(w.connection()).toMatchObject({ editable: true, resolved: { state: 'not_configured' } });
        expect(w.handle().status()).toBe('pairing');
        expect(w.handle().widgets()).toEqual([{ kind: 'qr', value: QR }]);

        w.sockets.last().open();
        w.sockets.last().deliver(waMessage({ chat: ALICE }));
        await settle();
        expect((await w.harness.container.resolve(AppToken.ENGINE).runService.find({})).data).toEqual([]);
        expect(w.lines.join('\n')).not.toContain('SECRET-MODULE-QR');
    });

    it.each([
        ['a check', { check: true }],
        // a job has no keyring to resolve: the policy needs none
        ['a job', { mode: 'job' as const }],
    ])('reads the stored policy at setup, also in %s, and acquires nothing there', async (_name, options) => {
        const w = world({
            ...options,
            patch: { policy: undefined },
            stored: { settings: { senders: [ALICE] } },
        });

        await w.harness.setup();
        await settle();

        expect(w.connection().resolved).toMatchObject({ state: 'configured', values: { senders: [ALICE] } });
        expect(w.sockets.sockets).toEqual([]);
        expect(await w.lockService().acquire('connection:bot', 'probe', 1000)).toBeTypeOf('number');
    });

    it('a stored policy the channel refuses lists incomplete with the reason and admits nobody; setup does not fail', async () => {
        const w = world({ patch: { policy: undefined }, stored: { settings: { senders: [ALICE, 'not-a-jid-491'] } } });

        await w.harness.setup();
        expect(w.connection().resolved).toMatchObject({ state: 'incomplete', reason: expect.stringContaining('policy.senders[1]') });
        expect(w.connection().resolved.reason).not.toContain('not-a-jid-491');
        expect(w.lines.join('\n')).not.toContain('not-a-jid-491');

        w.sockets.last().open();
        w.sockets.last().deliver(waMessage({ chat: ALICE }));
        await settle();
        expect((await w.harness.container.resolve(AppToken.ENGINE).runService.find({})).data).toEqual([]);
    });

    it('lists one connection per module behind one provider that is not creatable; the connection is not deletable', async () => {
        const second = whatsappModule({
            connection: 'second',
            name: 'second',
            account: 'second',
            resolveInvoker: () => undefined,
            state: createMemoryState(),
            approvalUrl: () => 'https://chamvi.example/ui/approvals',
            socketFactory: createFakeSockets().factory,
            lookupVersion: async () => WA_VERSION,
        });
        const w = world({ patch: { policy: undefined }, modules: [second] });

        await w.harness.setup();

        const [provider, ...others] = w.types();

        expect(others).toEqual([]);
        expect(provider!.creatable()).toBe(false);
        expect(provider!.definition).toMatchObject({
            type: 'whatsapp',
            label: 'WhatsApp',
            multiple: false,
        });
        expect(provider!.definition.test).toBeUndefined();
        expect(provider!.definition.fields.map((field) => [field.key, field.kind, field.required, field.env]))
            .toEqual([
                ['senders', 'list', undefined, undefined],
                ['groups', 'list', undefined, undefined],
                ['requireGroupMention', 'boolean', undefined, undefined],
            ]);
        expect(provider!.connections().map((connection) => connection.name).sort()).toEqual(['bot', 'second']);
        expect(provider!.connections().every((connection) => !connection.deletable)).toBe(true);
    });
});
