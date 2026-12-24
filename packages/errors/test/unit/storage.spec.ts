/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { describe, expect, it } from 'vitest';
import {
    ChamviError,
    ConflictError,
    EntityConflictError,
    EntityDeadlockError,
    EntityInvalidError,
    EntityNotFoundError,
    EntityQueryError,
    EntityRelationError,
    isStorageError,
} from '@chamvi/errors';

describe('isStorageError', () => {
    it.each([
        ['EntityNotFoundError', new EntityNotFoundError({ entity: 'run' })],
        ['EntityConflictError', new EntityConflictError({ entity: 'run' })],
        ['EntityRelationError', new EntityRelationError({ entity: 'step', relation: 'run' })],
        ['EntityInvalidError', new EntityInvalidError({
            entity: 'run', 
            operation: 'save', 
            field: 'id', 
        })],
        ['EntityQueryError', new EntityQueryError({ entity: 'run' })],
        ['EntityDeadlockError', new EntityDeadlockError({ entity: 'run' })],
        ['the unavailable database', new ChamviError({ message: 'x', code: 'database_unavailable' })],
        ['a foreign error with a storage code', Object.assign(new Error('x'), { code: 'entity_conflict' })],
    ])('accepts %s', (_name, error) => {
        expect(isStorageError(error)).toBe(true);
    });

    it.each([
        ['another chamvi error', new ConflictError({ message: 'x' })],
        ['an error without a code', new Error('x')],
        ['undefined', undefined],
        ['an object that is no error', { code: 'entity_conflict' }],
    ])('refuses %s', (_name, input) => {
        expect(isStorageError(input)).toBe(false);
    });
});
