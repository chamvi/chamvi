/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { describe, expect, it } from 'vitest';
import { InvalidAgentDefinitionError } from '@chamvi/core';
import { createMailClient, createMailWriteClient } from '@chamvi/tool-mail';

function accountOf(input: { user: string; address?: string }, smtp = true) {
    return {
        id: 'work',
        host: 'imap.x.test',
        password: 'secret',
        ...input,
        ...(smtp && { smtp: { host: 'smtp.x.test' } }),
    };
}

describe('the sender of an account with SMTP', () => {
    it.each([
        [{ user: 'peter' }],
        [{ user: 'peter', address: 'Peter' }],
        [{ user: 'peter', address: 'peter@x..test' }],
        [{ user: 'peter', address: 'a@x.test, b@x.test' }],
        [{ user: 'peter', address: 'team: a@x.test;' }],
    ])('refuses %o, which names no single mailbox', (input) => {
        const create = () => createMailWriteClient([accountOf(input)]);

        expect(create).toThrow(InvalidAgentDefinitionError);
        expect(create).toThrow(/accounts\[0\]\.address must be one email address to send from/);
    });

    it.each([
        [{ user: 'peter@x.test' }],
        [{ user: 'peter', address: 'peter@x.test' }],
        [{ user: 'peter', address: 'peter@localhost' }],
        [{ user: 'peter', address: 'Peter <peter@x.test>' }],
    ])('takes %o', (input) => {
        expect(() => createMailWriteClient([accountOf(input)])).not.toThrow();
    });

    it('takes a login name as the address of an account that only reads', () => {
        expect(() => createMailClient([accountOf({ user: 'peter' }, false)])).not.toThrow();
        expect(() => createMailWriteClient([accountOf({ user: 'peter' }, false)])).not.toThrow();
    });
});
