/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    beforeEach,
    describe,
    expect,
    it,
} from 'vitest';
import type { IConnectionRepository } from '@chamvi/store';
import { testUuid } from '../fixture/helpers.ts';
import { bytes, connectionOf, entryOf } from './helpers.ts';
import type { ConnectionRepositoryContractInput } from './types.ts';

/**
 * `entries.findKeys`: the keys of one connection starting with a literal
 * prefix, by code point, one bounded page after a given key.
 */
export function describeConnectionEntryKeys(input: ConnectionRepositoryContractInput): void {
    describe('entries.findKeys', () => {
        let connections: IConnectionRepository;
        let wa: string;

        const store = (connectionId: string, label: string, keys: string[]) => connections.entries.upsertMany(
            keys.map((key, index) => connections.entries.create(entryOf(`${label}${index}`, connectionId, key, bytes(index)))),
        );

        beforeEach(async () => {
            ({ repository: connections } = await input.create());
            wa = (await connections.save(connections.create(connectionOf('c1', 'wa')))).id;
        });

        it('returns the keys starting with the prefix by code point, of this connection only', async () => {
            const other = await connections.save(connections.create(connectionOf('c2', 'other')));

            await store(wa, 'e', ['k:b', 'k:\u{1F600}', 'k:\uFFFD', 'k:B', 'k:a', 'k', 'creds', 'x:k:a']);
            await store(other.id, 'x', ['k:other']);

            expect(await connections.entries.findKeys(wa, { prefix: 'k:', limit: 10 }))
                .toEqual(['k:B', 'k:a', 'k:b', 'k:\uFFFD', 'k:\u{1F600}']);
        });

        it('takes the prefix literally: no wildcard, no escape, case sensitive', async () => {
            await store(wa, 'e', ['a_b:1', 'aXb:1', 'A_b:1', 'a%:1', 'abc:1', 'a\\:1', 'a\\_:1', 'a:1']);

            const find = (prefix: string) => connections.entries.findKeys(wa, { prefix, limit: 10 });

            expect(await find('a_b')).toEqual(['a_b:1']);
            expect(await find('a%')).toEqual(['a%:1']);
            expect(await find('a\\')).toEqual(['a\\:1', 'a\\_:1']);
            expect(await find('a\\_')).toEqual(['a\\_:1']);
            expect(await find('%')).toEqual([]);
            expect(await find('_')).toEqual([]);
        });

        it('pages by the last key: at most limit keys, strictly after it, also once that key is gone', async () => {
            await store(wa, 'e', ['k:1', 'k:2', 'k:3', 'k:4', 'l:1']);

            expect(await connections.entries.findKeys(wa, { prefix: 'k:', limit: 2 })).toEqual(['k:1', 'k:2']);

            await connections.entries.removeManyBy({ connectionId: wa, key: ['k:1', 'k:2'] });

            const pageAfter = (after: string) => connections.entries.findKeys(wa, {
                prefix: 'k:',
                after,
                limit: 2,
            });

            expect(await pageAfter('k:2')).toEqual(['k:3', 'k:4']);
            expect(await pageAfter('k:4')).toEqual([]);
            expect(await pageAfter('a')).toEqual(['k:3', 'k:4']);
        });

        it('reads an unknown connection or a malformed id as no keys', async () => {
            await store(wa, 'e', ['k:1']);

            expect(await connections.entries.findKeys(testUuid('missing'), { prefix: 'k:', limit: 10 })).toEqual([]);
            expect(await connections.entries.findKeys('not-a-uuid', { prefix: 'k:', limit: 10 })).toEqual([]);
        });

        it('sees the writes of its transaction and is refused once it ended', async () => {
            let leaked: IConnectionRepository | undefined;

            await connections.transaction(async (repository) => {
                leaked = repository;
                await repository.entries.upsert(repository.entries.create(entryOf('e1', wa, 'k:1', bytes(1))));

                expect(await repository.entries.findKeys(wa, { prefix: 'k:', limit: 10 })).toEqual(['k:1']);
                expect(await connections.entries.findKeys(wa, { prefix: 'k:', limit: 10 })).toEqual([]);
            });

            await expect(leaked!.entries.findKeys(wa, { prefix: 'k:', limit: 10 })).rejects.toThrow();
            expect(await connections.entries.findKeys(wa, { prefix: 'k:', limit: 10 })).toEqual(['k:1']);
        });
    });
}
