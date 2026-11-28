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
} from 'ilingo';
import { describe, expect, it } from 'vitest';
import { ref } from 'vue';
import { createTranslate } from '../../../../src/core/translator/translate.ts';
import { withoutIteratorHelpers } from '../../../utils/iterator.ts';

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
        ]),
    }),
});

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

    it('reads the current value of a locale ref and narrows a region tag', () => {
        const locale = ref('en-US');
        const translate = createTranslate(ilingo, locale);

        expect(withoutIteratorHelpers(() => translate({ namespace: 'chamviTest', key: 'greeting' }))).toBe('Hello');

        locale.value = 'xx';

        // no xx catalog: ilingo falls back to its default locale
        expect(withoutIteratorHelpers(() => translate({ namespace: 'chamviTest', key: 'greeting' }))).toBe('Hello');
    });
});
