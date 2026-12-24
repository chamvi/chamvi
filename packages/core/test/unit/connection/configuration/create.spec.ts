/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { describe, expect, it } from 'vitest';
import { Permission } from '@chamvi/access';
import { ConflictError, ForbiddenError, NotFoundError } from '@chamvi/errors';
import { ConnectionChangedError } from '@chamvi/core';
import type { ConnectionTypeDefinition } from '@chamvi/core';
import {
    PASSWORD,
    actorOf,
    configWorld,
    declareMail,
    issuesOf,
    mailDefinition,
    rejectionOf,
    restricted,
    shownOf,
} from '../../../utils/connection-config.ts';

const NO_STORE = 'This app stores no connections: its settings come from the environment or code.';
const TAKEN = 'The connection "mail-work" already exists.';
const DUPLICATE = 'An account with the same identity already exists.';
const NOT_CREATABLE = 'Accounts of the type "mail" cannot be added here.';
const BODY = {
    account: 'work',
    settings: { host: 'imap.example' },
    secrets: { password: PASSWORD },
};
const creator = actorOf(Permission.CONNECTION_CREATE);

async function expectConflict(promise: Promise<unknown>, message: string): Promise<void> {
    await expect(promise).rejects.toBeInstanceOf(ConflictError);
    await expect(promise).rejects.toMatchObject({ code: 'conflict', message });
}

describe('creating', () => {
    it('a connection write grant cannot create', async () => {
        const { service, connections } = configWorld();

        await expect(service.create('mail', BODY, actorOf(Permission.CONNECTION_WRITE))).rejects.toBeInstanceOf(ForbiddenError);
        expect(await connections.findOne('mail-work')).toBeUndefined();
    });

    it('a create grant restricted to another type cannot create, one restricted to this type can', async () => {
        const { service } = configWorld();
        const calendar = service.create('mail', BODY, actorOf(restricted(Permission.CONNECTION_CREATE, { type: 'calendar' })));

        await expect(calendar).rejects.toBeInstanceOf(ForbiddenError);
        await expect(calendar).rejects.toMatchObject({ message: 'Missing permission "chamvi_connection_create".' });
        expect(await service.create('mail', BODY, actorOf(restricted(Permission.CONNECTION_CREATE, { type: 'mail' }))))
            .toMatchObject({ name: 'mail-work' });
    });

    it('a write grant restricted by type reads and edits only that type\'s accounts', async () => {
        const { service } = configWorld({ declared: (definition) => [declareMail(definition, 'mail-work', { MAIL_HOST: 'h', MAIL_PASSWORD: 'p' })] });
        const mail = actorOf(restricted(Permission.CONNECTION_WRITE, { type: 'mail' }));
        const calendar = actorOf(restricted(Permission.CONNECTION_WRITE, { type: 'calendar' }));

        expect(await service.getOne('mail-work', mail)).toMatchObject({ type: 'mail' });
        await expect(service.getOne('mail-work', calendar)).rejects.toBeInstanceOf(ForbiddenError);
        // an unknown name is refused like a foreign one, so a restricted grant cannot probe names
        await expect(service.getOne('nope', mail)).rejects.toBeInstanceOf(ForbiddenError);
    });

    it('refuses a duplicate uniqueId', async () => {
        const { service, real } = configWorld();

        await real.create('mail-a', 'mail', { settings: { host: 'imap.example' } });

        await expectConflict(service.create('mail', BODY, creator), DUPLICATE);
    });

    it('refuses a duplicate uniqueId of a declared connection', async () => {
        const { service } = configWorld({ declared: (definition) => [declareMail(definition, 'mail-env', { MAIL_HOST: 'imap.example', MAIL_PASSWORD: 'x' })] });

        await expectConflict(service.create('mail', BODY, creator), DUPLICATE);
    });

    it('multiple:false refuses create', async () => {
        const { service, connections } = configWorld({ definition: mailDefinition({ multiple: false }) });

        await expectConflict(service.create('mail', BODY, creator), NOT_CREATABLE);
        expect(await connections.findOne('mail-work')).toBeUndefined();
    });

    it('refuses a type that is not creatable and a store without connections', async () => {
        await expectConflict(configWorld({ creatable: false }).service.create('mail', BODY, creator), NOT_CREATABLE);
        await expectConflict(configWorld({ noConfigs: true }).service.create('mail', BODY, creator), NO_STORE);
    });

    it('refuses an unknown type as not found', async () => {
        const promise = configWorld().service.create('nope', BODY, creator);

        await expect(promise).rejects.toBeInstanceOf(NotFoundError);
        await expect(promise).rejects.toMatchObject({ message: 'The connection type "nope" does not exist.' });
    });

    it('refuses a taken name', async () => {
        const { service, real } = configWorld();

        await real.create('mail-work', 'mail', { settings: { host: 'other' } });

        await expectConflict(service.create('mail', BODY, creator), TAKEN);
    });

    it('refuses an account clashing with a declared name', async () => {
        const { service } = configWorld({ declared: (definition) => [declareMail(definition, 'mail-work')] });

        await expectConflict(service.create('mail', BODY, creator), TAKEN);
    });

    it('repairs a row a crashed create left without config', async () => {
        const {
            service, 
            connections, 
            real, 
        } = configWorld();

        await real.create('mail-work', 'mail', {});

        expect(await service.create('mail', BODY, creator)).toMatchObject({ name: 'mail-work', state: 'configured' });
        expect((await real.read('mail-work'))?.values.password).toBe(PASSWORD);
        expect((await connections.findConfig('mail-work'))?.revision).toBe(1);
    });

    it('refuses to repair a bare row of another type', async () => {
        const { service, real } = configWorld();

        await real.create('mail-work', 'whatsapp', {});

        await expectConflict(service.create('mail', BODY, creator), TAKEN);
    });

    it('refuses an invalid account and a missing required field', async () => {
        const { service, connections } = configWorld();

        await expect(service.create('mail', { ...BODY, account: 'NOT VALID' }, creator)).rejects.toMatchObject({ code: 'validation_error' });
        expect(await issuesOf(service.create('mail', { account: 'work', settings: { host: 'h' } }, creator)))
            .toEqual([[['secrets', 'set', 'password'], 'is required']]);
        // the account fits its own bound, the name it builds does not
        await expect(service.create('mail', { ...BODY, account: 'x'.repeat(64) }, creator)).rejects.toMatchObject({ code: 'validation_error' });
        expect(await connections.find()).toEqual([]);
    });
});

describe('two creates of one account at once', () => {
    const first = {
        account: 'work',
        settings: { host: 'first.test' },
        secrets: { password: 'first-secret', token: 'first-token' },
    };
    const second = {
        account: 'work',
        settings: { host: 'second.test', port: 2 },
        secrets: { password: 'second-secret' },
    };

    function tokenDefinition(): ConnectionTypeDefinition {
        const base = mailDefinition();

        return {
            ...base,
            fields: [...base.fields, {
                key: 'token',
                label: 'Token',
                kind: 'secret',
            }],
        };
    }

    it('a create arriving between the row and its config wins alone: the first is refused', async () => {
        const {
            service, 
            connections, 
            real, 
        } = configWorld({ definition: tokenDefinition() });
        const writeConfig = connections.writeConfig.bind(connections);
        let racing: Promise<unknown> | undefined;

        connections.writeConfig = async (...args) => {
            if (!racing) {
                // the first create inserted its row and has not written its config yet
                racing = service.create('mail', second, creator);
                await racing;
            }

            return writeConfig(...args);
        };

        await expect(service.create('mail', first, creator)).rejects.toBeInstanceOf(ConnectionChangedError);
        expect(await racing).toMatchObject({ name: 'mail-work' });
        expect((await real.read('mail-work'))?.values).toEqual({
            host: 'second.test',
            port: 2,
            password: 'second-secret',
        });
    });

    it('a repair that read the bare row before the first create wrote is refused', async () => {
        let repairing = false;
        const { service, real } = configWorld({
            definition: tokenDefinition(),
            configs: (store) => ({
                create: async (...args) => {
                    const created = await store.create(...args);

                    repairing = !created;

                    return created;
                },
                read: (...args) => store.read(...args),
                update: (...args) => store.update(...args),
                delete: (...args) => store.delete(...args),
                describe: async (name) => {
                    const view = await store.describe(name);

                    if (repairing) {
                        // the repair read revision 0; the create in flight writes before the repair does
                        repairing = false;
                        await store.update('mail-work', { settings: first.settings, secrets: { set: first.secrets } });
                    }

                    return view;
                },
            }),
        });

        await real.create('mail-work', 'mail', {});

        await expect(service.create('mail', second, creator)).rejects.toBeInstanceOf(ConnectionChangedError);
        expect((await real.read('mail-work'))?.values).toEqual({
            host: 'first.test',
            password: 'first-secret',
            token: 'first-token',
        });
    });
});

describe('the create rules hold with no HTTP in front', () => {
    it('no rejected create holds a submitted value', async () => {
        const { service, connections } = configWorld();
        const bodies: unknown[] = [
            // of the wrong kind, no string, and under an unknown key, in the settings and in the secrets
            { ...BODY, settings: { host: 'h', port: PASSWORD } },
            { ...BODY, settings: { host: 'h', password: PASSWORD } },
            { ...BODY, settings: { host: 'h', [PASSWORD]: PASSWORD } },
            { ...BODY, secrets: { password: [PASSWORD] } },
            { ...BODY, secrets: { password: PASSWORD, [PASSWORD]: PASSWORD } },
            // refused by the body's own shape
            { ...BODY, account: [PASSWORD] },
            { ...BODY, settings: PASSWORD },
            { ...BODY, secrets: PASSWORD },
        ];

        for (const body of bodies) {
            // issuesOf scans the message and the issues for the value
            expect(await issuesOf(service.create('mail', body, creator))).not.toEqual([]);
        }

        for (const body of [PASSWORD, { ...BODY, account: PASSWORD.repeat(4) }]) {
            expect(shownOf(await rejectionOf(service.create('mail', body, creator)))).not.toContain(PASSWORD);
        }

        expect(await connections.find()).toEqual([]);
    });

    it('a create on a service without a store is the no-store ConflictError, after the check and the type lookup', async () => {
        const { service } = configWorld({ noConfigs: true });

        await expect(service.create('mail', BODY, actorOf())).rejects.toBeInstanceOf(ForbiddenError);
        await expect(service.create('nope', BODY, creator)).rejects.toBeInstanceOf(NotFoundError);
        await expectConflict(service.create('mail', null, creator), NO_STORE);
    });
});
