/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { describe, expect, it } from 'vitest';
import { DecryptionFailedError, errorClassName } from '@chamvi/core';

describe('errorClassName()', () => {
    it('names an error by its class, not by its settable name', () => {
        expect(errorClassName(new TypeError('x'))).toBe('TypeError');
        expect(errorClassName(new DecryptionFailedError())).toBe('DecryptionFailedError');
        expect(errorClassName(Object.assign(new Error('x'), { name: 'a secret' }))).toBe('Error');
    });

    it('ignores a constructor set on the error itself', () => {
        expect(errorClassName(Object.assign(new TypeError('x'), { constructor: { name: 'a secret' } }))).toBe('TypeError');
        expect(errorClassName(Object.assign(new Error('x'), { constructor: undefined }))).toBe('Error');
    });

    it('says unknown when reading the class throws', () => {
        const refuse = () => {
            throw new Error('a secret');
        };
        const unnamed = Object.defineProperty(() => undefined, 'name', { get: refuse });

        for (const descriptor of [{ get: refuse }, { value: unnamed }]) {
            const prototype = Object.defineProperty({}, 'constructor', descriptor);

            expect(errorClassName(Object.setPrototypeOf(new Error('x'), prototype))).toBe('unknown');
        }
    });

    it('cuts a class name at 64 characters', () => {
        const LongError = { ['X'.repeat(100)]: class extends Error {} }['X'.repeat(100)]!;

        expect(errorClassName(new LongError('x'))).toBe('X'.repeat(64));
    });

    it('says unknown for what is no error or has no class name', () => {
        expect(errorClassName('a secret')).toBe('unknown');
        expect(errorClassName(undefined)).toBe('unknown');
        expect(errorClassName({ constructor: { name: 'a secret' } })).toBe('unknown');
        expect(errorClassName(Object.setPrototypeOf(new Error('x'), null))).toBe('unknown');
        expect(errorClassName(Object.setPrototypeOf(new Error('x'), { constructor: { name: 1 } }))).toBe('unknown');
    });
});
