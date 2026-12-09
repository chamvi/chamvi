/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { AdapterError } from '@rapiq/core';
import { describe, expect, it } from 'vitest';
import { isClientQueryError } from '../../../src/query/asserts.ts';

describe('isClientQueryError', () => {
    it.each([
        ['a malformed value', AdapterError.keyValueInvalid('run.id')],
        ['an operator the adapter cannot render', AdapterError.operatorUnsupported('regex', 'title')],
        ['a filter feature the adapter cannot render', AdapterError.featureUnsupported('filters:size')],
        ['a regex on a backend without one', AdapterError.featureUnsupported('regexp')],
    ])('takes %s for the client\'s', (_, error) => {
        expect(isClientQueryError(error)).toBe(true);
    });

    it.each([
        ['a query builder the adapter cannot group', AdapterError.featureUnsupported('groups:builder')],
        ['a key resolver', AdapterError.keyResolverUnsupported('filters', 'title')],
        ['an unreadable output value', AdapterError.outputValueUnreadable('title')],
        ['a duplicated output key', AdapterError.outputKeyDuplicate('title')],
        ['a plain error', new Error('boom')],
    ])('keeps %s a server fault', (_, error) => {
        expect(isClientQueryError(error)).toBe(false);
    });
});
