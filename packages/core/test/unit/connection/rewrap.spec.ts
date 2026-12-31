/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
    ConnectionChangedError,
    RepositoryNotFoundError,
    createConnectionConfigStore,
    createConnectionVault,
    createKeyring,
    rewrapConnectionKeys,
} from '@chamvi/core';
import type {
    ConnectionRewrap,
    ConnectionRewrapOptions,
    IConnectionService,
    IKeyring,
} from '@chamvi/core';
import { ControllableClock } from '../../utils/clock.ts';
import { createTestServices } from '../../utils/engine.ts';

const bytes = (value: string) => new TextEncoder().encode(value);

const setup = () => {
    const clock = new ControllableClock();
    const { connectionService: connections, lockService } = createTestServices({ clock });
    const k1 = { id: 'k1', key: new Uint8Array(randomBytes(32)) };
    const k2 = { id: 'k2', key: new Uint8Array(randomBytes(32)) };
    const old = createKeyring([k1]);
    const rotated = createKeyring([k2, k1]);
    const next = createKeyring([k2]);
    const on = (keyring: IKeyring) => ({
        config: createConnectionConfigStore({
            connectionService: connections,
            lockService,
            clock,
            keyring: () => keyring,
        }),
        vault: createConnectionVault({
            connectionService: connections,
            lockService,
            keyring,
            clock,
        }),
    });

    return {
        clock,
        connections,
        lockService,
        old,
        rotated,
        next,
        on,
    };
};

/** Every result of a rewrap. */
async function rewrapAll(options: Omit<ConnectionRewrapOptions, 'onResult'>): Promise<ConnectionRewrap[]> {
    const results: ConnectionRewrap[] = [];

    await rewrapConnectionKeys({
        ...options,
        onResult: (result) => {
            results.push(result); 
        }, 
    });

    return results;
}

/** The service, running `before` once ahead of the next key write. */
function interrupted(connections: IConnectionService, before: () => Promise<unknown>): IConnectionService {
    let pending: (() => Promise<unknown>) | undefined = before;

    return new Proxy(connections, {
        get(target, property) {
            const value: unknown = Reflect.get(target, property);

            if (typeof value !== 'function') {
                return value;
            }

            return async (...args: unknown[]) => {
                if (property === 'rewrapKey' && pending) {
                    const run = pending;

                    pending = undefined;
                    await run();
                }

                return Reflect.apply(value, target, args) as unknown;
            };
        },
    });
}

describe('rewrapConnectionKeys', () => {
    it('wraps every data key under the active key, so the old one can go, and changes nothing else', async () => {
        const {
            clock, 
            connections, 
            old, 
            rotated, 
            next, 
            on,
        } = setup();

        await on(old).config.create('mail', 'mail', { settings: { host: 'h' }, secrets: { set: { password: 'pw' } } });
        await on(old).config.create('plain', 'mail', { settings: { host: 'p' } });

        const before = await connections.findConfig('mail');
        const row = await connections.findOneOrFail('mail');

        clock.advance(5_000);
        expect(await rewrapAll({ connectionService: connections, keyring: rotated })).toEqual([
            {
                name: 'mail', 
                keyId: 'k1', 
                status: 'rewrapped', 
            },
            {
                name: 'plain', 
                keyId: 'k1', 
                status: 'rewrapped', 
            },
        ]);

        const after = await connections.findConfig('mail');

        expect(after?.keyId).toBe('k2');
        expect(after?.wrappedKey).not.toEqual(before?.wrappedKey);
        // the revision and the generation tell a reload and a save what changed: nothing did
        expect({
            ...after, 
            keyId: '', 
            wrappedKey: '', 
        }).toEqual({
            ...before, 
            keyId: '', 
            wrappedKey: '', 
        });
        expect((await connections.findOneOrFail('mail')).updatedAt).toEqual(row.updatedAt);
        expect((await on(next).config.read('mail'))?.values).toEqual({ host: 'h', password: 'pw' });
    });

    it('leaves rows under the active key alone', async () => {
        const {
            connections, 
            old, 
            rotated, 
            on,
        } = setup();

        await on(old).config.create('mail', 'mail', {});
        await rewrapAll({ connectionService: connections, keyring: rotated });

        const before = await connections.findOneOrFail('mail');

        expect(await rewrapAll({ connectionService: connections, keyring: rotated })).toEqual([
            {
                name: 'mail', 
                keyId: 'k2', 
                status: 'active', 
            },
        ]);
        expect(await connections.findOneOrFail('mail')).toEqual(before);
    });

    it('reports a data key that does not open, leaves it and goes on with the others', async () => {
        const {
            connections, 
            old, 
            rotated, 
            on,
        } = setup();
        const lost = createKeyring([{ id: 'k0', key: new Uint8Array(randomBytes(32)) }]);
        const imposter = createKeyring([{ id: 'k2', key: new Uint8Array(randomBytes(32)) }]);

        await on(lost).config.create('a', 'mail', {});
        await on(imposter).config.create('b', 'mail', {});
        await on(old).config.create('c', 'mail', {});

        const before = await connections.findOneOrFail('a');

        expect(await rewrapAll({ connectionService: connections, keyring: rotated })).toEqual([
            {
                name: 'a', 
                keyId: 'k0', 
                status: 'unreadable', 
            },
            // names the active key, sealed under other bytes
            {
                name: 'b', 
                keyId: 'k2', 
                status: 'unreadable', 
            },
            {
                name: 'c', 
                keyId: 'k1', 
                status: 'rewrapped', 
            },
        ]);
        expect(await connections.findOneOrFail('a')).toEqual(before);
    });

    it('an open session keeps writing, and its entries open under the new key', async () => {
        const {
            connections, 
            old, 
            rotated, 
            next, 
            on,
        } = setup();
        const session = await on(old).vault.open('wa', { type: 'whatsapp', owner: 'o1' });

        await session.write({ set: { creds: bytes('one') } });
        await session.flush();
        // no lease is taken: the session holds it
        expect(await rewrapAll({ connectionService: connections, keyring: rotated }))
            .toEqual([{
                name: 'wa', 
                keyId: 'k1', 
                status: 'rewrapped', 
            }]);
        await session.write({ set: { later: bytes('two') } });
        await session.flush();
        expect((await connections.findOneOrFail('wa')).keyId).toBe('k2');
        await session.close();

        const reopened = await on(next).vault.open('wa', { type: 'whatsapp', owner: 'o2' });

        expect(await reopened.readOne('creds')).toEqual(bytes('one'));
        expect(await reopened.readOne('later')).toEqual(bytes('two'));
        await reopened.close();
    });

    it('a recreate between the read and the write wins: its new key is rewrapped, never replaced by the old one', async () => {
        const {
            connections, 
            old, 
            rotated, 
            next, 
            on,
        } = setup();

        await on(old).config.create('wa', 'whatsapp', {});

        const service = interrupted(connections, async () => {
            const session = await on(old).vault.open('wa', {
                type: 'whatsapp', 
                owner: 'o1', 
                recreate: true, 
            });

            await session.write({ set: { creds: bytes('fresh') } });
            await session.close();
        });

        expect(await rewrapAll({ connectionService: service, keyring: rotated }))
            .toEqual([{
                name: 'wa', 
                keyId: 'k1', 
                status: 'rewrapped', 
            }]);

        const session = await on(next).vault.open('wa', { type: 'whatsapp', owner: 'o2' });

        expect(await session.readOne('creds')).toEqual(bytes('fresh'));
        await session.close();
    });

    it('a save between the read and the write keeps both', async () => {
        const {
            connections, 
            old, 
            rotated, 
            next, 
            on,
        } = setup();
        const { config } = on(old);

        await config.create('mail', 'mail', { secrets: { set: { password: 'pw' } } });

        const service = interrupted(connections, () => config.update('mail', { secrets: { set: { token: 'tk' } } }));

        await rewrapAll({ connectionService: service, keyring: rotated });
        expect((await on(next).config.read('mail'))?.values).toEqual({ password: 'pw', token: 'tk' });
    });

    it('skips a connection deleted meanwhile', async () => {
        const {
            connections, 
            old, 
            rotated, 
            on,
        } = setup();

        await on(old).config.create('mail', 'mail', {});

        const service = interrupted(connections, () => connections.delete('mail'));

        expect(await rewrapAll({ connectionService: service, keyring: rotated })).toEqual([]);
        expect(await connections.find()).toEqual([]);
    });

    it('hands out what is done before a failure further on', async () => {
        const {
            connections, 
            old, 
            rotated, 
            on,
        } = setup();

        await on(old).config.create('a', 'mail', {});
        await on(old).config.create('b', 'mail', {});

        const down = new Error('store down');
        const results: ConnectionRewrap[] = [];

        await expect(rewrapConnectionKeys({
            connectionService: {
                find: () => connections.find(),
                findOne: (name) => connections.findOne(name),
                rewrapKey: (name, ...rest) => (name === 'b' ? Promise.reject(down) : connections.rewrapKey(name, ...rest)),
            },
            keyring: rotated,
            onResult: (result) => {
                results.push(result); 
            },
        })).rejects.toBe(down);
        expect(results).toEqual([{
            name: 'a', 
            keyId: 'k1', 
            status: 'rewrapped', 
        }]);
    });
});

describe('ConnectionService.rewrapKey', () => {
    it('refuses another stored key and an absent connection, writing nothing', async () => {
        const {
            connections, 
            old, 
            on, 
        } = setup();

        await on(old).config.create('mail', 'mail', {});

        const before = await connections.findOneOrFail('mail');
        const key = { keyId: 'k2', wrapped: new Uint8Array([1]) };

        await expect(connections.rewrapKey('mail', key, { wrappedKey: new Uint8Array([9]) }))
            .rejects.toBeInstanceOf(ConnectionChangedError);
        await expect(connections.rewrapKey('gone', key, { wrappedKey: before.wrappedKey }))
            .rejects.toBeInstanceOf(RepositoryNotFoundError);
        expect(await connections.findOneOrFail('mail')).toEqual(before);
    });
});
