/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { describe, expect, it } from 'vitest';
import type { ConnectionSettingsView } from '@chamvi/core-kit';
import { InvalidAgentDefinitionError, createKeyring, resolveConnection } from '@chamvi/core';
import type { ConnectionTypeDefinition } from '@chamvi/core';
import {
    PASSWORD,
    admin,
    configWorld,
    declareMail,
    mailDefinition,
} from '../../../utils/connection-config.ts';
import type { ConfigWorld } from '../../../utils/connection-config.ts';

/** The view of the only connection there is. */
async function describeOnly(service: ConfigWorld['service']): Promise<ConnectionSettingsView> {
    const entries = await service.list(admin);

    expect(entries).toHaveLength(1);

    return service.getOne(entries[0]!.name, admin);
}

describe('list', () => {
    it('lists declared connections, then stored accounts of a creatable type, and skips a deleted declaration', async () => {
        const { service, real } = configWorld({
            declared: (definition) => [
                declareMail(definition, 'mail-z'),
                declareMail(definition, 'mail-gone', {}, { deletable: true }),
                declareMail(definition, 'mail-kept', {}, { deletable: true }),
            ],
        });

        await real.create('mail-kept', 'mail', { settings: { host: 'kept' } });
        await real.create('mail-a', 'mail', { settings: { host: 'a' } });

        // the declarations name no account; a stored account's is read from its name
        expect(await service.list(admin)).toEqual([
            {
                name: 'mail-z',
                type: 'mail',
                state: 'not_configured',
                editable: true,
                deletable: false,
            },
            {
                name: 'mail-kept',
                type: 'mail',
                state: 'incomplete',
                missing: ['Password'],
                pending: true,
                editable: true,
                deletable: true,
            },
            {
                name: 'mail-a',
                type: 'mail',
                account: 'a',
                state: 'incomplete',
                missing: ['Password'],
                pending: true,
                editable: true,
                deletable: true,
            },
        ]);
    });

    it('lists declared connections without a store', async () => {
        const { service } = configWorld({
            noConfigs: true,
            declared: (definition) => [
                declareMail(definition, 'mail-work'),
                // without a store nothing says its row is gone
                declareMail(definition, 'mail-other', {}, { deletable: true }),
            ],
        });

        expect((await service.list(admin)).map((entry) => entry.name)).toEqual(['mail-work', 'mail-other']);
    });

    it('a row of a type whose provider is not creatable is not listed', async () => {
        const { service, real } = configWorld({ creatable: false });

        await real.create('mail-work', 'mail', { settings: { host: 'h' } });

        expect(await service.list(admin)).toEqual([]);
    });

    it('holds no secret and no resolved value, whatever its source', async () => {
        const secrets = {
            env: 'env-plaintext-secret',
            code: 'code-plaintext-secret',
            stored: 'stored-plaintext-secret',
        };
        const values = ['env-host.example', 'code-host.example', 'stored-host.example'];
        const { service, real } = configWorld({
            declared: (definition) => [
                declareMail(definition, 'mail-env', { MAIL_HOST: 'env-host.example', MAIL_PASSWORD: secrets.env }),
                declareMail(definition, 'mail-code', {}, {
                    resolved: resolveConnection({
                        definition,
                        name: 'mail-code',
                        readVariable: () => undefined,
                        preset: {
                            host: { value: 'code-host.example', source: { kind: 'code' } },
                            password: { value: secrets.code, source: { kind: 'code' } },
                        },
                    }),
                }),
            ],
        });

        await real.create('mail-stored', 'mail', { settings: { host: 'stored-host.example' }, secrets: { set: { password: secrets.stored } } });

        const entries = await service.list(admin);
        const shown = JSON.stringify(entries);

        expect(entries.map((entry) => [entry.name, entry.state])).toEqual([
            ['mail-env', 'configured'],
            ['mail-code', 'configured'],
            ['mail-stored', 'configured'],
        ]);

        for (const value of [...Object.values(secrets), ...values]) {
            expect(shown).not.toContain(value);
        }
    });
});

describe('isCreatable', () => {
    it('needs a store, a type of several instances and a creatable provider', () => {
        expect(configWorld().service.isCreatable('mail')).toBe(true);
        expect(configWorld().service.isCreatable('unknown')).toBe(false);
        expect(configWorld({ noConfigs: true }).service.isCreatable('mail')).toBe(false);
        expect(configWorld({ creatable: false }).service.isCreatable('mail')).toBe(false);
        expect(configWorld({ definition: mailDefinition({ multiple: false }) }).service.isCreatable('mail')).toBe(false);
    });
});

describe('the settings view', () => {
    it('reports sources, never an env value', async () => {
        const { service, real } = configWorld({ declared: (definition) => [declareMail(definition, 'mail-work', { MAIL_HOST: 'env-host.example', MAIL_PASSWORD: PASSWORD }, { loadedRevision: 1 })] });

        await real.create('mail-work', 'mail', { settings: { port: 993, host: 'stored-host' } });

        const view = await describeOnly(service);
        const body = JSON.stringify(view);

        expect(body).not.toContain('env-host.example');
        expect(body).not.toContain(PASSWORD);
        expect(view).toEqual({
            type: 'mail',
            state: 'configured',
            settings: { port: 993 },
            fields: [
                { key: 'host', source: { kind: 'env', variable: 'MAIL_HOST' } },
                { key: 'port', source: { kind: 'store' } },
                {
                    key: 'password',
                    source: { kind: 'env', variable: 'MAIL_PASSWORD' },
                    set: true,
                },
            ],
            revision: 1,
            generation: expect.any(String),
            restartRequired: false,
            editable: true,
            deletable: false,
        });
    });

    it('stays readable on a store without connections', async () => {
        const { service } = configWorld({ noConfigs: true, declared: (definition) => [declareMail(definition, 'mail-work')] });

        expect(await describeOnly(service)).toMatchObject({
            state: 'not_configured',
            editable: false,
            deletable: false,
            revision: 0,
        });
    });

    describe('the state', () => {
        // the start resolved the revision it loaded: the host alone, no password
        const declareIncomplete = (definition: ConnectionTypeDefinition) => [declareMail(definition, 'mail-work', {}, {
            account: 'work',
            loadedRevision: 1,
            resolved: resolveConnection({
                definition,
                name: 'mail-work',
                readVariable: () => undefined,
                stored: { host: 'h' },
            }),
        })];

        it('reports an incomplete connection and the labels it lacks', async () => {
            const { service, real } = configWorld({ declared: declareIncomplete });

            await real.create('mail-work', 'mail', { settings: { host: 'h' } });

            expect(await describeOnly(service)).toMatchObject({ state: 'incomplete', missing: ['Password'] });
        });

        it('reports the state of an account created after the start', async () => {
            const { service, real } = configWorld();

            await real.create('mail-late', 'mail', { settings: { host: 'h' }, secrets: { set: { password: PASSWORD } } });

            expect(await service.list(admin)).toEqual([{
                name: 'mail-late',
                type: 'mail',
                account: 'late',
                state: 'configured',
                pending: true,
                editable: true,
                deletable: true,
            }]);
            expect(await describeOnly(service)).toMatchObject({ state: 'configured' });
        });

        it('says why the last start could not use a complete connection, until a save waits for a restart', async () => {
            const definition = mailDefinition();
            const entry = declareMail(definition, 'mail-work', {}, { loadedRevision: 1 });

            entry.resolved = {
                ...entry.resolved,
                state: 'incomplete',
                reason: 'approvalUrl is required, or PUBLIC_URL.',
            };

            const { service, real } = configWorld({ definition, declared: () => [entry] });

            await real.create('mail-work', 'mail', { settings: { host: 'h' }, secrets: { set: { password: PASSWORD } } });

            expect(await describeOnly(service)).toMatchObject({ state: 'incomplete', reason: 'approvalUrl is required, or PUBLIC_URL.' });

            await real.update('mail-work', { settings: { host: 'h2' } });

            const after = await describeOnly(service);

            expect(after.state).toBe('configured');
            expect(after.reason).toBeUndefined();
        });

        it('is resettable only after a failed load, editable and with secrets a keyring at hand does not open', async () => {
            const definition = mailDefinition();
            const entry = declareMail(definition, 'mail-work', {}, { loadedRevision: 1 });
            let keyring: ReturnType<typeof createKeyring> | undefined = createKeyring([{ id: 'k1', key: new Uint8Array(32) }]);
            const { service, real } = configWorld({
                definition,
                declared: () => [entry],
                keyring: () => {
                    if (!keyring) {
                        throw new InvalidAgentDefinitionError('ENCRYPTION_KEYS is not set.');
                    }

                    return keyring;
                },
            });

            await real.create('mail-work', 'mail', { settings: { host: 'h' }, secrets: { set: { password: PASSWORD } } });
            entry.resolved = {
                ...entry.resolved, 
                state: 'failed', 
                reason: 'cannot be read', 
            };

            // the secrets open by now, as after a restored key: the reset would be refused
            expect(await describeOnly(service)).not.toHaveProperty('resettable');

            keyring = undefined;
            expect(await describeOnly(service)).toMatchObject({ state: 'failed', reason: 'cannot be read' });
            expect(await describeOnly(service)).not.toHaveProperty('resettable');

            keyring = createKeyring([{ id: 'k2', key: new Uint8Array(32) }]);
            expect(await describeOnly(service)).toMatchObject({ state: 'failed', resettable: true });

            entry.editable = false;
            expect(await describeOnly(service)).not.toHaveProperty('resettable');
            entry.editable = true;

            // a settings-only save waits for a restart: the secrets still do not open, and the reset would be taken
            await real.update('mail-work', { settings: { host: 'h2' } });
            expect(await describeOnly(service)).toMatchObject({
                state: 'configured', 
                restartRequired: true, 
                resettable: true, 
            });

            // the reset leaves nothing to discard, though it waits for the restart too
            await real.reset('mail-work', 'test');

            const after = await describeOnly(service);

            expect(after).toMatchObject({ state: 'incomplete', restartRequired: true });
            expect(after).not.toHaveProperty('resettable');
        });

        it('stays resettable while a settings-only save of a failed connection is being applied', async () => {
            const {
                declared,
                real,
                rotateKeyring,
                service,
            } = configWorld({ declared: (definition) => [declareMail(definition, 'mail-work', {}, { loadedRevision: 1, reload: () => Promise.resolve() })] });

            await real.create('mail-work', 'mail', { settings: { host: 'h' }, secrets: { set: { password: PASSWORD } } });
            rotateKeyring();
            declared[0]!.resolved = { ...declared[0]!.resolved, state: 'failed' };
            await real.update('mail-work', { settings: { host: 'h2' } });

            expect(await describeOnly(service)).toMatchObject({ applying: true, resettable: true });
        });

        it('reports a connection whose stored secrets the last start could not read as failed, until a save waits for a restart', async () => {
            const reason = 'The stored secrets cannot be read (decryption_failed): Decryption failed: wrong key, wrong context or tampered data.';
            const definition = mailDefinition();
            const entry = declareMail(definition, 'mail-work', {}, { loadedRevision: 1 });

            entry.resolved = {
                ...entry.resolved,
                state: 'failed',
                reason,
            };

            const { service, real } = configWorld({ definition, declared: () => [entry] });

            await real.create('mail-work', 'mail', { settings: { host: 'h' }, secrets: { set: { password: PASSWORD } } });

            const view = await describeOnly(service);

            expect(view).toMatchObject({
                state: 'failed',
                reason,
                restartRequired: false,
            });
            expect(view.missing).toBeUndefined();

            await real.update('mail-work', { secrets: { set: { password: PASSWORD } } });

            const after = await describeOnly(service);

            expect(after).toMatchObject({ state: 'configured', restartRequired: true });
            expect(after.reason).toBeUndefined();
        });
    });

    describe('a connection that applies a stored change by itself', () => {
        const STORED = { settings: { host: 'h' }, secrets: { set: { password: PASSWORD } } };
        const reload = () => Promise.resolve();

        it('a differing revision of a connection with a hook is applying, not restartRequired, and hides the stale state and reason', async () => {
            const definition = mailDefinition();
            const entry = declareMail(definition, 'mail-work', {}, { loadedRevision: 1, reload });

            entry.resolved = {
                ...entry.resolved,
                state: 'incomplete',
                reason: 'refused by the last load',
            };

            const { service, real } = configWorld({ definition, declared: () => [entry] });

            await real.create('mail-work', 'mail', STORED);

            const before = await describeOnly(service);

            expect(before).toMatchObject({
                state: 'incomplete',
                reason: 'refused by the last load',
                restartRequired: false,
            });
            expect(before).not.toHaveProperty('applying');

            await real.update('mail-work', { settings: { host: 'h2' } });

            const after = await describeOnly(service);

            expect(after).toMatchObject({
                state: 'configured',
                applying: true,
                restartRequired: false,
            });
            expect(after).not.toHaveProperty('reason');
        });

        it('a recreated row (another generation) of a type whose provider has a hook is applying', async () => {
            const {
                service,
                real,
                connections,
                declared,
            } = configWorld({
                reload,
                declared: (definition) => [declareMail(definition, 'mail-work', {}, { loadedRevision: 1 })],
            });

            await real.create('mail-work', 'mail', STORED);
            declared[0]!.loadedGeneration = (await connections.findOneOrFail('mail-work')).id;
            expect(await describeOnly(service)).not.toHaveProperty('applying');

            await real.delete('mail-work', 'test');
            await real.create('mail-work', 'mail', STORED);

            expect(await describeOnly(service)).toMatchObject({
                revision: 1,
                applying: true,
                restartRequired: false,
            });
        });

        it.each([
            { waits: 'for the reload', reload },
            { waits: 'for a restart', reload: undefined },
        ])('lists a connection as pending while its stored state waits $waits', async (options) => {
            const {
                service,
                real,
                declared,
            } = configWorld({
                ...(options.reload && { reload: options.reload }),
                declared: (definition) => [declareMail(definition, 'mail-work', {}, { loadedRevision: 1 })],
            });

            await real.create('mail-work', 'mail', STORED);
            expect((await service.list(admin))[0]).not.toHaveProperty('pending');

            await real.update('mail-work', { settings: { host: 'h2' } });
            expect((await service.list(admin))[0]).toMatchObject({ pending: true });

            declared[0]!.loadedRevision = 2;
            expect((await service.list(admin))[0]).not.toHaveProperty('pending');
        });

        it('a connection without a hook keeps restartRequired and has no applying', async () => {
            const { service, real } = configWorld({ declared: (definition) => [declareMail(definition, 'mail-work', {}, { loadedRevision: 1 })] });

            await real.create('mail-work', 'mail', STORED);
            await real.update('mail-work', { settings: { host: 'h2' } });

            const view = await describeOnly(service);

            expect(view.restartRequired).toBe(true);
            expect(view).not.toHaveProperty('applying');
        });

        it('a stored account no process loaded is applying when its type\'s provider has a hook', async () => {
            const { service, real } = configWorld({ reload });

            await real.create('mail-late', 'mail', STORED);

            expect(await describeOnly(service)).toMatchObject({
                state: 'configured',
                applying: true,
                restartRequired: false,
            });
        });

        it('asks for a restart once the reload of the stored state was given up, and is applying again after another save', async () => {
            const asked: unknown[] = [];
            const { service, real } = configWorld({
                reload,
                declared: (definition) => [declareMail(definition, 'mail-work', {}, { loadedRevision: 1 })],
                isReloadAbandoned: (connection) => {
                    asked.push(connection);

                    return connection.revision === 2;
                },
            });

            await real.create('mail-work', 'mail', STORED);
            await describeOnly(service);
            // nothing is pending: nobody asks
            expect(asked).toEqual([]);

            await real.update('mail-work', { settings: { host: 'h2' } });

            const abandoned = await describeOnly(service);

            expect(abandoned.restartRequired).toBe(true);
            expect(abandoned).not.toHaveProperty('applying');
            expect(asked.at(-1)).toEqual({
                name: 'mail-work',
                type: 'mail',
                revision: 2,
                generation: abandoned.generation,
            });

            await real.update('mail-work', { settings: { host: 'h3' } });
            expect(await describeOnly(service)).toMatchObject({ applying: true, restartRequired: false });
        });

        it('a row a session created after the load holds no saved change: neither applying nor a restart', async () => {
            const { service, real } = configWorld({ reload, declared: (definition) => [declareMail(definition, 'mail-work')] });

            await real.create('mail-work', 'mail', {});

            const bare = await describeOnly(service);

            expect(bare).toMatchObject({
                state: 'not_configured',
                revision: 0,
                restartRequired: false,
            });
            expect(bare).not.toHaveProperty('applying');

            await real.update('mail-work', STORED);
            expect(await describeOnly(service)).toMatchObject({ applying: true });
        });

        it('a pinned connection is never applying: its leftover row is no pending change', async () => {
            const { service, real } = configWorld({ reload, declared: (definition) => [declareMail(definition, 'mail-work', {}, { editable: false })] });

            await real.create('mail-work', 'mail', STORED);

            const view = await describeOnly(service);

            expect(view.restartRequired).toBe(false);
            expect(view).not.toHaveProperty('applying');
        });
    });
});
