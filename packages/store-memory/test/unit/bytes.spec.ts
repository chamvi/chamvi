/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ArtifactRecord, ConnectionEntryRecord, ConnectionRecord } from '@chamvi/core-kit';
import { describe, expect, it } from 'vitest';
import { MemoryArtifactRepository, MemoryConnectionRepository, MemoryRegistry } from '@chamvi/store-memory';

type StoredRows = { rows: { findManyBy(where: object): Promise<Record<string, unknown>[]> } };

/** The buffer repoly's copy of the row holds: a shared one is not copied by a read. */
async function storedBuffer(repository: unknown, id: string, field: string): Promise<unknown> {
    const [row] = await (repository as StoredRows).rows.findManyBy({ id });

    return (row![field] as Uint8Array).buffer;
}

describe('stored bytes', () => {
    it('an artifact read copies no bytes, readData answers a plain copy', async () => {
        const artifacts = new MemoryArtifactRepository({ registry: new MemoryRegistry() });
        const data = new Uint8Array([1, 2, 3]);

        await artifacts.save(artifacts.create({
            id: 'a', 
            runId: 'r', 
            data, 
        } as ArtifactRecord));
        data[0] = 9;

        expect(await storedBuffer(artifacts, 'a', 'data')).toBeInstanceOf(SharedArrayBuffer);

        const read = (await artifacts.readData('a'))!;

        expect(read).toEqual(new Uint8Array([1, 2, 3]));
        expect(read.buffer).toBeInstanceOf(ArrayBuffer);
        read[0] = 9;
        expect(await artifacts.readData('a')).toEqual(new Uint8Array([1, 2, 3]));
    });

    it('a connection entry is stored shared and read as a plain copy, by every write', async () => {
        const connections = new MemoryConnectionRepository({ registry: new MemoryRegistry() });
        const entry = (id: string) => ({
            id,
            connectionId: 'c',
            key: id,
            value: new Uint8Array([1, 2, 3]),
        } as ConnectionEntryRecord);

        await connections.save(connections.create({ id: 'c', name: 'c' } as ConnectionRecord));
        await connections.entries.save(connections.entries.create(entry('inserted')));
        await connections.entries.upsert(entry('upserted'));
        await connections.entries.save(connections.entries.create(entry('saved')));

        const saved = (await connections.entries.findOneById('saved'))!;

        connections.entries.merge(saved, { value: new Uint8Array([4]) });
        await connections.entries.save(saved);
        expect((await connections.entries.findOneById('saved'))!.value).toEqual(new Uint8Array([4]));

        for (const id of ['inserted', 'upserted', 'saved']) {
            expect(await storedBuffer(connections.entries, id, 'value')).toBeInstanceOf(SharedArrayBuffer);

            const { value } = (await connections.entries.findOneById(id))!;

            expect(value.buffer).toBeInstanceOf(ArrayBuffer);
            value[0] = 9;
            expect((await connections.entries.findOneById(id))!.value[0]).not.toBe(9);
        }
    });
});
