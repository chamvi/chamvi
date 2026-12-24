/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { describe, expect, it } from 'vitest';
import { ConflictError } from '@chamvi/errors';
import { ConnectionChangedError, resolveConnection } from '@chamvi/core';
import type { ConnectionTypeDefinition } from '@chamvi/core';
import {
    PASSWORD,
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
