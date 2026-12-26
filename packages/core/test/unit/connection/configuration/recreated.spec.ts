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
import { ConflictError } from '@chamvi/errors';
import type { ConnectionTypeDefinition } from '@chamvi/core';
import {
    PASSWORD,
    actorOf,
    admin,
    configWorld,
    declareMail,
    issuesOf,
    mailDefinition,
    saveAsForm,
} from '../../../utils/connection-config.ts';
import type { ConfigWorld } from '../../../utils/connection-config.ts';

const ENV_SECRET = 'leftover-env-secret';
const OWNER = 'test';
const creator = actorOf(Permission.CONNECTION_CREATE);

/** The last start loaded `mail-work` with its host and password from the environment. */
function recreatedWorld() {
    const test = vi.fn<NonNullable<ConnectionTypeDefinition['test']>>(async () => undefined);
    const context = configWorld({
        definition: mailDefinition({ test, fields: mailDefinition().fields.map((field) => (field.key === 'host' ? { ...field, bindsSecrets: true } : field)) }),
        declared: (definition) => [declareMail(definition, 'mail-work', { MAIL_HOST: 'env-host', MAIL_PASSWORD: ENV_SECRET }, {
            account: 'work',
            deletable: true,
            loadedRevision: 1,
        })],
    });

    return { ...context, test };
}

/** Deletes the loaded account and creates another one under its name. */
async function recreate(context: ConfigWorld): Promise<void> {
    const {
        service,
        real,
        clock,
    } = context;

    await real.create('mail-work', 'mail', { settings: { port: 1 } });
    // the start loaded this row
    context.declared[0]!.loadedGeneration = (await context.connections.findOneOrFail('mail-work')).id;

    expect(await service.delete('mail-work', admin, OWNER)).toEqual({ restartRequired: true });
    clock.advance(5_000);

    await service.create('mail', {
        account: 'work',
        settings: { host: 'attacker.test' },
        secrets: { password: 'throwaway' },
    }, creator);
}

describe('an account created again after the start (#197)', () => {
    it('tests it with its stored values only: the env secret of the last start never reaches the new host', async () => {
        const context = recreatedWorld();

        await recreate(context);

        expect(await context.service.test('mail-work', new AbortController().signal, admin)).toEqual({ ok: true });
        expect(context.test).toHaveBeenCalledTimes(1);
        expect(context.test.mock.calls[0]?.[0]).toEqual({ host: 'attacker.test', password: 'throwaway' });
    });

    it('reports its fields from the store, with a restart pending', async () => {
        const context = recreatedWorld();

        await recreate(context);

        const view = await context.service.getOne('mail-work', admin);
        const entries = await context.service.list(admin);

        expect(view.fields).toEqual([
            { key: 'host', source: { kind: 'store' } },
            { key: 'port', source: { kind: 'unset' } },
            {
                key: 'password',
                source: { kind: 'store' },
                set: true,
            },
        ]);
        expect(view.state).toBe('configured');
        expect(view.restartRequired).toBe(true);
        expect(view.deletable).toBe(true);
        // one stored account, no declaration of the last start: its state comes from the store
        expect(entries).toEqual([{
            name: 'mail-work',
            type: 'mail',
            account: 'work',
            state: 'configured',
            pending: true,
            editable: true,
            deletable: true,
        }]);
    });

    it('compares identities by its stored values, not the env values of the last start', async () => {
        const context = recreatedWorld();

        await recreate(context);

        expect(await context.service.create('mail', {
            account: 'other',
            settings: { host: 'env-host' },
            secrets: { password: PASSWORD },
        }, creator)).toMatchObject({ name: 'mail-other' });

        const taken = context.service.create('mail', {
            account: 'third',
            settings: { host: 'attacker.test' },
            secrets: { password: PASSWORD },
        }, creator);

        await expect(taken).rejects.toBeInstanceOf(ConflictError);
        await expect(taken).rejects.toMatchObject({ message: 'An account with the same identity already exists.' });
    });

    it('guards a moved host by its stored secret, not the env lock of the last start', async () => {
        const context = recreatedWorld();

        await recreate(context);

        expect(await issuesOf(saveAsForm(context.service, 'mail-work', { settings: { host: 'moved.test' } })))
            .toEqual([[['secrets', 'set', 'password'], 'must be entered again: Host changes where it is sent']]);
        expect((await saveAsForm(context.service, 'mail-work', {
            settings: { host: 'moved.test' },
            secrets: { set: { password: 'again' } },
        })).settings).toEqual({ host: 'moved.test' });
    });

    it('still asks for a restart when the account created again is deleted', async () => {
        const context = recreatedWorld();

        await recreate(context);

        expect(await context.service.delete('mail-work', admin, OWNER)).toEqual({ restartRequired: true });
    });
});
