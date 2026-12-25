/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { Permission } from '@chamvi/access';
import { ConflictError, ForbiddenError, NotFoundError } from '@chamvi/errors';
import {
    ConnectionChangedError,
    ConnectionHeldError,
    InvalidAgentDefinitionError,
    createKeyring,
} from '@chamvi/core';
import type { ActorContext, ConnectionConfigService } from '@chamvi/core';
import {
    PASSWORD,
    actorOf,
    admin,
    configWorld,
    declareMail,
    issuesOf,
    mailDefinition,
    rejectionOf,
    restricted,
} from '../../../utils/connection-config.ts';

const NAME = 'mail-work';
const OWNER = 'http:someone';
const STORED = { settings: { host: 'h' }, secrets: { set: { password: PASSWORD } } };

/** `mail-work` declared and stored; its secrets no longer open unless `readable`. */
async function storedWorld(options: Parameters<typeof configWorld>[0] = {}, readable = false) {
    const world = configWorld({ declared: (definition) => [declareMail(definition, NAME)], ...options });

    await world.real.create(NAME, 'mail', STORED);

    if (!readable) {
        world.rotateKeyring();
    }

    return world;
}

/** A reset as the dashboard sends it: with the state of the view just read. */
async function resetAsForm(service: ConnectionConfigService, body: Record<string, unknown> = {}, actor: ActorContext = admin) {
    const { revision, generation } = await service.getOne(NAME, admin);

    return service.reset(NAME, {
        revision, 
        generation, 
        ...body, 
    }, actor, OWNER);
}

describe('resetting', () => {
    it('reset answers the view with no stored secret and the revision bumped', async () => {
        const {
            connections, 
            service, 
            real, 
        } = await storedWorld();
        const before = await connections.findOneOrFail(NAME);
        const view = await resetAsForm(service);

        expect(view).toMatchObject({
            state: 'incomplete',
            missing: ['Password'],
            settings: { host: 'h' },
            revision: 2,
            generation: before.id,
            restartRequired: true,
        });
        expect(view.fields.find((field) => field.key === 'password')).toEqual({
            key: 'password', 
            source: { kind: 'unset' }, 
            set: false, 
        });
        // readable again, and a save of the secret needs nothing else
        expect((await real.read(NAME))!.values).toEqual({ host: 'h' });
        expect(await service.save(NAME, {
            secrets: { set: { password: 'typed-again' } },
            revision: view.revision,
            generation: view.generation,
        }, admin, OWNER)).toMatchObject({ state: 'configured', revision: 3 });
    });

    it('is applied by a reload hook as any save', async () => {
        const { service } = await storedWorld({ reload: async () => undefined });

        expect(await resetAsForm(service)).toMatchObject({ applying: true, restartRequired: false });
    });

    it('reset is ForbiddenError without chamvi_connection_write, before the NotFoundError of an unknown name', async () => {
        const { connections, service } = await storedWorld();
        const before = await connections.findConfig(NAME);
        const reader = actorOf(Permission.CONNECTION_READ, restricted(Permission.CONNECTION_WRITE, { type: 'calendar' }));

        await expect(resetAsForm(service, {}, reader)).rejects.toBeInstanceOf(ForbiddenError);
        await expect(service.reset('nope', { revision: 0 }, reader, OWNER)).rejects.toBeInstanceOf(ForbiddenError);
        await expect(service.reset('nope', { revision: 0 }, admin, OWNER)).rejects.toBeInstanceOf(NotFoundError);
        expect(await connections.findConfig(NAME)).toEqual(before);
    });

    it('reset of a connection set in code is a ConflictError', async () => {
        const { connections, service } = await storedWorld({ declared: (definition) => [declareMail(definition, NAME, {}, { editable: false })] });
        const before = await connections.findConfig(NAME);
        const error = await rejectionOf(resetAsForm(service));

        expect(error).toBeInstanceOf(ConflictError);
        expect(error.message).toBe(`The connection "${NAME}" is set in code and cannot be edited here.`);
        expect(await connections.findConfig(NAME)).toEqual(before);
    });

    it('reset with another revision or generation is ConnectionChangedError', async () => {
        const { service, real } = await storedWorld();
        const { revision, generation } = await service.getOne(NAME, admin);

        await expect(resetAsForm(service, { generation: 'another-row' })).rejects.toBeInstanceOf(ConnectionChangedError);
        await expect(resetAsForm(service, { generation: undefined })).rejects.toBeInstanceOf(ConnectionChangedError);

        await service.reset(NAME, { revision, generation }, admin, OWNER);
        // the second click of a double click
        await expect(service.reset(NAME, { revision, generation }, admin, OWNER)).rejects.toBeInstanceOf(ConnectionChangedError);
        expect((await real.describe(NAME))!.revision).toBe(2);
    });

    it('a save that lands after the check refuses the reset', async () => {
        const { service, real } = await storedWorld({
            configs: (store) => ({
                ...store,
                reset: async (...args) => {
                    await store.update(NAME, { settings: { host: 'saved-meanwhile' } });

                    return store.reset(...args);
                },
            }),
        });

        await expect(resetAsForm(service)).rejects.toBeInstanceOf(ConnectionChangedError);
        expect(await real.describe(NAME)).toMatchObject({ settings: { host: 'saved-meanwhile' }, secretsSet: ['password'] });
    });

    it('reset of a readable row is the ConflictError "... can be read: there is nothing to reset." and changes nothing', async () => {
        const {
            connections, 
            service, 
            real, 
        } = await storedWorld({}, true);
        const before = await connections.findConfig(NAME);
        const error = await rejectionOf(resetAsForm(service));

        expect(error).toBeInstanceOf(ConflictError);
        expect(error.message).toBe(`The stored secrets of the connection "${NAME}" can be read: there is nothing to reset.`);
        expect(await connections.findConfig(NAME)).toEqual(before);
        expect((await real.read(NAME))!.values).toEqual({ host: 'h', password: PASSWORD });
    });

    it('reset of a declared connection without a row is the ConflictError "... has nothing stored to reset."', async () => {
        const { connections, service } = configWorld({ declared: (definition) => [declareMail(definition, NAME)] });
        const error = await rejectionOf(resetAsForm(service));

        expect(error).toBeInstanceOf(ConflictError);
        expect(error.message).toBe(`The connection "${NAME}" has nothing stored to reset.`);
        expect(await connections.findOne(NAME)).toBeUndefined();
    });

    it('reset while the lease is held is ConnectionHeldError and changes nothing', async () => {
        const {
            connections, 
            lockService, 
            service, 
        } = await storedWorld();
        const before = await connections.findConfig(NAME);

        await lockService.acquire(`connection:${NAME}`, 'session', 60_000);

        await expect(resetAsForm(service)).rejects.toBeInstanceOf(ConnectionHeldError);
        expect(await connections.findConfig(NAME)).toEqual(before);
    });

    it('reset of a type without a secret field is a ConflictError and keeps the session: that has its own reset', async () => {
        const definition = mailDefinition({ fields: mailDefinition().fields.filter((field) => field.kind !== 'secret') });
        const world = configWorld({ definition, declared: () => [declareMail(definition, NAME)] });

        await world.real.create(NAME, 'mail', { settings: { host: 'h' } });
        world.rotateKeyring();

        const before = await world.connections.findOneOrFail(NAME);

        await expect(resetAsForm(world.service)).rejects.toMatchObject({
            code: 'conflict',
            message: `The connection "${NAME}" has no secret in its configuration: there is nothing to reset here.`,
        });
        // the wrapped key is the one the session's entries are sealed under
        expect(await world.connections.findOneOrFail(NAME)).toEqual(before);
    });

    it('reset without ENCRYPTION_KEYS is a ConflictError naming the variable', async () => {
        let keyring: ReturnType<typeof createKeyring> | undefined = createKeyring([{ id: 'k1', key: new Uint8Array(32) }]);
        const { connections, service } = await storedWorld({
            keyring: () => {
                if (!keyring) {
                    throw new InvalidAgentDefinitionError('ENCRYPTION_KEYS is not set.');
                }

                return keyring;
            },
        });
        const before = await connections.findConfig(NAME);

        keyring = undefined;

        const error = await rejectionOf(resetAsForm(service));

        expect(error).toBeInstanceOf(ConflictError);
        expect(error.message).toBe('ENCRYPTION_KEYS is not set.');
        expect(await connections.findConfig(NAME)).toEqual(before);
    });

    it('reset reads only revision and generation of the body', async () => {
        const { service, real } = await storedWorld();

        await resetAsForm(service, { settings: { host: 'other' }, secrets: { set: { password: PASSWORD } } });

        expect(await real.describe(NAME)).toMatchObject({
            settings: { host: 'h' }, 
            secretsSet: [], 
            revision: 2, 
        });
    });

    it('refuses a body without a revision, after the check', async () => {
        const { service } = await storedWorld();

        expect(await issuesOf(service.reset(NAME, {}, admin, OWNER))).toEqual([[['revision'], 'must be a non-negative integer']]);
        await expect(service.reset(NAME, 'not an object', admin, OWNER)).rejects.toMatchObject({ code: 'bad_request' });
        await expect(service.reset(NAME, 'not an object', actorOf(), OWNER)).rejects.toBeInstanceOf(ForbiddenError);
    });

    it('hands the owner to the store', async () => {
        const owners = vi.fn<(owner: string) => void>();
        const { service } = await storedWorld({
            configs: (store) => ({
                ...store,
                reset: async (name, owner, ...rest) => {
                    owners(owner);

                    return store.reset(name, owner, ...rest);
                },
            }),
        });

        await resetAsForm(service);

        expect(owners.mock.calls).toEqual([[OWNER]]);
    });

    it('is the no-store ConflictError on a service without a store, after the check', async () => {
        const { service } = configWorld({ noConfigs: true, declared: (definition) => [declareMail(definition, NAME)] });

        await expect(service.reset(NAME, { revision: 0 }, actorOf(), OWNER)).rejects.toBeInstanceOf(ForbiddenError);
        await expect(service.reset(NAME, { revision: 0 }, admin, OWNER)).rejects.toMatchObject({
            code: 'conflict',
            message: 'This app stores no connections: its settings come from the environment or code.',
        });
    });
});
