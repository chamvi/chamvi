/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ValidationError } from '@chamvi/errors';
import { randomBytes } from 'node:crypto';
import {
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import {
    CONNECTION_ENTRY_KEYS_MAX,
    InvalidRunStateError,
    LeaseLostError,
    createConnectionVault,
    createKeyring,
} from '@chamvi/core';
import { ControllableClock } from '../../utils/clock.ts';
import { createTestServices } from '../../utils/engine.ts';

const value = new Uint8Array([1]);
const settle = () => new Promise<void>((resolve) => {
    setImmediate(resolve);
});

async function open() {
    const clock = new ControllableClock();
    const { connectionService, lockService } = createTestServices({ clock });
    const vault = createConnectionVault({
        connectionService,
        lockService,
        keyring: createKeyring([{ id: 'k1', key: new Uint8Array(randomBytes(32)) }]),
        clock,
    });
    const session = await vault.open('wa', {
        type: 'whatsapp',
        owner: 'o1',
        leaseTtlMs: 3_000,
    });

    return {
        clock,
        connectionService,
        lockService,
        session,
    };
}

/** `count` entries `k:<n>`, zero-padded so their key order is their number. */
const entriesOf = (count: number) => Object.fromEntries(
    Array.from({ length: count }, (_, index) => [`k:${String(index).padStart(5, '0')}`, value]),
);

describe('connection session listKeys', () => {
    it('yields every key of the prefix over bounded pages, reading no value', async () => {
        const { connectionService, session } = await open();
        const entries = entriesOf(CONNECTION_ENTRY_KEYS_MAX * 2 + 1);

        await session.write({ set: { ...entries, creds: value } });

        const pages = vi.spyOn(connectionService, 'findEntryKeys');
        const values = vi.spyOn(connectionService, 'findEntries');

        expect(await Array.fromAsync(session.listKeys('k:'))).toEqual(Object.keys(entries));
        expect(pages.mock.calls.map(([, page]) => page.limit)).toEqual(Array.from({ length: 3 }, () => CONNECTION_ENTRY_KEYS_MAX));
        expect(values).not.toHaveBeenCalled();
        await session.close();
    });

    it('reads no further page once the consumer stops', async () => {
        const { connectionService, session } = await open();

        await session.write({ set: entriesOf(CONNECTION_ENTRY_KEYS_MAX + 1) });

        const pages = vi.spyOn(connectionService, 'findEntryKeys');

        const keys: string[] = [];

        for await (const key of session.listKeys('k:')) {
            keys.push(key);

            if (keys.length === 2) {
                break;
            }
        }

        expect(keys).toEqual(['k:00000', 'k:00001']);
        expect(pages).toHaveBeenCalledTimes(1);
        await session.close();
    });

    it('waits for the writes accepted before it', async () => {
        const { session } = await open();
        const writing = session.write({ set: { 'k:1': value } });

        expect(await Array.fromAsync(session.listKeys('k:'))).toEqual(['k:1']);
        await writing;
        await session.close();
    });

    it('may delete the keys it yields', async () => {
        const { session } = await open();

        await session.write({ set: entriesOf(CONNECTION_ENTRY_KEYS_MAX + 2) });

        for await (const key of session.listKeys('k:')) {
            await session.write({ delete: [key] });
        }

        expect(await Array.fromAsync(session.listKeys('k:'))).toEqual([]);
        await session.close();
    });

    it('refuses a malformed prefix', async () => {
        const { session } = await open();

        await expect(Array.fromAsync(session.listKeys(''))).rejects.toBeInstanceOf(ValidationError);
        await session.close();
    });

    it('throws LeaseLostError for the next key once the lease expired, also within a page', async () => {
        const {
            clock, 
            lockService, 
            session, 
        } = await open();

        await session.write({ set: { 'k:1': value, 'k:2': value } });

        const keys = session.listKeys('k:')[Symbol.asyncIterator]();

        expect(await keys.next()).toEqual({ done: false, value: 'k:1' });

        lockService.renew = async () => false;
        clock.advance(3_000);

        await expect(keys.next()).rejects.toBeInstanceOf(LeaseLostError);
        await expect(Array.fromAsync(session.listKeys('k:'))).rejects.toBeInstanceOf(LeaseLostError);
        await session.close();
    });

    it('throws when the lease is lost or the session closed while a page is read', async () => {
        for (const end of ['lose', 'close'] as const) {
            const {
                clock, 
                connectionService, 
                session, 
            } = await open();

            await session.write({ set: { 'k:1': value } });

            const findEntryKeys = connectionService.findEntryKeys.bind(connectionService);
            const gate = Promise.withResolvers<void>();

            connectionService.findEntryKeys = async (...args) => {
                await gate.promise;

                return findEntryKeys(...args);
            };

            const listing = Array.fromAsync(session.listKeys('k:'));
            const outcome = expect(listing).rejects.toBeInstanceOf(end === 'lose' ? LeaseLostError : InvalidRunStateError);

            await settle();

            if (end === 'lose') {
                clock.advance(3_000);
            } else {
                await session.close();
            }

            gate.resolve();
            await outcome;
            await session.close();
        }
    });
});
