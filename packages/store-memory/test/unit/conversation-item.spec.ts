/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ConversationItemRecord, ConversationRecord, Run } from '@chamvi/core-kit';
import { describe, expect, it } from 'vitest';
import { MemoryConversationRepository, MemoryRegistry, MemoryRunRepository } from '@chamvi/store-memory';

function itemOf(id: string, key: string): ConversationItemRecord {
    return {
        id,
        scopeId: 'c',
        runId: 'r',
        generation: 0,
        key,
    } as ConversationItemRecord;
}

describe('memory conversation items', () => {
    it('an upsert that waited for the insert of the same item keeps its id and place', async () => {
        const registry = new MemoryRegistry();
        const conversations = new MemoryConversationRepository({ registry });
        const runs = new MemoryRunRepository({ registry });

        await runs.save(runs.create({ id: 'r' } as Run));
        await conversations.save(conversations.create({ id: 'c', key: 'c' } as ConversationRecord));

        const { promise: stored, resolve: markStored } = Promise.withResolvers<void>();
        const { promise: released, resolve: release } = Promise.withResolvers<void>();

        const first = conversations.transaction(async (repository) => {
            await repository.items.upsert(itemOf('1', 'a'));
            await repository.items.upsert(itemOf('2', 'b'));
            markStored();
            await released;
        });

        await stored;

        const second = conversations.items.upsert(itemOf('3', 'a'));

        release();
        await first;

        const before = (await conversations.items.findOneById('2')) as ConversationItemRecord & { sequence: number };
        const replaced = await second as ConversationItemRecord & { sequence: number };

        expect(replaced.id).toBe('1');
        expect(replaced.sequence).toBeLessThan(before.sequence);
    });

    it('an upsert under the id of another item is refused and ends the transaction', async () => {
        const registry = new MemoryRegistry();
        const conversations = new MemoryConversationRepository({ registry });
        const runs = new MemoryRunRepository({ registry });

        await runs.save(runs.create({ id: 'r' } as Run));
        await conversations.save(conversations.create({ id: 'c', key: 'c' } as ConversationRecord));
        await conversations.items.upsert(itemOf('1', 'a'));

        await expect(conversations.transaction(async (repository) => {
            await repository.items.upsert(itemOf('2', 'b'));
            await repository.items.upsert(itemOf('1', 'c')).catch(() => undefined);
        })).rejects.toMatchObject({ code: 'entity_conflict', entity: 'conversation_item' });

        expect(await conversations.items.findManyBy({ scopeId: 'c' })).toHaveLength(1);
    });
});
