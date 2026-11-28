/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    type NamespaceChild,
    defineCatalog,
    defineLocale,
    defineNamespace,
    defineTranslations,
} from 'ilingo';
import type {
    TranslatorTranslationActionKey,
    TranslatorTranslationAppKey,
    TranslatorTranslationCommonKey,
    TranslatorTranslationConnectionKey,
    TranslatorTranslationEntityKey,
    TranslatorTranslationFieldKey,
} from '../constants.ts';
import { TranslatorTranslationNamespace } from '../constants.ts';
import type { NamespaceTranslations } from '../types.ts';
import {
    TranslatorTranslationActionEnglish,
    TranslatorTranslationAppEnglish,
    TranslatorTranslationCommonEnglish,
    TranslatorTranslationConnectionEnglish,
    TranslatorTranslationEntityEnglish,
    TranslatorTranslationFieldEnglish,
} from './en/index.ts';

export * from './en/index.ts';

/**
 * Every namespace one authored locale provides, each typed to its key union,
 * so a locale (or a namespace) without all of them is a compile error: the
 * compile-time complement to the parity test.
 */
type LocaleNamespaces = {
    entity: NamespaceTranslations<`${TranslatorTranslationEntityKey}`>,
    field: NamespaceTranslations<`${TranslatorTranslationFieldKey}`>,
    action: NamespaceTranslations<`${TranslatorTranslationActionKey}`>,
    common: NamespaceTranslations<`${TranslatorTranslationCommonKey}`>,
    app: NamespaceTranslations<`${TranslatorTranslationAppKey}`>,
    connection: NamespaceTranslations<`${TranslatorTranslationConnectionKey}`>,
};

/** One locale as an ilingo descriptor tree: the namespace wiring lives here only. */
function defineChamviLocale(code: string, namespaces: LocaleNamespaces) {
    const children: NamespaceChild[] = [
        defineNamespace(TranslatorTranslationNamespace.ENTITY, [defineTranslations(namespaces.entity)]),
        defineNamespace(TranslatorTranslationNamespace.FIELD, [defineTranslations(namespaces.field)]),
        defineNamespace(TranslatorTranslationNamespace.ACTION, [defineTranslations(namespaces.action)]),
        defineNamespace(TranslatorTranslationNamespace.COMMON, [defineTranslations(namespaces.common)]),
        defineNamespace(TranslatorTranslationNamespace.APP, [defineTranslations(namespaces.app)]),
        defineNamespace(TranslatorTranslationNamespace.CONNECTION, [defineTranslations(namespaces.connection)]),
    ];

    return defineLocale(code, children);
}

/**
 * The authored catalogs as an ilingo `CatalogNode`, what
 * `new MemoryStore({ data: CATALOGS })` takes as is.
 */
export const CATALOGS = defineCatalog([
    defineChamviLocale('en', {
        entity: TranslatorTranslationEntityEnglish,
        field: TranslatorTranslationFieldEnglish,
        action: TranslatorTranslationActionEnglish,
        common: TranslatorTranslationCommonEnglish,
        app: TranslatorTranslationAppEnglish,
        connection: TranslatorTranslationConnectionEnglish,
    }),
]);
