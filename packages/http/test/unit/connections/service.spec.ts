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
import { ConnectionConfigService } from '@chamvi/core';
import type { IConnectionHandle, IConnectionTypeProvider } from '@chamvi/core';
import type { ConnectionStatus } from '@chamvi/core-kit';
import { ControllableClock } from '@chamvi/test-kit';
import { ConnectionHttpService } from '../../../src/connections/service/index.ts';
import { flush, restricted } from '../../utils/app.ts';
import { declareMail } from '../../utils/connections.ts';
import { principalOf } from '../../utils/principal.ts';

const QR = '2@SECRET-QR-REFERENCE';

function handleOf(name: string, options: { status?: ConnectionStatus; reset?: () => Promise<void> } = {}): IConnectionHandle {
    return {
        name,
        type: 'whatsapp',
        status: () => options.status ?? 'pairing',
        widgets: () => [{ kind: 'qr', value: QR }],
        subscribe: () => () => undefined,
        actions: options.reset ? { reset: options.reset } : {},
    };
}

function setup(handles: IConnectionHandle[], types: IConnectionTypeProvider[] = []) {
    const clock = new ControllableClock(new Date(1_000_000));
    const onError = vi.fn();
    const service = new ConnectionHttpService({
        connections: () => handles,
        connectionConfigService: new ConnectionConfigService({ types: () => types, clock }),
        clock,
        onError,
    });

    return { service, onError };
}

const nobody = principalOf();
const reader = principalOf(Permission.CONNECTION_READ);
const writer = principalOf(Permission.CONNECTION_WRITE);

describe('ConnectionHttpService', () => {
    it('lists the connections the principal may read, never widgets', async () => {
        const { service } = setup([handleOf('alpha'), handleOf('beta')]);

        expect(await service.list(nobody)).toEqual({ data: [] });
        expect(await service.list(principalOf(restricted(Permission.CONNECTION_READ, { name: 'beta' })))).toEqual({
            data: [{
                name: 'beta',
                type: 'whatsapp',
                status: 'pairing',
            }],
        });
    });

    it('joins the handles the principal may read with the configurations the service answers for it', async () => {
        const definition = {
            type: 'mail',
            label: 'Mail',
            multiple: true,
            fields: [],
        };
        const { service } = setup([handleOf('mail-a'), handleOf('mail-b')], ['mail-a', 'mail-c', 'mail-d'].map((name) => ({
            definition,
            creatable: () => false,
            connections: () => [declareMail(definition, name)],
        })));
        const { data } = await service.list(principalOf(
            restricted(Permission.CONNECTION_READ, { name: 'mail-a' }),
            restricted(Permission.CONNECTION_WRITE, { name: 'mail-c' }),
        ));

        expect(data.map(({ name, status }) => [name, status])).toEqual([['mail-a', 'pairing'], ['mail-c', 'disconnected']]);
        await expect(service.get('mail-d', principalOf(restricted(Permission.CONNECTION_READ, { name: 'mail-a' }))))
            .rejects.toMatchObject({ code: 'forbidden' });
    });

    it('never shows the widgets of a handle through a grant for the declared type of its name', async () => {
        const definition = {
            type: 'mail',
            label: 'Mail',
            multiple: true,
            fields: [],
        };
        const { service } = setup([handleOf('shared')], [{
            definition,
            creatable: () => false,
            connections: () => [declareMail(definition, 'shared')],
        }]);

        await expect(service.get('shared', principalOf(restricted(Permission.CONNECTION_WRITE, { type: 'mail' }))))
            .rejects.toMatchObject({ code: 'forbidden' });
    });

    it('lists the handles without a configuration service', async () => {
        const service = new ConnectionHttpService({
            connections: () => [handleOf('alpha')],
            connectionConfigService: undefined,
            clock: new ControllableClock(new Date(1_000_000)),
            onError: () => {},
        });

        expect((await service.list(reader)).data.map((view) => view.name)).toEqual(['alpha']);
        expect((await service.list(nobody)).data).toEqual([]);
    });

    it('refuses a detail without a grant (403), then answers an unknown name 404', async () => {
        const { service } = setup([handleOf('alpha')]);

        await expect(service.get('alpha', nobody)).rejects.toMatchObject({ code: 'forbidden' });
        await expect(service.get('nope', nobody)).rejects.toMatchObject({ code: 'forbidden' });
        await expect(service.get('nope', reader)).rejects.toMatchObject({ code: 'not_found' });
    });

    it('shows widgets to a writer only', async () => {
        const { service } = setup([handleOf('alpha')]);

        expect(await service.get('alpha', reader)).toEqual({
            name: 'alpha',
            type: 'whatsapp',
            status: 'pairing',
        });
        expect(await service.get('alpha', writer)).toEqual({
            name: 'alpha',
            type: 'whatsapp',
            status: 'pairing',
            widgets: [{ kind: 'qr', value: QR }],
            canReset: false,
            live: true,
        });
    });

    it('requires write for a writable handle: 403 for a reader, then 404', async () => {
        const { service } = setup([handleOf('alpha')]);

        await expect(service.requireWritable('alpha', reader)).rejects.toMatchObject({ code: 'forbidden' });
        await expect(service.requireWritable('nope', reader)).rejects.toMatchObject({ code: 'forbidden' });
        await expect(service.requireWritable('nope', writer)).rejects.toMatchObject({ code: 'not_found' });
        expect((await service.requireWritable('alpha', writer)).name).toBe('alpha');
    });

    it('refuses a reset without write, without a reset action and while held elsewhere', async () => {
        const reset = vi.fn(async () => undefined);
        const { service } = setup([
            handleOf('alpha', { reset }),
            handleOf('plain'),
            handleOf('held', { status: 'held_elsewhere', reset }),
        ]);

        await expect(service.reset('alpha', reader)).rejects.toMatchObject({ code: 'forbidden' });
        await expect(service.reset('plain', writer)).rejects.toMatchObject({ code: 'not_found', message: 'The connection "plain" offers no reset.' });
        await expect(service.reset('held', writer)).rejects.toMatchObject({ code: 'conflict' });
        expect(reset).not.toHaveBeenCalled();
    });

    it('starts a reset and reports its failure to onError without rejecting', async () => {
        const failure = new Error('reset failed');
        const { service, onError } = setup([handleOf('alpha', {
            reset: async () => {
                throw failure;
            },
        })]);

        expect(await service.reset('alpha', writer)).toEqual({
            name: 'alpha',
            type: 'whatsapp',
            status: 'pairing',
        });

        await flush();

        expect(onError).toHaveBeenCalledWith(failure);
    });
});
