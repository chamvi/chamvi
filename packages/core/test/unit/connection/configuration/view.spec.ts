/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { describe, expect, it } from 'vitest';
import type { ConnectionSettingsView } from '@chamvi/core-kit';
import { resolveConnection } from '@chamvi/core';
import type { ConnectionTypeDefinition } from '@chamvi/core';
import {
    PASSWORD,
    configWorld,
    declareMail,
    mailDefinition,
} from '../../../utils/connection-config.ts';
import type { ConfigWorld } from '../../../utils/connection-config.ts';

/** The view of the only target there is. */
async function describeOnly(service: ConfigWorld['service']): Promise<ConnectionSettingsView> {
    const targets = await service.getTargets();

    expect(targets).toHaveLength(1);

    return service.describe(targets[0]!);
}

describe('getTargets', () => {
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

        const targets = await service.getTargets();

        expect(targets.map((target) => target.name)).toEqual(['mail-z', 'mail-kept', 'mail-a']);
        expect(targets.map((target) => target.declared?.name)).toEqual(['mail-z', 'mail-kept', undefined]);
        expect(targets.every((target) => target.definition.type === 'mail')).toBe(true);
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

        expect((await service.getTargets()).map((target) => target.name)).toEqual(['mail-work', 'mail-other']);
    });

    it('a row of a type whose provider is not creatable is no target', async () => {
        const { service, real } = configWorld({ creatable: false });

        await real.create('mail-work', 'mail', { settings: { host: 'h' } });

        expect(await service.getTargets()).toEqual([]);
    });
});

describe('describe', () => {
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

            expect(await service.getTargets()).toEqual([{ name: 'mail-late', definition: expect.objectContaining({ type: 'mail' }) }]);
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
});
