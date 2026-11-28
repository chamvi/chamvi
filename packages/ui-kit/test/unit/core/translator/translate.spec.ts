/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    Ilingo,
    MemoryStore,
    defineCatalog,
    defineLocale,
    defineNamespace,
    definePlural,
    defineTranslations,
    throwSyncUnavailable,
} from 'ilingo';
import { describe, expect, it } from 'vitest';
import { ref } from 'vue';
import { createTranslate } from '../../../../src/core/translator/translate.ts';
import { withoutIteratorHelpers } from '../../../utils/iterator.ts';

/** ilingo's store contract, read off the constructor (the layering spec reserves its interface name). */
type IlingoStore = NonNullable<NonNullable<ConstructorParameters<typeof Ilingo>[0]>['store']>;

const ilingo = new Ilingo({
    store: new MemoryStore({
        data: defineCatalog([
            defineLocale('en', [
                defineNamespace('chamviTest', [defineTranslations({
                    greeting: 'Hello',
                    named: 'Hello {{name}}',
                    runs: definePlural({ one: '{{count}} run', other: '{{count}} runs' }),
                    agent: definePlural({ one: 'Agent', other: 'Agents' }),
                })]),
            ]),
            defineLocale('de', [
                defineNamespace('chamviTest', [defineTranslations({ greeting: 'Hallo' })]),
            ]),
        ]),
    }),
});

/** A store that cannot read without I/O, or one whose read fails with `error`. */
function storeOf(error?: Error): IlingoStore {
    return {
        id: 'test',
        get: async () => undefined,
        getSync: (context) => {
            if (error) {
                throw error;
            }

            return throwSyncUnavailable(context, 'test');
        },
        getLocales: async () => ['en'],
    };
}

describe('createTranslate', () => {
    it('reads a key', () => {
        const translate = createTranslate(ilingo, 'en');

        expect(withoutIteratorHelpers(() => translate({ namespace: 'chamviTest', key: 'greeting' }))).toBe('Hello');
    });

    it('interpolates data', () => {
        const translate = createTranslate(ilingo, 'en');

        expect(withoutIteratorHelpers(() => translate({
            namespace: 'chamviTest',
            key: 'named',
            data: { name: 'deploy' },
        }))).toBe('Hello deploy');
    });

    it('picks the plural form by count', () => {
        const translate = createTranslate(ilingo, 'en');

        expect(withoutIteratorHelpers(() => [1, 2, 0].map((count) => translate({
            namespace: 'chamviTest',
            key: 'runs',
            count,
        })))).toEqual([
            '1 run',
            '2 runs',
            '0 runs',
        ]);
    });

    it('reads the other form of a plural without a count', () => {
        const translate = createTranslate(ilingo, 'en');

        expect(withoutIteratorHelpers(() => translate({ namespace: 'chamviTest', key: 'agent' }))).toBe('Agents');
    });

    it('falls back to namespace.key for a missing key, as @ilingo/vue does', () => {
        const translate = createTranslate(ilingo, 'en');

        expect(withoutIteratorHelpers(() => translate({ namespace: 'chamviTest', key: 'missing' }))).toBe('chamviTest.missing');
    });

    it('reads the current value of a locale ref on every call', () => {
        const locale = ref('en-US');
        const translate = createTranslate(ilingo, locale);
        const read = () => withoutIteratorHelpers(() => translate({ namespace: 'chamviTest', key: 'greeting' }));

        expect(read()).toBe('Hello');

        locale.value = 'de';

        expect(read()).toBe('Hallo');
    });

    it('falls back to namespace.key when a store cannot answer without I/O', () => {
        const translate = createTranslate(new Ilingo({ store: storeOf() }), 'en');

        expect(withoutIteratorHelpers(() => translate({ namespace: 'chamviTest', key: 'greeting' }))).toBe('chamviTest.greeting');
    });

    it('rethrows any other store error', () => {
        const translate = createTranslate(new Ilingo({ store: storeOf(new Error('broken store')) }), 'en');

        expect(() => withoutIteratorHelpers(() => translate({ namespace: 'chamviTest', key: 'greeting' }))).toThrow('broken store');
    });
});
