/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    ChamviError,
    EntityConflictError,
    EntityDeadlockError,
    EntityInvalidError,
    EntityNotFoundError,
    EntityQueryError,
    EntityRelationError,
} from '@chamvi/errors';
import { describe, expect, it } from 'vitest';
import { CONNECTION_TEST_MESSAGE_MAX_LENGTH, resolveConnection } from '@chamvi/core';
import {
    PASSWORD,
    admin,
    configWorld,
    declareMail,
    mailDefinition,
    twoSecretsDefinition,
} from '../../../utils/connection-config.ts';

function failure(message: string): ChamviError {
    return new ChamviError({ message, code: 'mail_request' });
}

/** The message a caller sees when the provider's test throws `error`, with `password` and `token` saved. */
async function messageOf(error: Error, password: string, token: string): Promise<string | undefined> {
    const { service, real } = configWorld({
        definition: {
            ...twoSecretsDefinition(),
            test: async () => {
                throw error;
            },
        },
    });

    await real.create('mail-work', 'mail', { settings: {}, secrets: { set: { password, token } } });

    const result = await service.test('mail-work', new AbortController().signal, admin);

    return result.ok ? undefined : result.message;
}

describe('the message of a failed connection test', () => {
    it('removes a secret another secret is a prefix of, whatever their order', async () => {
        const message = 'login refused for sk-live-123';

        expect(await messageOf(failure(message), 'sk-', 'sk-live-123')).toBe('login refused for [secret]');
        expect(await messageOf(failure(message), 'sk-live-123', 'sk-')).toBe('login refused for [secret]');
    });

    it('removes a secret contained in another one', async () => {
        expect(await messageOf(failure('token abc-secret-xyz refused'), 'secret', 'abc-secret-xyz')).toBe('token [secret] refused');
    });

    it('keeps the shorter secret out where it stands alone', async () => {
        expect(await messageOf(failure('sk- and sk-live-123'), 'sk-', 'sk-live-123')).toBe('[secret] and [secret]');
    });

    it.each(['env', 'code'] as const)('removes a secret set in %s, which the store does not hold', async (kind) => {
        const { service } = configWorld({
            definition: mailDefinition({
                test: async (values) => {
                    throw failure(`login refused for ${String(values.password)}`);
                },
            }),
            declared: (definition) => [declareMail(definition, 'mail-work', kind === 'env' ? { MAIL_HOST: 'h', MAIL_PASSWORD: PASSWORD } : {}, kind === 'code' ? {
                resolved: resolveConnection({
                    definition,
                    name: 'mail-work',
                    readVariable: () => undefined,
                    preset: {
                        host: { value: 'h', source: { kind } },
                        password: { value: PASSWORD, source: { kind } },
                    },
                }),
            } : {})],
        });

        expect(await service.test('mail-work', new AbortController().signal, admin))
            .toEqual({ ok: false, message: 'login refused for [secret]' });
    });

    it('is generic for a foreign error', async () => {
        expect(await messageOf(new Error('sk-live-123'), 'sk-live-123', 'other')).toBe('The connection test failed.');
    });

    it.each([
        ['EntityNotFoundError', () => new EntityNotFoundError({ entity: 'connection' })],
        ['EntityConflictError', () => new EntityConflictError({ entity: 'connection' })],
        ['EntityRelationError', () => new EntityRelationError({ entity: 'connection_entry', relation: 'connection' })],
        ['EntityInvalidError', () => new EntityInvalidError({
            entity: 'connection',
            operation: 'save',
            field: 'name',
        })],
        ['EntityQueryError', () => new EntityQueryError({ entity: 'connection' })],
        ['EntityDeadlockError', () => new EntityDeadlockError({ entity: 'connection' })],
    ])('is generic for a storage error (%s)', async (_name, create) => {
        expect(await messageOf(create(), 'first', 'second')).toBe('The connection test failed.');
    });

    it('is cut to 500 characters after the secrets are removed', async () => {
        const message = await messageOf(failure(`sk-live-123${'x'.repeat(600)}`), 'sk-live-123', 'other');

        expect(CONNECTION_TEST_MESSAGE_MAX_LENGTH).toBe(500);
        expect(message).toBe(`[secret]${'x'.repeat(492)}`);
    });
});
