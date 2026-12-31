/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { describe, expect, it } from 'vitest';
import { deleteListingOf, sendApprovalOf } from '../../../src/write-tools/approval.ts';

describe('a mail whose sender does not parse', () => {
    it('is named as such in the delete listing', () => {
        expect(deleteListingOf([{
            id: 'a',
            from: '',
            subject: 'Hello',
            folder: 'INBOX',
            date: '2026-01-01T00:00:00.000Z',
        }])).toBe('2026-01-01 00:00 UTC | (unreadable sender) | Hello | INBOX');
    });

    it('is named as such in the approval of a reply', () => {
        const { body } = sendApprovalOf(
            { id: 'work', address: 'me@x.test' } as Parameters<typeof sendApprovalOf>[0],
            {
                account: 'work',
                to: ['a@x.test'],
                subject: 'Re: Hello',
                text: 'Hi',
            },
            { from: '', subject: 'Hello' } as Parameters<typeof sendApprovalOf>[2],
        );

        expect(body).toContain('In reply to: (unreadable sender): Hello');
    });
});
