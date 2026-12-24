/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { describe, expect, it } from 'vitest';
import { declareConnection } from '@chamvi/core';
import type { LoadedConnectionRow, ResolvedConnection } from '@chamvi/core';

const resolved: ResolvedConnection = {
    name: 'github',
    values: { appId: '1' },
    sources: { appId: { kind: 'store' } },
    missing: [],
    state: 'configured',
};

describe('declareConnection()', () => {
    it('declares a connection without a row', () => {
        expect(declareConnection('github', resolved, undefined, { editable: true, deletable: false }))
            .toEqual({
                name: 'github',
                editable: true,
                deletable: false,
                resolved,
            });
    });

    it('carries the loaded revision and generation of the row', () => {
        expect(declareConnection('mail-home', resolved, { revision: 3, id: 'gen-1' }, { editable: false, deletable: true }))
            .toEqual({
                name: 'mail-home',
                editable: false,
                deletable: true,
                resolved,
                loadedRevision: 3,
                loadedGeneration: 'gen-1',
            });
    });

    it('sets neither account nor test', () => {
        const keys = Object.keys(declareConnection('mail-home', resolved, { revision: 3, id: 'gen-1' }, { editable: true, deletable: true }));

        expect(keys).not.toContain('account');
        expect(keys).not.toContain('test');
    });

    it('takes a wider row (an app StoredConnection) and copies only revision and id', () => {
        const stored = {
            name: 'mail-home',
            values: { password: 'x' },
            revision: 1,
            id: 'g',
        };
        const row: LoadedConnectionRow = stored;
        const result = declareConnection('mail-home', resolved, row, { editable: true, deletable: true });

        expect(result).toMatchObject({ loadedRevision: 1, loadedGeneration: 'g' });
        expect(JSON.stringify(result)).not.toContain('password');
    });
});
