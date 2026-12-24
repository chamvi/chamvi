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
import { CONNECTION_TEST_TIMEOUT_MS, resolveConnection } from '@chamvi/core';
import type { ConnectionTypeDefinition } from '@chamvi/core';
import {
    PASSWORD,
    actorOf,
    admin,
    configWorld,
    declareMail,
    mailDefinition,
    restricted,
} from '../../../utils/connection-config.ts';

type ConnectionTest = NonNullable<ConnectionTypeDefinition['test']>;

const STORED = { settings: { host: 'h' }, secrets: { set: { password: PASSWORD } } };
const { signal } = new AbortController();

const passingTest = () => vi.fn<ConnectionTest>(async () => undefined);

describe('testing', () => {
    it('ends a test that never answers at its deadline, aborting its signal', async () => {
        let seen: AbortSignal | undefined;
        const {
            service,
            real,
            clock,
        } = configWorld({
            definition: mailDefinition({
                test: (_values, inner) => {
                    seen = inner;

                    return Promise.withResolvers<void>().promise;
                },
            }),
            declared: (definition) => [declareMail(definition, 'mail-work')],
        });

        await real.create('mail-work', 'mail', STORED);

        const pending = service.test('mail-work', signal, admin);

        await vi.waitFor(() => expect(seen).toBeDefined());
        expect(CONNECTION_TEST_TIMEOUT_MS).toBe(30_000);
        clock.advance(CONNECTION_TEST_TIMEOUT_MS - 1);
        expect(seen?.aborted).toBe(false);
        clock.advance(1);

        expect(await pending).toEqual({ ok: false, message: 'The connection test timed out.' });
        expect(seen?.aborted).toBe(true);
    });

    it('runs over the saved values', async () => {
        const test = passingTest();
        const { service, real } = configWorld({
            definition: mailDefinition({ test }),
            declared: (definition) => [declareMail(definition, 'mail-work')],
        });

        await real.create('mail-work', 'mail', { settings: { host: 'saved-host' }, secrets: { set: { password: PASSWORD } } });

        expect(await service.test('mail-work', signal, actorOf(restricted(Permission.CONNECTION_WRITE, { name: 'mail-work' })))).toEqual({ ok: true });
        expect(test).toHaveBeenCalledTimes(1);
        expect(test.mock.calls[0]?.[0]).toEqual({ host: 'saved-host', password: PASSWORD });
    });

    it('lets an env value win over a saved one', async () => {
        const test = passingTest();
        const { service, real } = configWorld({
            definition: mailDefinition({ test }),
            declared: (definition) => [declareMail(definition, 'mail-work', { MAIL_HOST: 'env-host', MAIL_PASSWORD: 'env-secret' })],
        });

        await real.create('mail-work', 'mail', { settings: { host: 'saved-host', port: 1 } });
        await service.test('mail-work', signal, admin);

        expect(test.mock.calls[0]?.[0]).toEqual({
            host: 'env-host',
            port: 1,
            password: 'env-secret',
        });
    });

    it('passes the stored field keys to the test, without the keys env or code lock', async () => {
        const test = passingTest();
        const { service, real } = configWorld({
            definition: mailDefinition({ test }),
            declared: (definition) => [declareMail(definition, 'mail-work', {}, {
                resolved: resolveConnection({
                    definition,
                    name: 'mail-work',
                    readVariable: (variable) => (variable === 'MAIL_HOST' ? 'env-host' : undefined),
                    stored: { host: 'h', password: PASSWORD },
                }),
            })],
        });

        await real.create('mail-work', 'mail', STORED);
        await service.test('mail-work', signal, admin);

        expect(test.mock.calls[0]?.[0]).toEqual({ host: 'env-host', password: PASSWORD });
        expect(test.mock.calls[0]?.[2]).toEqual({ stored: ['password'] });
    });

    it('passes the stored field keys to the test a declared connection brings itself', async () => {
        const test = passingTest();
        const { service, real } = configWorld({ declared: (definition) => [declareMail(definition, 'mail-work', {}, { test })] });

        await real.create('mail-work', 'mail', STORED);
        await service.test('mail-work', signal, admin);

        expect(test.mock.calls[0]?.[2]?.stored.toSorted()).toEqual(['host', 'password']);
    });

    it('passes every stored key for an account no process loaded', async () => {
        const test = passingTest();
        const { service, real } = configWorld({ definition: mailDefinition({ test }) });

        await real.create('mail-work', 'mail', { settings: { host: 'h', port: 1 }, secrets: { set: { password: PASSWORD } } });
        await service.test('mail-work', signal, admin);

        expect(test.mock.calls[0]?.[2]?.stored.toSorted()).toEqual(['host', 'password', 'port']);
    });

    it('passes an empty list for a connection set in code', async () => {
        const test = passingTest();
        const definition = mailDefinition({ test });
        const { service, real } = configWorld({
            definition,
            declared: (types) => [declareMail(types, 'mail-work', {}, {
                editable: false,
                resolved: resolveConnection({
                    definition: types,
                    name: 'mail-work',
                    readVariable: () => undefined,
                    preset: {
                        host: { value: 'code-host', source: { kind: 'code' } },
                        password: { value: 'code-secret', source: { kind: 'code' } },
                    },
                }),
            })],
        });

        // a row an earlier deployment left does not count
        await real.create('mail-work', 'mail', STORED);
        await service.test('mail-work', signal, admin);

        expect(test.mock.calls[0]?.[0]).toEqual({ host: 'code-host', password: 'code-secret' });
        expect(test.mock.calls[0]?.[2]).toEqual({ stored: [] });
    });

    it('hides the message of an error it does not know', async () => {
        const { service, real } = configWorld({
            definition: mailDefinition({
                test: async () => {
                    throw new Error('raw driver detail');
                },
            }),
            declared: (definition) => [declareMail(definition, 'mail-work')],
        });

        await real.create('mail-work', 'mail', STORED);

        expect(await service.test('mail-work', signal, admin)).toEqual({ ok: false, message: 'The connection test failed.' });
    });

    it('says a connection set in code cannot be tested instead of asking to save it', async () => {
        const { service } = configWorld({
            definition: mailDefinition({ test: async () => undefined }),
            declared: (types) => [declareMail(types, 'mail-work', {}, { editable: false })],
        });
        const promise = service.test('mail-work', signal, admin);

        await expect(promise).rejects.toBeInstanceOf(ConflictError);
        await expect(promise).rejects.toMatchObject({ message: 'The connection "mail-work" is set in code and cannot be tested here.' });
    });

    it('never tests a connection set in code with the row an earlier deployment left', async () => {
        const test = passingTest();
        const { service, real } = configWorld({
            definition: mailDefinition({ test }),
            declared: (types) => [declareMail(types, 'mail-work', {}, { editable: false })],
        });

        await real.create('mail-work', 'mail', { settings: { host: 'leftover' }, secrets: { set: { password: PASSWORD } } });

        const promise = service.test('mail-work', signal, admin);

        await expect(promise).rejects.toBeInstanceOf(ConflictError);
        await expect(promise).rejects.toMatchObject({ message: 'The connection "mail-work" is set in code and cannot be tested here.' });
        expect(test).not.toHaveBeenCalled();
    });

    it('needs write, a test and complete values', async () => {
        const test = passingTest();
        const { service } = configWorld({
            definition: mailDefinition({ test }),
            declared: (types) => [declareMail(types, 'mail-work')],
        });
        const without = configWorld({ declared: (types) => [declareMail(types, 'mail-work')] });

        await expect(service.test('mail-work', signal, actorOf(restricted(Permission.CONNECTION_READ, { name: 'mail-work' }))))
            .rejects.toBeInstanceOf(ForbiddenError);

        const incomplete = service.test('mail-work', signal, admin);

        await expect(incomplete).rejects.toBeInstanceOf(ConflictError);
        await expect(incomplete).rejects.toMatchObject({ message: 'Save Host, Password first.' });

        const untestable = without.service.test('mail-work', signal, admin);

        await expect(untestable).rejects.toBeInstanceOf(NotFoundError);
        await expect(untestable).rejects.toMatchObject({ message: 'The connection type "mail" offers no test.' });
        expect(test).not.toHaveBeenCalled();
    });

    it('runs with the caller\'s signal', async () => {
        const test = passingTest();
        const { service, real } = configWorld({ definition: mailDefinition({ test }) });
        const controller = new AbortController();

        await real.create('mail-work', 'mail', { settings: { host: 'imap.example.org' }, secrets: { set: { password: PASSWORD } } });
        await service.test('mail-work', controller.signal, admin);

        const [values, inner] = test.mock.calls[0] ?? [];

        expect(values).toEqual({ host: 'imap.example.org', password: PASSWORD });
        expect(inner?.aborted).toBe(false);
        controller.abort();
        expect(inner?.aborted).toBe(true);
    });
});
