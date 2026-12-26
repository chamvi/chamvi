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
import { resolveConnection } from '@chamvi/core';
import {
    PASSWORD,
    actorOf,
    admin,
    configWorld,
    declareMail,
    restricted,
    saveAsForm,
} from '../../../utils/connection-config.ts';
import type { ConfigWorldOptions } from '../../../utils/connection-config.ts';

const OWNER = 'cli:x';
const STORED = { settings: { host: 'imap.example' }, secrets: { set: { password: PASSWORD } } };
const ACCOUNT = {
    account: 'work',
    settings: { host: 'imap.example' },
    secrets: { password: PASSWORD },
};
const creator = actorOf(Permission.CONNECTION_CREATE);

/** The last start loaded the stored account `mail-work`. */
function deletableWorld(options: Pick<ConfigWorldOptions, 'reload' | 'isReloadAbandoned'> = {}) {
    return configWorld({
        ...options,
        declared: (definition) => [declareMail(definition, 'mail-work', {}, {
            account: 'work',
            deletable: true,
            loadedRevision: 1,
            resolved: resolveConnection({
                definition,
                name: 'mail-work',
                readVariable: () => undefined,
                stored: { host: 'imap.example', password: 'x' },
            }),
        })],
    });
}

describe('deleting', () => {
    it('is refused for module-declared and env-declared connections', async () => {
        const {
            service,
            connections,
            real,
        } = configWorld({
            declared: (definition) => [
                declareMail(definition, 'mail-module'),
                declareMail(definition, 'mail-env', { MAIL_HOST: 'h', MAIL_PASSWORD: 'x' }),
            ],
        });

        await real.create('mail-module', 'mail', { settings: { host: 'h' } });

        for (const name of ['mail-module', 'mail-env']) {
            const promise = service.delete(name, admin, OWNER);

            await expect(promise).rejects.toBeInstanceOf(ConflictError);
            await expect(promise).rejects.toMatchObject({ message: `The connection "${name}" is declared by a module or the environment and cannot be deleted.` });
        }

        expect(await connections.findOne('mail-module')).toBeDefined();
    });

    it('deletes a stored account of a multi-instance type', async () => {
        const {
            service,
            connections,
            real,
        } = configWorld();

        await real.create('mail-work', 'mail', { settings: { host: 'h' } });

        await expect(service.delete('mail-work', actorOf(restricted(Permission.CONNECTION_READ, { name: 'mail-work' })), OWNER))
            .rejects.toBeInstanceOf(ForbiddenError);
        expect(await connections.findOne('mail-work')).toBeDefined();
        expect(await service.delete('mail-work', actorOf(restricted(Permission.CONNECTION_WRITE, { name: 'mail-work' })), OWNER))
            .toEqual({ restartRequired: false });
        expect(await connections.findOne('mail-work')).toBeUndefined();
    });

    it('delete answers restartRequired false for a type whose provider has a hook', async () => {
        const withHook = deletableWorld({ reload: () => Promise.resolve() });
        const without = deletableWorld();

        await withHook.real.create('mail-work', 'mail', STORED);
        await without.real.create('mail-work', 'mail', STORED);

        expect(await withHook.service.delete('mail-work', admin, OWNER)).toEqual({ restartRequired: false });
        expect(await without.service.delete('mail-work', admin, OWNER)).toEqual({ restartRequired: true });
    });

    it('delete answers restartRequired true once the reload of its type was given up', async () => {
        const isReloadAbandoned = vi.fn(() => true);
        const { service, real } = deletableWorld({ reload: () => Promise.resolve(), isReloadAbandoned });

        await real.create('mail-work', 'mail', STORED);

        expect(await service.delete('mail-work', admin, OWNER)).toEqual({ restartRequired: true });
        // asked for the state the delete left: no row
        expect(isReloadAbandoned).toHaveBeenLastCalledWith({ name: 'mail-work', type: 'mail' });
    });

    it('treats a deleted account as gone, not as the snapshot of the last start', async () => {
        const {
            service,
            connections,
            real,
        } = deletableWorld();

        await real.create('mail-work', 'mail', STORED);
        await service.delete('mail-work', admin, OWNER);

        expect(await service.list(admin)).toEqual([]);
        await expect(saveAsForm(service, 'mail-work', { settings: { host: 'other' }, secrets: { set: { password: PASSWORD } } }))
            .rejects.toBeInstanceOf(NotFoundError);
        expect(await connections.findOne('mail-work')).toBeUndefined();
    });

    it('lets a just-deleted account and its identity be added again', async () => {
        const { service, real } = deletableWorld();

        await real.create('mail-work', 'mail', STORED);
        await service.delete('mail-work', admin, OWNER);

        expect(await service.create('mail', ACCOUNT, creator)).toMatchObject({ name: 'mail-work', restartRequired: true });
    });

    it('lets the identity of a deleted account be added under another name', async () => {
        const { service, real } = deletableWorld();

        await real.create('mail-work', 'mail', STORED);
        await service.delete('mail-work', admin, OWNER);

        expect(await service.create('mail', { ...ACCOUNT, account: 'other' }, creator)).toMatchObject({ name: 'mail-other' });
    });

    it('keeps a deletable connection declared while its row exists', async () => {
        const { service, real } = deletableWorld();

        await real.create('mail-work', 'mail', STORED);

        const promise = service.create('mail', ACCOUNT, creator);

        await expect(promise).rejects.toBeInstanceOf(ConflictError);
        await expect(promise).rejects.toMatchObject({ message: 'The connection "mail-work" already exists.' });
    });

    it('passes the owner it was given to the store', async () => {
        const deleted = vi.fn<(name: string, owner: string) => void>();
        const { service, real } = configWorld({
            configs: (store) => ({
                ...store,
                delete: async (name, owner) => {
                    deleted(name, owner);

                    return store.delete(name, owner);
                },
            }),
        });

        await real.create('mail-work', 'mail', STORED);
        await service.delete('mail-work', admin, OWNER);

        expect(deleted.mock.calls).toEqual([['mail-work', OWNER]]);
    });

    it('is the no-store ConflictError on a service without a store, after the check', async () => {
        const { service } = configWorld({ noConfigs: true, declared: (definition) => [declareMail(definition, 'mail-work', {}, { deletable: true })] });

        await expect(service.delete('mail-work', actorOf(), OWNER)).rejects.toBeInstanceOf(ForbiddenError);
        await expect(service.delete('mail-work', admin, OWNER)).rejects.toMatchObject({
            code: 'conflict',
            message: 'This app stores no connections: its settings come from the environment or code.',
        });
    });
});
