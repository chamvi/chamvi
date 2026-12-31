/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { describe, expect, it } from 'vitest';
import { ConflictError } from '@chamvi/errors';
import { resolveConnection } from '@chamvi/core';
import type { ConnectionTypeDefinition } from '@chamvi/core';
import {
    PASSWORD,
    admin,
    configWorld,
    issuesOf,
    saveAsForm,
} from '../../../utils/connection-config.ts';

/** `mode` decides: `keyed` needs the key, `open` the URL. */
const definition: ConnectionTypeDefinition = {
    type: 'mail',
    label: 'Mail',
    multiple: true,
    fields: [
        {
            key: 'mode',
            label: 'Mode',
            kind: 'select',
            options: ['keyed', 'open'],
            required: true,
        },
        {
            key: 'key',
            label: 'Key',
            kind: 'secret',
        },
        {
            key: 'url',
            label: 'URL',
            kind: 'string',
        },
    ],
    missing: (values) => {
        if (values.mode === 'keyed') {
            return values.key === undefined ? ['key'] : [];
        }

        return values.mode === 'open' && values.url === undefined ? ['url'] : [];
    },
    test: async () => {},
};

const create = (settings: Record<string, unknown>, secrets?: Record<string, string>) => {
    const world = configWorld({ definition });

    return {
        world,
        created: world.service.create('mail', {
            account: 'work',
            settings,
            ...(secrets && { secrets }),
        }, admin),
    };
};

describe('a requirement another field decides', () => {
    it('refuses a create without the field its mode needs, and takes one with it', async () => {
        expect(await issuesOf(create({ mode: 'keyed' }).created)).toEqual([[['secrets', 'set', 'key'], 'is required']]);
        expect(await issuesOf(create({ mode: 'open' }).created)).toEqual([[['settings', 'url'], 'is required']]);
        expect(await issuesOf(create({}).created)).toEqual([[['settings', 'mode'], 'is required']]);
        expect(await create({ mode: 'open', url: 'x' }).created).toMatchObject({ state: 'configured' });
        expect(await create({ mode: 'keyed' }, { key: PASSWORD }).created).toMatchObject({ state: 'configured' });
    });

    it('counts a stored secret, and asks for the other field once the mode changes', async () => {
        const { world, created } = create({ mode: 'keyed' }, { key: PASSWORD });

        await created;

        expect(await saveAsForm(world.service, 'mail-work', { settings: { mode: 'keyed', url: 'x' } })).toMatchObject({ state: 'configured' });
        expect(await issuesOf(saveAsForm(world.service, 'mail-work', { settings: { mode: 'open' } }))).toEqual([[['settings', 'url'], 'is required']]);
    });

    it('is incomplete, and not tested, once the needed secret is cleared', async () => {
        const { world, created } = create({ mode: 'keyed' }, { key: PASSWORD });

        await created;

        expect(await saveAsForm(world.service, 'mail-work', { secrets: { clear: ['key'] } })).toMatchObject({ state: 'incomplete', missing: ['Key'] });

        const test = world.service.test('mail-work', new AbortController().signal, admin);

        await expect(test).rejects.toBeInstanceOf(ConflictError);
        await expect(test).rejects.toThrow('Save Key first.');
    });

    it('leaves a start incomplete, naming the field', () => {
        const resolve = (stored: Record<string, string>) => resolveConnection({
            definition,
            name: 'mail-work',
            readVariable: () => undefined,
            stored,
        });

        expect(resolve({ mode: 'keyed' })).toMatchObject({ state: 'incomplete', missing: ['key'] });
        expect(resolve({ mode: 'keyed', key: PASSWORD })).toMatchObject({ state: 'configured', missing: [] });
        expect(resolve({ mode: 'open' })).toMatchObject({ state: 'incomplete', missing: ['url'] });
    });
});
