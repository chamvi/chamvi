/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

// Upstream: tada5hi/ilingo#1082 (local copy until @ilingo/vue ships batch translations and a @vuecs/locale bridge)

import { useTranslation } from '@ilingo/vue';
import type { Ref } from 'vue';
import { reactive } from 'vue';
import type { TranslationsInput } from './types.ts';

type TranslationsInputNamespaced = Omit<TranslationsInput, 'namespace'>;

type OutputKey<T extends TranslationsInput> = T['key'] extends string ? T['key'] : string;

/**
 * Resolve a batch of translations across any namespaces into a reactive map
 * keyed by each element's `key`, read as `map.key` (no `.value`) in script
 * and template alike. Call it in `setup()`: the lookups stop with the scope.
 */
export function useTranslations<const T extends readonly TranslationsInput[]>(
    elements: T,
): Record<OutputKey<T[number]>, string> {
    const output = {} as Record<string, Ref<string>>;

    for (const element of elements) {
        output[element.key] = useTranslation(element);
    }

    return reactive(output) as unknown as Record<OutputKey<T[number]>, string>;
}

/** `useTranslations` with one `namespace` for every element. */
export function useTranslationsForNamespace<const T extends readonly TranslationsInputNamespaced[]>(
    namespace: string,
    elements: T,
): Record<OutputKey<T[number] & { namespace: string }>, string> {
    return useTranslations(
        elements.map((element) => ({ ...element, namespace })),
    ) as Record<OutputKey<T[number] & { namespace: string }>, string>;
}
