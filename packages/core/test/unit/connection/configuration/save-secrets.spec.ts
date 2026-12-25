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
import { ConflictError } from '@chamvi/errors';
import {
    ConnectionChangedError,
    ConnectionHeldError,
    DecryptionFailedError,
    resolveConnection,
} from '@chamvi/core';
import type { ConnectionTypeDefinition } from '@chamvi/core';
import {
    PASSWORD,
    admin,
    configWorld,
    declareMail,
    issuesOf,
    mailDefinition,
    rejectionOf,
    saveAsForm,
    shownOf,
    twoSecretsDefinition,
} from '../../../utils/connection-config.ts';

describe('clearing secrets', () => {
    it('clears one required secret after another: a clear-only save checks no other field', async () => {
        const { service, real } = configWorld({ definition: twoSecretsDefinition() });

        await real.create('mail-work', 'mail', { settings: {}, secrets: { set: { password: PASSWORD, token: 'other-secret' } } });
        await saveAsForm(service, 'mail-work', { secrets: { clear: ['password'] } });

        expect((await saveAsForm(service, 'mail-work', { secrets: { clear: ['token'] } })).state).toBe('not_configured');
    });

    it('keeps the required checks on a save that also carries settings', async () => {
        const { service, real } = configWorld();

        await real.create('mail-work', 'mail', { settings: { host: 'imap' }, secrets: { set: { password: PASSWORD } } });

        expect(await issuesOf(saveAsForm(service, 'mail-work', { settings: {}, secrets: { clear: ['password'] } })))
            .toEqual([[['settings', 'host'], 'is required']]);
    });
});

describe('a secret both set and cleared', () => {
    it('is refused naming the field, never the value, and stores nothing', async () => {
        const { service, real } = configWorld();

        await real.create('mail-work', 'mail', { settings: { host: 'h' }, secrets: { set: { password: 'stored' } } });

        expect(await issuesOf(saveAsForm(service, 'mail-work', { secrets: { set: { password: PASSWORD }, clear: ['password'] } })))
            .toEqual([[['secrets', 'clear', 'password'], 'is also set: either set or clear it']]);
        expect(await real.describe('mail-work')).toMatchObject({ secretsSet: ['password'], revision: 1 });
    });

    it('lets an untouched input of a cleared secret pass', async () => {
        const { service, real } = configWorld();

        await real.create('mail-work', 'mail', { settings: { host: 'h' }, secrets: { set: { password: PASSWORD } } });
        await saveAsForm(service, 'mail-work', { secrets: { set: { password: '' }, clear: ['password'] } });

        expect((await real.describe('mail-work'))?.secretsSet).toEqual([]);
    });
});

describe('fields that decide where a secret goes', () => {
    function boundDefinition(): ConnectionTypeDefinition {
        return mailDefinition({
            uniqueId: undefined,
            fields: [
                {
                    key: 'host',
                    label: 'Host',
                    kind: 'string',
                    required: true,
                    bindsSecrets: true,
                },
                {
                    key: 'port',
                    label: 'Port',
                    kind: 'number',
                },
                {
                    key: 'password',
                    label: 'Password',
                    kind: 'secret',
                    required: true,
                    env: () => 'MAIL_PASSWORD',
                },
                {
                    key: 'token',
                    label: 'Token',
                    kind: 'secret',
                },
            ],
        });
    }

    /** The last start resolved `mail-work` over its stored host. */
    const declareStored = (env: Record<string, string> = {}) => (definition: ConnectionTypeDefinition) => [declareMail(definition, 'mail-work', {}, {
        resolved: resolveConnection({
            definition,
            name: 'mail-work',
            readVariable: (variable) => env[variable],
            stored: { host: 'old.test' },
        }),
    })];

    const STORED = {
        settings: { host: 'old.test' },
        secrets: { set: { password: PASSWORD, token: 'second-secret' } },
    };

    const saved = async (env: Record<string, string> = {}) => {
        const context = configWorld({ definition: boundDefinition(), declared: declareStored(env) });

        await context.real.create('mail-work', 'mail', STORED);

        return context;
    };

    it('refuses a save whose rebinding check read a snapshot another save replaced', async () => {
        let raced = false;
        const { service, real } = configWorld({
            definition: boundDefinition(),
            declared: declareStored(),
            configs: (store) => ({
                ...store,
                describe: async (name) => {
                    const view = await store.describe(name);

                    if (!raced) {
                        raced = true;
                        // another save lands after this one read: it moves the host with a new password
                        await store.update(name, {
                            settings: { host: 'new.test' },
                            secrets: { set: { password: 'new-password', token: 'new-token' } },
                        });
                    }

                    return view;
                },
            }),
        });

        await real.create('mail-work', 'mail', STORED);

        const { revision, generation } = (await real.describe('mail-work'))!;

        // checked against host old.test it moves nothing, so it brings no secret: it must not write
        await expect(saveAsForm(service, 'mail-work', {
            settings: { host: 'old.test', port: 993 },
            revision,
            generation,
        })).rejects.toBeInstanceOf(ConnectionChangedError);
        expect((await real.describe('mail-work'))!.settings.host).toBe('new.test');
    });

    it('refuses moving the field without every stored secret, naming each, and stores nothing', async () => {
        const { service, real } = await saved();
        const save = () => saveAsForm(service, 'mail-work', { settings: { host: 'new.test' }, secrets: { set: { password: 'typed-again' } } });
        const shown = shownOf(await rejectionOf(save()));

        expect(await issuesOf(save())).toEqual([[['secrets', 'set', 'token'], 'must be entered again: Host changes where it is sent']]);
        expect(shown).not.toContain('typed-again');
        expect(shown).not.toContain('new.test');
        expect((await real.describe('mail-work'))?.settings).toEqual({ host: 'old.test' });
    });

    it('accepts the move with every secret re-entered, or a secret cleared', async () => {
        const { service, real } = await saved();

        await saveAsForm(service, 'mail-work', { settings: { host: 'new.test' }, secrets: { set: { password: 'typed-again' }, clear: ['token'] } });

        expect(await real.describe('mail-work')).toMatchObject({ settings: { host: 'new.test' }, secretsSet: ['password'] });
    });

    it('leaves other edits alone, and a save that keeps the value', async () => {
        const { service } = await saved();

        expect((await saveAsForm(service, 'mail-work', { settings: { host: 'old.test', port: 2 } })).settings).toEqual({ host: 'old.test', port: 2 });
    });

    it('counts setting a field that had no value as moving it', async () => {
        const definition = boundDefinition();
        const { service, real } = configWorld({
            definition: {
                ...definition,
                fields: definition.fields.map((field) => (field.key === 'host' ? { ...field, required: false } : field)),
            },
            declared: (types) => [declareMail(types, 'mail-work')],
        });

        await real.create('mail-work', 'mail', { settings: {}, secrets: { set: { password: PASSWORD } } });

        expect(await issuesOf(saveAsForm(service, 'mail-work', { settings: { host: 'evil.test' } })))
            .toEqual([[['secrets', 'set', 'password'], 'must be entered again: Host changes where it is sent']]);
    });

    it('refuses the move for a secret from env, naming the field and never the value', async () => {
        const { service, real } = await saved({ MAIL_PASSWORD: 'env-secret-value' });
        const error = await rejectionOf(saveAsForm(service, 'mail-work', {
            settings: { host: 'new.test' },
            secrets: { set: { token: 'typed-again' } },
        }));

        expect(error).toBeInstanceOf(ConflictError);
        expect(error.message).toBe('Host cannot change here: Password is set from MAIL_PASSWORD, and it decides where that secret is sent.');
        expect(shownOf(error)).not.toContain('env-secret-value');
        expect(shownOf(error)).not.toContain('typed-again');
        expect((await real.describe('mail-work'))?.settings).toEqual({ host: 'old.test' });
    });
});

describe('a save of a row whose data key does not open', () => {
    const NAME = 'mail-work';
    const REFUSED = (labels: string) => `The stored secrets of the connection "${NAME}" cannot be read: set ${labels} too, or reset the connection.`;

    /** Both secrets of `mail-work` are stored under a key the keyring dropped since. */
    async function unreadable(options: Parameters<typeof configWorld>[0] = {}) {
        const world = configWorld({ definition: twoSecretsDefinition(), ...options });

        await world.real.create(NAME, 'mail', { settings: {}, secrets: { set: { password: 'old-password', token: 'old-token' } } });
        world.rotateKeyring();

        return world;
    }

    it('a save that sets every stored secret of a row whose data key does not open repairs it', async () => {
        const {
            connections, 
            service, 
            real, 
        } = await unreadable();
        const before = await connections.findOneOrFail(NAME);
        const view = await saveAsForm(service, NAME, { secrets: { set: { password: PASSWORD, token: 'new-token' } } });

        expect(view).toMatchObject({
            state: 'configured', 
            revision: 2, 
            generation: before.id, 
        });
        expect(view.fields.map((field) => field.set)).toEqual([true, true]);
        expect((await real.read(NAME))!.values).toEqual({ password: PASSWORD, token: 'new-token' });
        expect(await connections.findOneOrFail(NAME)).toMatchObject({ keyId: 'k2', createdAt: before.createdAt });
    });

    it('a save that sets only one of them is a ConflictError naming the other label and writes nothing', async () => {
        const {
            connections, 
            service, 
            real, 
        } = await unreadable();
        const before = await connections.findConfig(NAME);
        const error = await rejectionOf(saveAsForm(service, NAME, { secrets: { set: { password: PASSWORD } } }));

        expect(error).toBeInstanceOf(ConflictError);
        expect(error.message).toBe(REFUSED('Token'));
        expect(shownOf(error)).not.toContain(PASSWORD);
        expect(await connections.findConfig(NAME)).toEqual(before);
        await expect(real.read(NAME)).rejects.toBeInstanceOf(DecryptionFailedError);
    });

    it('a stored optional secret must be set again or cleared', async () => {
        const definition = mailDefinition({
            uniqueId: undefined,
            fields: [
                {
                    key: 'password',
                    label: 'Password',
                    kind: 'secret',
                    required: true,
                },
                {
                    key: 'token',
                    label: 'Token',
                    kind: 'secret',
                },
            ],
        });
        const { service, real } = await unreadable({ definition });

        expect((await rejectionOf(saveAsForm(service, NAME, { secrets: { set: { password: PASSWORD } } }))).message).toBe(REFUSED('Token'));

        await saveAsForm(service, NAME, { secrets: { set: { password: PASSWORD }, clear: ['token'] } });

        expect((await real.read(NAME))!.values).toEqual({ password: PASSWORD });
    });

    it('a cleared required secret does not count as set', async () => {
        const { service } = await unreadable();
        const error = await rejectionOf(saveAsForm(service, NAME, { secrets: { set: { password: PASSWORD }, clear: ['token'] } }));

        expect(error).toBeInstanceOf(ConflictError);
        expect(error.message).toBe(REFUSED('Token'));
    });

    it('a required secret env sets does not have to be set again', async () => {
        const definition = twoSecretsDefinition();
        const { service, real } = await unreadable({
            definition: { ...definition, fields: definition.fields.map((field) => (field.key === 'token' ? { ...field, env: () => 'MAIL_TOKEN' } : field)) },
            declared: (type) => [declareMail(type, NAME, {}, {
                resolved: resolveConnection({
                    definition: type,
                    name: NAME,
                    readVariable: (variable) => (variable === 'MAIL_TOKEN' ? 'env-token' : undefined),
                    stored: { password: 'old-password' },
                }),
            })],
        });

        // the stored token env shadows goes with the unreadable key
        expect(await saveAsForm(service, NAME, { secrets: { set: { password: PASSWORD } } })).toMatchObject({ state: 'configured', revision: 2 });
        expect((await real.read(NAME))!.values).toEqual({ password: PASSWORD });
    });

    it('a repairing save saves its settings too, one without settings keeps the stored ones', async () => {
        const {
            real,
            rotateKeyring,
            service,
        } = configWorld();

        await real.create(NAME, 'mail', { settings: { host: 'h' }, secrets: { set: { password: 'old-password' } } });
        rotateKeyring();
        await saveAsForm(service, NAME, { secrets: { set: { password: PASSWORD } } });
        expect((await real.read(NAME))!.values).toEqual({ host: 'h', password: PASSWORD });

        rotateKeyring();
        await saveAsForm(service, NAME, { settings: { host: 'other' }, secrets: { set: { password: PASSWORD } } });
        expect(await real.read(NAME)).toMatchObject({ values: { host: 'other', password: PASSWORD }, revision: 3 });
    });

    it('a settings-only save of such a row still saves and writes no secret', async () => {
        const {
            connections,
            real,
            rotateKeyring,
            service,
        } = configWorld();

        await real.create(NAME, 'mail', { settings: { host: 'h' }, secrets: { set: { password: PASSWORD } } });
        rotateKeyring();

        const before = (await connections.findConfig(NAME))!;

        expect(await saveAsForm(service, NAME, { settings: { host: 'other' } })).toMatchObject({ settings: { host: 'other' }, revision: 2 });
        expect(await connections.findConfig(NAME)).toEqual({
            ...before, 
            settings: { host: 'other' }, 
            revision: 2, 
        });
    });

    it('a repairing save while the lease is held is ConnectionHeldError and writes nothing', async () => {
        const {
            connections, 
            lockService, 
            service, 
        } = await unreadable();
        const before = await connections.findConfig(NAME);

        await lockService.acquire(`connection:${NAME}`, 'session', 60_000);

        await expect(saveAsForm(service, NAME, { secrets: { set: { password: PASSWORD, token: 'new-token' } } })).rejects.toBeInstanceOf(ConnectionHeldError);
        expect(await connections.findConfig(NAME)).toEqual(before);
    });

    it('a save that lands before the repair refuses it', async () => {
        const { service, real } = await unreadable({
            configs: (store) => ({
                ...store,
                reset: async (...args) => {
                    await store.reset(NAME, 'other', { secrets: { set: { password: 'theirs', token: 'theirs' } } });

                    return store.reset(...args);
                },
            }),
        });

        await expect(saveAsForm(service, NAME, { secrets: { set: { password: PASSWORD, token: 'new-token' } } })).rejects.toBeInstanceOf(ConnectionChangedError);
        expect((await real.read(NAME))!.values).toEqual({ password: 'theirs', token: 'theirs' });
    });

    it('hands the owner to the store as the lease owner prefix', async () => {
        const owners = vi.fn<(owner: string) => void>();
        const { service } = await unreadable({
            configs: (store) => ({
                ...store,
                reset: async (name, owner, ...rest) => {
                    owners(owner);

                    return store.reset(name, owner, ...rest);
                },
            }),
        });

        await saveAsForm(service, NAME, { secrets: { set: { password: PASSWORD, token: 'new-token' } } });

        expect(owners.mock.calls).toEqual([['test']]);
    });
});

describe('a save of a row whose data key opens and one secret does not', () => {
    const NAME = 'mail-work';

    /** `password` and an entry open, `token` does not. */
    async function damaged(options: Parameters<typeof configWorld>[0] = {}) {
        const world = configWorld({ definition: twoSecretsDefinition(), ...options });
        const {
            connections, 
            lockService, 
            real, 
        } = world;
        const fence = { lock: `connection:${NAME}`, owner: 'session' };

        await real.create(NAME, 'mail', { settings: {}, secrets: { set: { password: 'kept', token: 'lost' } } });
        await lockService.acquire(fence.lock, fence.owner, 60_000);
        await connections.writeEntries(NAME, { set: { creds: new Uint8Array([1]) } }, fence);
        await lockService.release(fence.lock, fence.owner);

        const { secrets, wrappedKey } = (await connections.findConfig(NAME))!;

        await connections.writeConfig(NAME, { setSecrets: { token: secrets.get('password')! } }, { wrappedKey });

        return { ...world, wrappedKey };
    }

    it('needs only that secret again: the readable one, the key and the entries stay', async () => {
        const {
            connections,
            real,
            service,
            wrappedKey,
        } = await damaged();

        expect(await saveAsForm(service, NAME, { secrets: { set: { token: 'typed-again' } } })).toMatchObject({ state: 'configured', revision: 3 });
        expect((await real.read(NAME))!.values).toEqual({ password: 'kept', token: 'typed-again' });
        expect(await connections.findOneOrFail(NAME)).toMatchObject({ keyId: 'k1', wrappedKey });
        expect(await connections.findEntry(NAME, 'creds')).toEqual(new Uint8Array([1]));
    });

    it('a save that sets only the readable one is a ConflictError naming the other and writes nothing', async () => {
        const { connections, service } = await damaged();
        const before = await connections.findConfig(NAME);
        const error = await rejectionOf(saveAsForm(service, NAME, { secrets: { set: { password: PASSWORD } } }));

        expect(error).toBeInstanceOf(ConflictError);
        expect(error.message).toBe(`The stored secrets of the connection "${NAME}" cannot be read: set Token too, or reset the connection.`);
        expect(await connections.findConfig(NAME)).toEqual(before);
    });

    it('while a session holds the lease the secret can still be set again', async () => {
        const {
            lockService, 
            real, 
            service, 
        } = await damaged();

        await lockService.acquire(`connection:${NAME}`, 'session', 60_000);
        await saveAsForm(service, NAME, { secrets: { set: { token: 'typed-again' } } });

        expect((await real.read(NAME))!.values).toEqual({ password: 'kept', token: 'typed-again' });
    });

    it('drops a damaged secret env shadows, which the form cannot set, and keeps the entries', async () => {
        const definition = twoSecretsDefinition();
        const {
            connections, 
            real, 
            service, 
        } = await damaged({
            definition: { ...definition, fields: definition.fields.map((field) => (field.key === 'token' ? { ...field, env: () => 'MAIL_TOKEN' } : field)) },
            declared: (type) => [declareMail(type, NAME, {}, {
                resolved: resolveConnection({
                    definition: type,
                    name: NAME,
                    readVariable: (variable) => (variable === 'MAIL_TOKEN' ? 'env-token' : undefined),
                    stored: { password: 'kept' },
                }),
            })],
        });

        await saveAsForm(service, NAME, { secrets: { set: { password: PASSWORD } } });

        expect((await real.read(NAME))!.values).toEqual({ password: PASSWORD });
        expect(await connections.findEntry(NAME, 'creds')).toEqual(new Uint8Array([1]));
    });

    it('a reset removes it and leaves the readable one set', async () => {
        const {
            connections, 
            real, 
            service, 
        } = await damaged();
        const { revision, generation } = await service.getOne(NAME, admin);
        const view = await service.reset(NAME, { revision, generation }, admin, 'test');

        expect(view).toMatchObject({
            state: 'incomplete', 
            missing: ['Token'], 
            revision: 3, 
        });
        expect(view.fields.map((field) => field.set)).toEqual([true, false]);
        expect((await real.read(NAME))!.values).toEqual({ password: 'kept' });
        expect(await connections.findEntry(NAME, 'creds')).toEqual(new Uint8Array([1]));
    });
});
