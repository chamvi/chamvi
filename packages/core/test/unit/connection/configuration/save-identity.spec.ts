/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { describe, expect, it } from 'vitest';
import { ConflictError } from '@chamvi/errors';
import {
    PASSWORD,
    configWorld,
    declareMail,
    saveAsForm,
} from '../../../utils/connection-config.ts';

describe('identity on save', () => {
    const worldOfTwo = async () => {
        const context = configWorld({ declared: (definition) => [declareMail(definition, 'mail-a', {}, { deletable: true })] });

        await context.real.create('mail-a', 'mail', { settings: { host: 'a.test' }, secrets: { set: { password: PASSWORD } } });
        await context.real.create('mail-b', 'mail', { settings: { host: 'b.test' }, secrets: { set: { password: PASSWORD } } });

        return context;
    };

    it('refuses editing an account to the identity of another', async () => {
        const { service, real } = await worldOfTwo();
        const promise = saveAsForm(service, 'mail-b', { settings: { host: 'a.test' }, secrets: { set: { password: PASSWORD } } });

        await expect(promise).rejects.toBeInstanceOf(ConflictError);
        await expect(promise).rejects.toMatchObject({ message: 'An account with the same identity already exists.' });
        expect((await real.describe('mail-b'))?.settings).toEqual({ host: 'b.test' });
    });

    it('compares against what is stored now, not the last start', async () => {
        const { service, real } = await worldOfTwo();

        await real.update('mail-a', { settings: { host: 'moved.test' } });

        const taken = saveAsForm(service, 'mail-b', { settings: { host: 'moved.test' }, secrets: { set: { password: PASSWORD } } });

        await expect(taken).rejects.toBeInstanceOf(ConflictError);
        await expect(taken).rejects.toMatchObject({ message: 'An account with the same identity already exists.' });

        const freed = await saveAsForm(service, 'mail-b', { settings: { host: 'a.test' }, secrets: { set: { password: PASSWORD } } });

        expect(freed.settings).toEqual({ host: 'a.test' });
    });

    it('lets an account keep its own identity', async () => {
        const { service } = await worldOfTwo();

        expect((await saveAsForm(service, 'mail-b', { settings: { host: 'b.test', port: 1 } })).settings).toEqual({ host: 'b.test', port: 1 });
    });
});

describe('a save that changes nothing', () => {
    it('writes nothing for an empty body', async () => {
        const { service, real } = configWorld();

        await real.create('mail-work', 'mail', { settings: { host: 'h' }, secrets: { set: { password: PASSWORD } } });

        expect((await saveAsForm(service, 'mail-work', {})).revision).toBe(1);
        expect((await real.describe('mail-work'))?.revision).toBe(1);
    });

    it('writes nothing for the stored settings and an untouched secret input', async () => {
        const { service, real } = configWorld({ declared: (definition) => [declareMail(definition, 'mail-work', {}, { loadedRevision: 1 })] });

        await real.create('mail-work', 'mail', { settings: { host: 'h', port: 993 }, secrets: { set: { password: PASSWORD } } });

        const view = await saveAsForm(service, 'mail-work', { settings: { port: 993, host: 'h' }, secrets: { set: { password: '' } } });

        expect(view.restartRequired).toBe(false);
        expect((await real.describe('mail-work'))?.revision).toBe(1);
    });

    it('still writes a changed setting', async () => {
        const { service, real } = configWorld();

        await real.create('mail-work', 'mail', { settings: { host: 'h', port: 993 }, secrets: { set: { password: PASSWORD } } });
        await saveAsForm(service, 'mail-work', { settings: { host: 'h' } });

        expect(await real.describe('mail-work')).toMatchObject({ settings: { host: 'h' }, revision: 2 });
    });

    it('creates no row for a declared connection', async () => {
        const { service, connections } = configWorld({ declared: (definition) => [declareMail(definition, 'mail-work', { MAIL_HOST: 'h', MAIL_PASSWORD: 'x' })] });

        expect((await saveAsForm(service, 'mail-work', {})).restartRequired).toBe(false);
        expect(await connections.findOne('mail-work')).toBeUndefined();
    });

    it.each([true, false])('is written as another revision only while the provider wants a retry: %s', async (retry) => {
        const { service, real } = configWorld({
            declared: (definition) => [declareMail(definition, 'mail-work', {}, {
                loadedRevision: 1,
                reload: async () => {},
                wantsRetry: () => retry,
            })],
        });

        await real.create('mail-work', 'mail', { settings: { host: 'h' }, secrets: { set: { password: PASSWORD } } });
        await saveAsForm(service, 'mail-work', { settings: { host: 'h' } });

        expect(await real.describe('mail-work')).toMatchObject({
            settings: { host: 'h' },
            secretsSet: ['password'],
            revision: retry ? 2 : 1,
        });
    });
});
