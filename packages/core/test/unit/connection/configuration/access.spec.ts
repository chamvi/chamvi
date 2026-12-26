/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { describe, expect, it } from 'vitest';
import { Permission } from '@chamvi/access';
import { ErrorCode, ForbiddenError, NotFoundError } from '@chamvi/errors';
import type { ActorContext, IConnectionConfigService } from '@chamvi/core';
import {
    PASSWORD,
    actorOf,
    configWorld,
    declareMail,
    restricted,
} from '../../../utils/connection-config.ts';

const SAVE = {
    settings: { host: 'h' },
    secrets: { set: { password: PASSWORD } },
    revision: 0,
};

type Operation = {
    name: string;
    /** The permission the operation needs. */
    grant: string;
    run: (service: IConnectionConfigService, name: string, actor: ActorContext) => Promise<unknown>;
};

const OPERATIONS: Operation[] = [
    {
        name: 'getOne',
        grant: Permission.CONNECTION_READ,
        run: (service, name, actor) => service.getOne(name, actor),
    },
    {
        name: 'save',
        grant: Permission.CONNECTION_WRITE,
        run: (service, name, actor) => service.save(name, SAVE, actor, 'test'),
    },
    {
        name: 'reset',
        grant: Permission.CONNECTION_WRITE,
        run: (service, name, actor) => service.reset(name, { revision: 0 }, actor, 'test'),
    },
    {
        name: 'delete',
        grant: Permission.CONNECTION_WRITE,
        run: (service, name, actor) => service.delete(name, actor, 'test'),
    },
    {
        name: 'test',
        grant: Permission.CONNECTION_WRITE,
        run: (service, name, actor) => service.test(name, new AbortController().signal, actor),
    },
];

const nobody = actorOf();
const reader = actorOf(Permission.CONNECTION_READ);

function world() {
    return configWorld({ declared: (definition) => [declareMail(definition, 'mail-work')] });
}

async function expectForbidden(promise: Promise<unknown>, permission: string): Promise<void> {
    await expect(promise).rejects.toBeInstanceOf(ForbiddenError);
    await expect(promise).rejects.toMatchObject({ code: 'forbidden', message: `Missing permission "${permission}".` });
}

describe.each(OPERATIONS)('the access to $name', ({ run, grant }) => {
    it('is forbidden for a known name without the grant', async () => {
        await expectForbidden(run(world().service, 'mail-work', nobody), grant);
    });

    it('is forbidden, not not_found, for an unknown name without the grant', async () => {
        await expectForbidden(run(world().service, 'nope', nobody), grant);
    });

    it('is not_found for an unknown name with the grant', async () => {
        const promise = run(world().service, 'nope', actorOf(grant));

        await expect(promise).rejects.toBeInstanceOf(NotFoundError);
        await expect(promise).rejects.toMatchObject({ message: 'The connection "nope" has no configuration.' });
    });

    it('holds a lookup error back until the check passed', async () => {
        const { service } = world();

        await expectForbidden(run(service, 'NOT_VALID', nobody), grant);
        await expect(run(service, 'NOT_VALID', actorOf(grant))).rejects.toMatchObject({ code: ErrorCode.VALIDATION });
    });

    it('is forbidden for a known and for an unknown name with a grant restricted to another type', async () => {
        const { service } = world();
        const foreign = actorOf(restricted(grant, { type: 'calendar' }));

        await expectForbidden(run(service, 'mail-work', foreign), grant);
        await expectForbidden(run(service, 'nope', foreign), grant);
    });
});

describe('the access to getOne', () => {
    it('is granted to a reader, and to a writer', async () => {
        const { service } = world();

        expect(await service.getOne('mail-work', reader)).toMatchObject({ type: 'mail', editable: true });
        expect(await service.getOne('mail-work', actorOf(Permission.CONNECTION_WRITE))).toMatchObject({ type: 'mail', editable: true });
    });
});

describe('the access to save', () => {
    it('validates the body only after the check', async () => {
        const { service } = world();

        await expectForbidden(service.save('mail-work', 'not an object', nobody, 'test'), Permission.CONNECTION_WRITE);
        await expectForbidden(service.save('mail-work', { revision: 'none' }, nobody, 'test'), Permission.CONNECTION_WRITE);
        await expect(service.save('mail-work', 'not an object', actorOf(Permission.CONNECTION_WRITE), 'test')).rejects.toMatchObject({ code: ErrorCode.BAD_REQUEST });
    });

    it('needs write: a reader is forbidden', async () => {
        await expectForbidden(world().service.save('mail-work', SAVE, reader, 'test'), Permission.CONNECTION_WRITE);
    });
});

describe('the access to delete', () => {
    it('needs write: a reader is forbidden', async () => {
        await expectForbidden(world().service.delete('mail-work', reader, 'test'), Permission.CONNECTION_WRITE);
    });
});

describe('the access to test', () => {
    it('needs write: a reader is forbidden', async () => {
        await expectForbidden(world().service.test('mail-work', new AbortController().signal, reader), Permission.CONNECTION_WRITE);
    });
});

describe('the access to create', () => {
    const body = {
        account: 'new',
        settings: { host: 'h' },
        secrets: { password: PASSWORD },
    };

    it('is forbidden before the not_found of the type', async () => {
        const { service } = world();

        await expectForbidden(service.create('mail', body, nobody), Permission.CONNECTION_CREATE);
        await expectForbidden(service.create('nope', body, nobody), Permission.CONNECTION_CREATE);
        await expect(service.create('nope', body, actorOf(Permission.CONNECTION_CREATE))).rejects.toBeInstanceOf(NotFoundError);
    });

    it('validates the body only after the check', async () => {
        const { service } = world();

        await expectForbidden(service.create('mail', null, nobody), Permission.CONNECTION_CREATE);
        await expect(service.create('mail', null, actorOf(Permission.CONNECTION_CREATE))).rejects.toMatchObject({ code: ErrorCode.BAD_REQUEST });
    });

    it('is not covered by a write grant', async () => {
        await expectForbidden(world().service.create('mail', body, actorOf(Permission.CONNECTION_WRITE)), Permission.CONNECTION_CREATE);
    });
});

describe('ConnectionConfigService.list()', () => {
    const NAMES = ['mail-a', 'mail-b'];

    async function listWorld() {
        const world = configWorld({ declared: (definition) => NAMES.map((name) => declareMail(definition, name)) });

        await world.real.create('mail-stored', 'mail', { settings: { host: 'h' } });

        return world;
    }

    async function namesFor(service: IConnectionConfigService, actor: ActorContext): Promise<string[]> {
        return (await service.list(actor)).map((entry) => entry.name);
    }

    it('returns the entries the actor may read, declared and stored; a write grant reads too', async () => {
        const { service } = await listWorld();

        expect(await namesFor(service, actorOf())).toEqual([]);
        expect(await namesFor(service, actorOf(Permission.CONNECTION_CREATE))).toEqual([]);
        expect(await namesFor(service, actorOf(Permission.CONNECTION_READ))).toEqual([...NAMES, 'mail-stored']);
        expect(await namesFor(service, actorOf(Permission.CONNECTION_WRITE))).toEqual([...NAMES, 'mail-stored']);
        expect(await namesFor(service, actorOf(
            restricted(Permission.CONNECTION_READ, { name: 'mail-b' }),
            restricted(Permission.CONNECTION_WRITE, { name: 'mail-stored', type: 'mail' }),
        ))).toEqual(['mail-b', 'mail-stored']);
        expect(await namesFor(service, actorOf(restricted(Permission.CONNECTION_READ, { type: 'calendar' })))).toEqual([]);
    });
});

describe('the reads of the process that loads a connection', () => {
    it('describeStored names the secrets, readStored opens them', async () => {
        const { service, real } = configWorld();

        await real.create('mail-stored', 'mail', { settings: { host: 'h' }, secrets: { set: { password: PASSWORD } } });

        const view = await service.describeStored('mail-stored');

        expect(view).toMatchObject({
            settings: { host: 'h' }, 
            secretsSet: ['password'], 
            revision: 1, 
        });
        expect(JSON.stringify(view)).not.toContain(PASSWORD);
        expect(await service.readStored('mail-stored')).toEqual({
            values: { host: 'h', password: PASSWORD },
            revision: 1,
            generation: view!.generation,
        });
        expect(await service.describeStored('mail-none')).toBeUndefined();
        expect(await service.readStored('mail-none')).toBeUndefined();
    });

    it('are undefined without a config store', async () => {
        const { service, real } = configWorld({ noConfigs: true });

        await real.create('mail-stored', 'mail', { settings: { host: 'h' } });

        expect(await service.describeStored('mail-stored')).toBeUndefined();
        expect(await service.readStored('mail-stored')).toBeUndefined();
    });
});
