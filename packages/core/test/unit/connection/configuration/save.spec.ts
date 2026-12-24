/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { Permission } from '@chamvi/access';
import { ConflictError, ErrorCode, ForbiddenError } from '@chamvi/errors';
import { ConnectionChangedError, InvalidAgentDefinitionError, createKeyring } from '@chamvi/core';
import type { IConnectionService, ILockService } from '@chamvi/core';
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
    saveAsForm,
    shownOf,
} from '../../../utils/connection-config.ts';

const NO_STORE = 'This app stores no connections: its settings come from the environment or code.';
const STORED = { settings: { host: 'h' }, secrets: { set: { password: PASSWORD } } };
const FENCE = { lock: 'connection:mail-work', owner: 'session' };

function saveBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
    return {
        settings: { host: 'imap.example', port: 993 },
        secrets: { set: { password: PASSWORD } },
        ...overrides,
    };
}

/** An app whose modules declare `mail-work`. */
function declaredWorld(options: Parameters<typeof configWorld>[0] = {}) {
    return configWorld({ declared: (definition) => [declareMail(definition, 'mail-work')], ...options });
}

/** What a vault session's `recreate` does to the row, under a lease it keeps. */
async function replaceRow(connections: IConnectionService, lockService: ILockService): Promise<void> {
    const row = await connections.findOneOrFail('mail-work');

    await lockService.acquire(FENCE.lock, FENCE.owner, 60_000);
    await connections.replace({
        name: row.name,
        type: row.type,
        keyId: row.keyId,
        wrappedKey: row.wrappedKey,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
    }, FENCE);
}

describe('saving', () => {
    it('a locked env field refuses a write', async () => {
        const { service, connections } = configWorld({ declared: (definition) => [declareMail(definition, 'mail-work', { MAIL_HOST: 'env-host.example', MAIL_PASSWORD: 'x' })] });

        expect(await issuesOf(saveAsForm(service, 'mail-work', { settings: { host: 'other' } })))
            .toEqual([[['settings', 'host'], 'is set from MAIL_HOST']]);
        expect(await issuesOf(saveAsForm(service, 'mail-work', { secrets: { set: { password: PASSWORD } } })))
            .toEqual([[['secrets', 'set', 'password'], 'is set from MAIL_PASSWORD']]);
        expect(await issuesOf(saveAsForm(service, 'mail-work', { secrets: { clear: ['password'] } })))
            .toEqual([[['secrets', 'clear', 'password'], 'is set from MAIL_PASSWORD']]);
        expect(await connections.findOne('mail-work')).toBeUndefined();
    });

    it('requires chamvi_connection_write to save', async () => {
        const { service } = declaredWorld();

        await expect(saveAsForm(service, 'mail-work', saveBody(), actorOf(restricted(Permission.CONNECTION_READ, { name: 'mail-work' }))))
            .rejects.toBeInstanceOf(ForbiddenError);
        expect(await saveAsForm(service, 'mail-work', saveBody(), actorOf(restricted(Permission.CONNECTION_WRITE, { name: 'mail-work' }))))
            .toMatchObject({ state: 'configured' });
    });

    it('creates the row of a declared connection on the first save, with the provider type', async () => {
        const { service, connections } = declaredWorld();

        await saveAsForm(service, 'mail-work', saveBody());

        expect(await connections.findOne('mail-work')).toMatchObject({ type: 'mail' });
    });

    it('refuses a save missing a required field not in env', async () => {
        const { service } = declaredWorld();

        expect(await issuesOf(saveAsForm(service, 'mail-work', { settings: { port: 1 }, secrets: { set: { password: PASSWORD } } })))
            .toEqual([[['settings', 'host'], 'is required']]);
    });

    it('treats an empty form value as unset', async () => {
        const { service, real } = declaredWorld();

        expect(await issuesOf(saveAsForm(service, 'mail-work', { settings: { host: '', port: '' }, secrets: { set: { password: PASSWORD } } })))
            .toEqual([[['settings', 'host'], 'is required']]);

        await saveAsForm(service, 'mail-work', { settings: { host: 'h', port: '' }, secrets: { set: { password: PASSWORD } } });

        expect((await real.describe('mail-work'))?.settings).toEqual({ host: 'h' });

        // an untouched secret input keeps the stored value
        await saveAsForm(service, 'mail-work', { settings: { host: 'h' }, secrets: { set: { password: '' } } });

        expect((await real.read('mail-work'))?.values.password).toBe(PASSWORD);
    });

    it('clearing a required secret is accepted and reports incomplete', async () => {
        const { service } = declaredWorld();

        await saveAsForm(service, 'mail-work', saveBody());

        const view = await saveAsForm(service, 'mail-work', { secrets: { clear: ['password'] } });

        expect(view.state).toBe('incomplete');
        expect(view.fields[2]).toEqual({
            key: 'password',
            source: { kind: 'unset' },
            set: false,
        });
    });

    it('restartRequired flips after save', async () => {
        const { service, real } = configWorld({ declared: (definition) => [declareMail(definition, 'mail-work', {}, { loadedRevision: 1 })] });

        await real.create('mail-work', 'mail', STORED);

        expect((await service.getOne('mail-work', admin)).restartRequired).toBe(false);
        expect((await saveAsForm(service, 'mail-work', saveBody())).restartRequired).toBe(true);
    });

    it('restartRequired is true once the loaded account was deleted and created again', async () => {
        const {
            service,
            real,
            connections,
            declared,
        } = configWorld({
            declared: (definition) => [declareMail(definition, 'mail-work', {}, {
                account: 'work',
                deletable: true,
                loadedRevision: 1,
            })],
        });

        await real.create('mail-work', 'mail', STORED);
        declared[0]!.loadedGeneration = (await connections.findOneOrFail('mail-work')).id;

        expect((await service.getOne('mail-work', admin)).restartRequired).toBe(false);

        await real.delete('mail-work', 'test');
        await real.create('mail-work', 'mail', STORED);

        expect((await service.getOne('mail-work', admin)).restartRequired).toBe(true);
    });

    it('does not ask for a restart of a pinned connection with a leftover row', async () => {
        const { service, real } = configWorld({ declared: (definition) => [declareMail(definition, 'mail-work', {}, { editable: false })] });

        await real.create('mail-work', 'mail', { settings: { host: 'h' } });

        expect((await service.getOne('mail-work', admin)).restartRequired).toBe(false);
    });

    it('the view carries the revision and generation a save sends back', async () => {
        const {
            service, 
            real, 
            connections, 
        } = declaredWorld();
        const empty = await service.getOne('mail-work', admin);

        expect(empty.revision).toBe(0);
        expect(empty).not.toHaveProperty('generation');

        await real.create('mail-work', 'mail', STORED);

        const view = await service.getOne('mail-work', admin);

        expect(view.revision).toBe(1);
        expect(view.generation).toBe((await connections.findOneOrFail('mail-work')).id);
    });

    it('refuses a save carrying the generation of a deleted and recreated row, with equal revisions', async () => {
        const { service, real } = configWorld();

        await real.create('mail-work', 'mail', STORED);

        const tab = await service.getOne('mail-work', admin);

        await real.delete('mail-work', 'test');
        await real.create('mail-work', 'mail', { settings: { host: 'other' }, secrets: { set: { password: PASSWORD } } });

        await expect(service.save('mail-work', {
            settings: { host: 'mine' },
            revision: tab.revision,
            generation: tab.generation,
        }, admin)).rejects.toBeInstanceOf(ConnectionChangedError);
        expect(await real.describe('mail-work')).toMatchObject({ settings: { host: 'other' }, revision: tab.revision });
    });

    it('refuses a save without a revision and stores nothing', async () => {
        const { service, real } = declaredWorld();

        for (const revision of [undefined, -1, 1.5, '1']) {
            const issues = await issuesOf(service.save('mail-work', { ...saveBody(), ...(revision !== undefined && { revision }) }, admin));

            expect(issues.map(([path]) => path)).toEqual([['revision']]);
        }

        expect(await real.describe('mail-work')).toBeUndefined();
    });

    it('the first save of a declared connection sends revision 0 and no generation; a generation without a row is refused', async () => {
        const { service, real } = declaredWorld();

        await expect(service.save('mail-work', {
            ...saveBody(),
            revision: 0,
            generation: '01890000-0000-7000-8000-000000000000',
        }, admin)).rejects.toBeInstanceOf(ConnectionChangedError);
        expect(await real.describe('mail-work')).toBeUndefined();

        expect(await service.save('mail-work', { ...saveBody(), revision: 0 }, admin)).toMatchObject({ revision: 1 });
        // a second first save read the same empty view: the row exists now
        await expect(service.save('mail-work', { ...saveBody(), revision: 0 }, admin)).rejects.toBeInstanceOf(ConnectionChangedError);
    });

    it('refuses a save after a vault replace with the revision read before it', async () => {
        const {
            service,
            real,
            connections,
            lockService,
        } = declaredWorld();

        await real.create('mail-work', 'mail', STORED);

        const tab = await service.getOne('mail-work', admin);

        await replaceRow(connections, lockService);
        await lockService.release(FENCE.lock, FENCE.owner);

        await expect(service.save('mail-work', {
            settings: { host: 'h2' },
            revision: tab.revision,
            generation: tab.generation,
        }, admin)).rejects.toBeInstanceOf(ConnectionChangedError);
        expect((await real.describe('mail-work'))!.settings).toEqual({ host: 'h' });
    });

    it('a replaced row stays the declared connection, and asks for a restart', async () => {
        const {
            service,
            real,
            connections,
            lockService,
            declared,
        } = configWorld({ declared: (definition) => [declareMail(definition, 'mail-work', {}, { account: 'work', deletable: true })] });

        await real.create('mail-work', 'mail', STORED);
        declared[0]!.loadedRevision = (await real.describe('mail-work'))!.revision;
        declared[0]!.loadedGeneration = (await connections.findOneOrFail('mail-work')).id;

        expect((await service.getOne('mail-work', admin)).restartRequired).toBe(false);

        await replaceRow(connections, lockService);

        // still the account the start loaded (the same id), not a deleted one
        expect((await service.getOne('mail-work', admin)).restartRequired).toBe(true);
    });

    it('refuses a connection that is not editable', async () => {
        const { service } = configWorld({ declared: (definition) => [declareMail(definition, 'mail-work', {}, { editable: false })] });
        const error = await rejectionOf(saveAsForm(service, 'mail-work', saveBody()));

        expect(error).toBeInstanceOf(ConflictError);
        expect(error.message).toBe('The connection "mail-work" is set in code and cannot be edited here.');
    });

    it('passes a stale key on as a changed connection', async () => {
        const { service, real } = declaredWorld({
            configs: (store) => ({
                ...store,
                update: async (name) => {
                    throw new ConnectionChangedError(name);
                },
            }),
        });

        await real.create('mail-work', 'mail', { settings: { host: 'h' } });

        await expect(saveAsForm(service, 'mail-work', saveBody())).rejects.toBeInstanceOf(ConnectionChangedError);
    });

    it('is a ConnectionChangedError when another save created the row meanwhile', async () => {
        const { service, real } = declaredWorld({
            configs: (store) => ({
                ...store,
                create: async (name, type, update) => {
                    await store.create(name, type, { ...STORED, settings: { host: 'theirs' } });

                    return store.create(name, type, update);
                },
            }),
        });

        await expect(saveAsForm(service, 'mail-work', saveBody())).rejects.toBeInstanceOf(ConnectionChangedError);
        expect((await real.describe('mail-work'))?.settings).toEqual({ host: 'theirs' });
    });

    it('names the variable when a save needs the missing keyring', async () => {
        const { service } = declaredWorld({
            keyring: () => {
                throw new InvalidAgentDefinitionError('ENCRYPTION_KEYS is not set.');
            },
        });
        const error = await rejectionOf(saveAsForm(service, 'mail-work', saveBody()));

        expect(error).toBeInstanceOf(ConflictError);
        expect(error.message).toBe('ENCRYPTION_KEYS is not set.');
    });

    it('refuses a save over secrets sealed under a key the keyring dropped with decryption_failed', async () => {
        let keyring = createKeyring([{ id: 'k1', key: randomBytes(32) }]);
        const { service, real } = declaredWorld({ keyring: () => keyring });

        await real.create('mail-work', 'mail', STORED);
        keyring = createKeyring([{ id: 'k2', key: randomBytes(32) }]);

        await expect(saveAsForm(service, 'mail-work', saveBody())).rejects.toMatchObject({ code: ErrorCode.DECRYPTION_FAILED });
    });

    it('accepts no save on a store without connections', async () => {
        const { service } = declaredWorld({ noConfigs: true });
        const error = await rejectionOf(saveAsForm(service, 'mail-work', saveBody()));

        expect(error).toBeInstanceOf(ConflictError);
        expect(error.message).toBe(NO_STORE);
    });
});

describe('the rules hold with no HTTP in front', () => {
    const save = { ...saveBody(), revision: 0 };

    it('a save through the service refuses a locked env field', async () => {
        const { service } = configWorld({ declared: (definition) => [declareMail(definition, 'mail-work', { MAIL_HOST: 'env-host.example', MAIL_PASSWORD: 'x' })] });

        expect(await issuesOf(service.save('mail-work', save, admin))).toEqual([
            [['settings', 'host'], 'is set from MAIL_HOST'],
            [['secrets', 'set', 'password'], 'is set from MAIL_PASSWORD'],
        ]);
    });

    it('a save through the service refuses a duplicate identity', async () => {
        const { service, real } = declaredWorld();

        await real.create('mail-other', 'mail', { settings: { host: 'imap.example' } });

        const error = await rejectionOf(service.save('mail-work', save, admin));

        expect(error).toBeInstanceOf(ConflictError);
        expect(error.message).toBe('An account with the same identity already exists.');
    });

    it('a save through the service refuses moving a bindsSecrets field without its stored secret', async () => {
        const { service, real } = configWorld({ definition: mailDefinition({ fields: mailDefinition().fields.map((field) => (field.key === 'host' ? { ...field, bindsSecrets: true } : field)) }) });

        await real.create('mail-work', 'mail', STORED);

        const { revision, generation } = await service.getOne('mail-work', admin);

        expect(await issuesOf(service.save('mail-work', {
            settings: { host: 'evil.test' },
            revision,
            generation,
        }, admin))).toEqual([[['secrets', 'set', 'password'], 'must be entered again: Host changes where it is sent']]);
    });

    it('no rejected save holds a submitted value', async () => {
        const { service, real } = declaredWorld();
        const bodies: Record<string, unknown>[] = [
            // of the wrong kind, no string, and under an unknown key, in the settings and in the secrets
            saveBody({ settings: { host: 'h', port: PASSWORD } }),
            saveBody({ settings: { host: `${PASSWORD}\0` } }),
            saveBody({ settings: { host: 'h', password: PASSWORD } }),
            saveBody({ settings: { host: 'h', [PASSWORD]: PASSWORD } }),
            saveBody({ secrets: { set: { password: [PASSWORD] } } }),
            saveBody({ secrets: { set: { password: PASSWORD, [PASSWORD]: PASSWORD } } }),
            saveBody({ secrets: { set: { password: PASSWORD, host: PASSWORD } } }),
            // refused by the body's own shape
            saveBody({ secrets: PASSWORD }),
            saveBody({ settings: PASSWORD }),
            saveBody({ revision: PASSWORD }),
        ];

        for (const body of bodies) {
            // issuesOf scans the message and the issues for the value
            expect(await issuesOf(service.save('mail-work', { revision: 0, ...body }, admin))).not.toEqual([]);
        }

        const error = await rejectionOf(service.save('mail-work', PASSWORD, admin));

        expect(shownOf(error)).not.toContain(PASSWORD);
        expect(await real.describe('mail-work')).toBeUndefined();
    });

    it('a save on a service without a store is the no-store ConflictError, after the check', async () => {
        const { service } = declaredWorld({ noConfigs: true });

        await expect(service.save('mail-work', save, actorOf())).rejects.toBeInstanceOf(ForbiddenError);
        await expect(service.save('mail-work', save, admin)).rejects.toMatchObject({ code: 'conflict', message: NO_STORE });
        // before the body is read
        await expect(service.save('mail-work', 'not an object', admin)).rejects.toMatchObject({ code: 'conflict', message: NO_STORE });
    });
});
