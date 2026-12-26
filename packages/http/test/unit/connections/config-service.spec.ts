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
import { assertConnectionCreate, canWriteConnection, connectionResource } from '@chamvi/core';
import type { ActorContext, IConnectionConfigService } from '@chamvi/core';
import type { ConnectionSettingsView } from '@chamvi/core-kit';
import { ForbiddenError } from '@chamvi/errors';
import { ControllableClock } from '@chamvi/test-kit';
import { ConnectionConfigHttpService } from '../../../src/connections/service/index.ts';
import { principalOf } from '../../utils/principal.ts';

const VIEW: ConnectionSettingsView = {
    type: 'mail',
    state: 'configured',
    settings: {},
    fields: [],
    revision: 1,
    restartRequired: false,
    editable: true,
    deletable: true,
};
const writer = principalOf(Permission.CONNECTION_WRITE);

/** The http service over a core service that answers with fixed values and records its calls. */
function setup() {
    const core = {
        list: vi.fn<IConnectionConfigService['list']>(async () => []),
        isCreatable: vi.fn<IConnectionConfigService['isCreatable']>(() => true),
        create: vi.fn<IConnectionConfigService['create']>(async () => ({ name: 'mail-work', ...VIEW })),
        getOne: vi.fn<IConnectionConfigService['getOne']>(async () => VIEW),
        save: vi.fn<IConnectionConfigService['save']>(async () => VIEW),
        reset: vi.fn<IConnectionConfigService['reset']>(async () => VIEW),
        delete: vi.fn<IConnectionConfigService['delete']>(async () => ({ restartRequired: true })),
        test: vi.fn<IConnectionConfigService['test']>(async () => ({ ok: true })),
        describeStored: vi.fn<IConnectionConfigService['describeStored']>(async () => undefined),
        readStored: vi.fn<IConnectionConfigService['readStored']>(async () => undefined),
    };
    const service = new ConnectionConfigHttpService({
        connectionTypes: () => [],
        connectionConfigService: core,
        clock: new ControllableClock(new Date(1_000_000)),
        uiPages: () => [],
        basePath: '',
    });

    return { core, service };
}

/** The actor stands for `writer`: it holds the write grant and no create grant. */
async function expectWriter(actor: ActorContext | undefined): Promise<void> {
    expect(await canWriteConnection(actor!, connectionResource('mail-work', 'mail'))).toBe(true);
    await expect(assertConnectionCreate(actor!, 'mail')).rejects.toBeInstanceOf(ForbiddenError);
    expect(actor!.identity).toMatchObject({ id: writer.id });
}

describe('ConnectionConfigHttpService', () => {
    it('creates with the type, the body and the principal as actor', async () => {
        const { core, service } = setup();
        const body = { account: 'work', settings: {} };

        expect(await service.create('mail', body, writer)).toEqual({ name: 'mail-work', ...VIEW });
        expect(core.create).toHaveBeenCalledExactlyOnceWith('mail', body, expect.anything());
        expect(core.create.mock.calls[0]![1]).toBe(body);
        await expectWriter(core.create.mock.calls[0]![2]);
    });

    it('reads by name as the principal', async () => {
        const { core, service } = setup();

        expect(await service.read('mail-work', writer)).toBe(VIEW);
        expect(core.getOne).toHaveBeenCalledExactlyOnceWith('mail-work', expect.anything());
        await expectWriter(core.getOne.mock.calls[0]![1]);
    });

    it('saves the body as it came', async () => {
        const { core, service } = setup();
        const body = { revision: 0, settings: { host: 'h' } };

        expect(await service.update('mail-work', body, writer)).toBe(VIEW);
        expect(core.save).toHaveBeenCalledExactlyOnceWith('mail-work', body, expect.anything(), `http:${writer.id}`);
        expect(core.save.mock.calls[0]![1]).toBe(body);
        await expectWriter(core.save.mock.calls[0]![2]);
    });

    it('resets with the body as it came', async () => {
        const { core, service } = setup();
        const body = { revision: 3, generation: 'g' };

        expect(await service.reset('mail-work', body, writer)).toBe(VIEW);
        expect(core.reset.mock.calls[0]![1]).toBe(body);
    });

    it('reset and update pass the owner http:<principal id> and the actor of the principal', async () => {
        const { core, service } = setup();

        await service.reset('mail-work', { revision: 0 }, writer);
        await service.update('mail-work', { revision: 0 }, writer);

        for (const method of [core.reset, core.save]) {
            expect(method).toHaveBeenCalledExactlyOnceWith('mail-work', { revision: 0 }, expect.anything(), `http:${writer.id}`);
            await expectWriter(method.mock.calls[0]![2]);
        }
    });

    it('deletes under a lease owner naming the principal', async () => {
        const { core, service } = setup();

        expect(await service.delete('mail-work', writer)).toEqual({ restartRequired: true });
        expect(core.delete).toHaveBeenCalledExactlyOnceWith('mail-work', expect.anything(), `http:${writer.id}`);
        await expectWriter(core.delete.mock.calls[0]![1]);
    });

    it('tests with the very signal of the caller', async () => {
        const { core, service } = setup();
        const { signal } = new AbortController();

        expect(await service.test('mail-work', signal, writer)).toEqual({ ok: true });
        expect(core.test).toHaveBeenCalledExactlyOnceWith('mail-work', signal, expect.anything());
        expect(core.test.mock.calls[0]![1]).toBe(signal);
        await expectWriter(core.test.mock.calls[0]![2]);
    });
});
