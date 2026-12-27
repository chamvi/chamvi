/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { EntityConflictError, EntityDeadlockError, EntityRelationError } from '@chamvi/errors';
import {
    beforeEach,
    describe,
    expect,
    it,
} from 'vitest';
import { MemoryEntityRepository, MemoryRegistry } from '@chamvi/store-memory';

type Parent = { id: string; name: string };

type Child = { id: string; parentId: string };

type Deferred = { promise: Promise<void>; resolve: () => void };

function deferred(): Deferred {
    const { promise, resolve } = Promise.withResolvers<void>();

    return { promise, resolve };
}

/** Whether the promise is still open once every call that can go on has done so. */
async function isPending(promise: Promise<unknown>): Promise<boolean> {
    let settled = false;

    promise.then(() => {
        settled = true;
    }, () => {
        settled = true;
    });
    await new Promise((resolve) => {
        setImmediate(resolve);
    });

    return !settled;
}

describe('memory transactions', () => {
    let parents: MemoryEntityRepository<Parent>;
    let children: MemoryEntityRepository<Child>;

    beforeEach(() => {
        const registry = new MemoryRegistry();

        parents = new MemoryEntityRepository<Parent>({
            entity: 'parent',
            registry,
            key: ['id'],
            unique: [['name']],
        });
        children = new MemoryEntityRepository<Child>({
            entity: 'child',
            registry,
            key: ['id'],
            references: [{ field: 'parentId', entity: 'parent' }],
        });
    });

    it('a storage error of a write aborts the transaction, also when fn catches it', async () => {
        await parents.save(parents.create({ id: 'p1', name: 'a' }));

        await expect(parents.transaction(async (repository) => {
            await repository.save(repository.create({ id: 'p2', name: 'b' }));

            try {
                await repository.save(repository.create({ id: 'p1', name: 'c' }));
            } catch {
                // swallowed: the transaction stays aborted
            }

            await expect(repository.findOneById('p2')).rejects.toBeInstanceOf(EntityConflictError);
        })).rejects.toBeInstanceOf(EntityConflictError);

        expect(await parents.findOneById('p2')).toBeNull();
    });

    it('the removal of a parent waits for the transaction that inserts a child of it, and is refused then', async () => {
        await parents.save(parents.create({ id: 'p1', name: 'a' }));

        const inserted = deferred();
        const release = deferred();

        const child = children.transaction(async (repository) => {
            await repository.save(repository.create({ id: 'c1', parentId: 'p1' }));
            inserted.resolve();
            await release.promise;
        });

        await inserted.promise;

        const removal = parents.remove((await parents.findOneById('p1'))!).catch((thrown: unknown) => thrown);

        expect(await isPending(removal)).toBe(true);
        release.resolve();
        await child;

        const error = await removal;

        expect(error).toBeInstanceOf(EntityRelationError);
        expect(error).toMatchObject({ entity: 'child', relation: 'parent' });
        expect(await children.findOneById('c1')).toEqual({ id: 'c1', parentId: 'p1' });
    });

    it('a child of a parent that another transaction removes waits for it, and is refused then', async () => {
        await parents.save(parents.create({ id: 'p1', name: 'a' }));

        const removed = deferred();
        const release = deferred();

        const removal = parents.transaction(async (repository) => {
            await repository.remove((await repository.findOneById('p1'))!);
            removed.resolve();
            await release.promise;
        });

        await removed.promise;

        const child = children.save(children.create({ id: 'c1', parentId: 'p1' })).catch((thrown: unknown) => thrown);

        expect(await isPending(child)).toBe(true);
        release.resolve();
        await removal;

        expect(await child).toMatchObject({ entity: 'child', relation: 'parent' });
        expect(await children.findOneById('c1')).toBeNull();
    });

    it('a check without a value is refused too once the transaction ended or was refused a write', async () => {
        const checksOf = (repository: MemoryEntityRepository<Child>) => [
            () => repository.checkUniqueness({}),
            () => repository.validateRelations({}),
            () => repository.upsertMany([]),
        ];
        let bound: MemoryEntityRepository<Child> | undefined;

        await children.transaction(async (repository) => {
            bound = repository;

            for (const check of checksOf(repository)) {
                await check();
            }
        });

        for (const check of checksOf(bound!)) {
            await expect(check()).rejects.toBeInstanceOf(EntityDeadlockError);
        }

        await expect(children.transaction(async (repository) => {
            await repository.save(repository.create({ id: 'c1', parentId: 'missing' })).catch(() => undefined);

            for (const check of checksOf(repository)) {
                await expect(check()).rejects.toBeInstanceOf(EntityRelationError);
            }
        })).rejects.toBeInstanceOf(EntityRelationError);
    });

    it('two transactions writing one unique value end, one with EntityConflictError', async () => {
        const results = await Promise.allSettled([
            parents.save(parents.create({ id: 'p1', name: 'same' })),
            parents.save(parents.create({ id: 'p2', name: 'same' })),
        ]);

        expect(results.map((result) => result.status)).toEqual(['fulfilled', 'rejected']);
        expect((results[1] as PromiseRejectedResult).reason).toBeInstanceOf(EntityConflictError);
        expect(await parents.findManyBy({})).toEqual([{ id: 'p1', name: 'same' }]);
    });

    it('a cycle of three transactions ends one with EntityDeadlockError', async () => {
        for (const id of ['p1', 'p2', 'p3']) {
            await parents.save(parents.create({ id, name: id }));
        }

        const locked = [deferred(), deferred(), deferred()];

        const run = (index: number) => parents.transaction(async (repository) => {
            await repository.findOneById(`p${index + 1}`);
            locked[index]!.resolve();
            await Promise.all(locked.map((item) => item.promise));
            await repository.findOneById(`p${((index + 1) % 3) + 1}`);
        });

        const results = await Promise.allSettled([run(0), run(1), run(2)]);
        const rejected = results.filter((result) => result.status === 'rejected');

        expect(rejected).toHaveLength(1);
        expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(EntityDeadlockError);
    });

    it('two parallel waits of one transaction on one row leave the row free once it ends', async () => {
        await parents.save(parents.create({ id: 'p1', name: 'a' }));

        const locked = deferred();
        const release = deferred();

        const first = parents.transaction(async (repository) => {
            await repository.findOneById('p1');
            locked.resolve();
            await release.promise;
        });

        await locked.promise;

        const second = parents.transaction(async (repository) => {
            await Promise.all([repository.findOneById('p1'), repository.findOneById('p1')]);
        });

        release.resolve();
        await first;
        await second;

        await parents.transaction(async (repository) => {
            await repository.findOneById('p1');
        });
    }, 2000);

    it('a wait of a transaction that ended meanwhile leaves the row free', async () => {
        await parents.save(parents.create({ id: 'p1', name: 'a' }));
        await parents.save(parents.create({ id: 'p2', name: 'b' }));

        const locked = deferred();
        const release = deferred();

        const first = parents.transaction(async (repository) => {
            await repository.findOneById('p2');
            locked.resolve();
            await release.promise;
        });

        await locked.promise;

        await expect(parents.transaction(async (repository) => {
            await Promise.all([
                repository.findOneById('p2'),
                repository.save(repository.create({ id: 'p1', name: 'c' })),
            ]);
        })).rejects.toBeInstanceOf(EntityConflictError);

        release.resolve();
        await first;

        await parents.transaction(async (repository) => {
            await repository.findOneById('p2');
        });
    }, 2000);

    it('a cycle that a lock handoff would close ends one transaction with EntityDeadlockError', async () => {
        await parents.save(parents.create({ id: 'x', name: 'x' }));
        await parents.save(parents.create({ id: 'y', name: 'y' }));

        const xLocked = deferred();
        const yLocked = deferred();
        const releaseX = deferred();
        const secondQueued = deferred();
        const thirdQueued = deferred();

        const first = parents.transaction(async (repository) => {
            await repository.findOneById('x');
            xLocked.resolve();
            await releaseX.promise;
        });

        const third = parents.transaction(async (repository) => {
            await repository.findOneById('y');
            yLocked.resolve();
            await secondQueued.promise;

            // the request on x is in line (or refused) before the call returns
            const onX = repository.findOneById('x');

            thirdQueued.resolve();
            await onX;
        });

        await xLocked.promise;
        await yLocked.promise;

        const second = parents.transaction(async (repository) => {
            const both = Promise.all([repository.findOneById('x'), repository.findOneById('y')]);

            secondQueued.resolve();
            await both;
        });

        const settled = Promise.allSettled([first, second, third]);

        // the third requests x behind the second, then the first ends: x goes to the second
        await thirdQueued.promise;
        releaseX.resolve();

        const results = await settled;
        const rejected = results.filter((result) => result.status === 'rejected');

        expect(rejected).toHaveLength(1);
        expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(EntityDeadlockError);
    }, 2000);

    it('a request beside a lock handoff is refused for no cycle that does not exist', async () => {
        for (const id of ['l', 'm']) {
            await parents.save(parents.create({ id, name: id }));
        }

        const owned = [deferred(), deferred()];
        const queued = [deferred(), deferred()];
        const release = deferred();

        const first = parents.transaction(async (repository) => {
            await repository.findOneById('l');
            owned[0]!.resolve();
            await release.promise;
        });
        const second = parents.transaction(async (repository) => {
            await repository.findOneById('m');
            owned[1]!.resolve();
            await owned[0]!.promise;

            const onL = repository.findOneById('l');

            queued[0]!.resolve();
            await onL;
        });

        await queued[0]!.promise;

        const third = parents.transaction(async (repository) => {
            const onL = repository.findOneById('l');

            queued[1]!.resolve();
            await first;
            // l goes to the second: the third waits for the second only
            await Promise.all([onL, repository.findOneById('m')]);
        });

        await queued[1]!.promise;
        release.resolve();

        await expect(Promise.all([first, second, third])).resolves.toHaveLength(3);
    }, 2000);

    it('a write that reaches the registry after its transaction ended is refused, not lost', async () => {
        const registry = new MemoryRegistry();
        let delayed = false;

        class SlowRepository extends MemoryEntityRepository<Parent> {
            protected override async change<R>(fn: (rows: MemoryEntityRepository<Parent>['rows']) => Promise<R>): Promise<R> {
                if (delayed) {
                    await new Promise((resolve) => {
                        setTimeout(resolve, 10);
                    });
                }

                return super.change(fn);
            }
        }

        const plain = new SlowRepository({
            entity: 'plain',
            registry,
            key: ['id'],
        });

        await plain.save(plain.create({ id: 'p1', name: 'a' }));

        delayed = true;

        let pending!: Promise<unknown>;

        await plain.transaction(async (repository) => {
            const row = (await repository.findOneById('p1'))!;

            repository.merge(row, { name: 'b' });
            // not awaited: the transaction commits before the write lands
            pending = repository.save(row);
        });

        await expect(pending).rejects.toBeInstanceOf(EntityDeadlockError);
        expect(await plain.findOneById('p1')).toEqual({ id: 'p1', name: 'a' });
    }, 2000);

    it('a row is the same across two repositories of one registry', async () => {
        const registry = new MemoryRegistry();
        const first = new MemoryEntityRepository<Parent>({
            entity: 'parent',
            registry,
            key: ['id'],
        });
        const second = new MemoryEntityRepository<Parent>({
            entity: 'parent',
            registry,
            key: ['id'],
        });

        await first.save(first.create({ id: 'p1', name: 'a' }));

        expect(await second.findOneById('p1')).toEqual({ id: 'p1', name: 'a' });
    });

    it('a save of a read row writes the changed fields only', async () => {
        await parents.save(parents.create({ id: 'p1', name: 'a' }));

        const stale = (await parents.findOneById('p1'))!;
        const fresh = (await parents.findOneById('p1'))!;

        parents.merge(fresh, { name: 'b' });
        await parents.save(fresh);
        await parents.save(stale);

        expect(await parents.findOneById('p1')).toEqual({ id: 'p1', name: 'b' });
    });
});
