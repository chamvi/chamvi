/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { Translations } from 'ilingo';
import { describe, expect, it } from 'vitest';
import {
    CATALOGS,
    DEFAULT_LOCALE,
    TranslatorTranslationActionKey,
    TranslatorTranslationAgentKey,
    TranslatorTranslationAgentSettingKey,
    TranslatorTranslationAppKey,
    TranslatorTranslationApprovalKey,
    TranslatorTranslationCommonKey,
    TranslatorTranslationComponentKey,
    TranslatorTranslationConnectionKey,
    TranslatorTranslationEntityKey,
    TranslatorTranslationFieldKey,
    TranslatorTranslationModelKey,
    TranslatorTranslationNamespace,
    TranslatorTranslationRunKey,
    TranslatorTranslationScheduleKey,
    TranslatorTranslationStateKey,
} from '@chamvi/i18n';

/**
 * The key set per namespace, the source every authored locale must match
 * exactly (no missing keys, no extras).
 */
const EXPECTED_KEYS: Record<`${TranslatorTranslationNamespace}`, string[]> = {
    [TranslatorTranslationNamespace.ENTITY]: Object.values(TranslatorTranslationEntityKey),
    [TranslatorTranslationNamespace.FIELD]: Object.values(TranslatorTranslationFieldKey),
    [TranslatorTranslationNamespace.ACTION]: Object.values(TranslatorTranslationActionKey),
    [TranslatorTranslationNamespace.COMMON]: Object.values(TranslatorTranslationCommonKey),
    [TranslatorTranslationNamespace.APP]: Object.values(TranslatorTranslationAppKey),
    [TranslatorTranslationNamespace.CONNECTION]: Object.values(TranslatorTranslationConnectionKey),
    [TranslatorTranslationNamespace.AGENT]: Object.values(TranslatorTranslationAgentKey),
    [TranslatorTranslationNamespace.AGENT_SETTING]: Object.values(TranslatorTranslationAgentSettingKey),
    [TranslatorTranslationNamespace.MODEL]: Object.values(TranslatorTranslationModelKey),
    [TranslatorTranslationNamespace.SCHEDULE]: Object.values(TranslatorTranslationScheduleKey),
    [TranslatorTranslationNamespace.STATE]: Object.values(TranslatorTranslationStateKey),
    [TranslatorTranslationNamespace.COMPONENT]: Object.values(TranslatorTranslationComponentKey),
    [TranslatorTranslationNamespace.RUN]: Object.values(TranslatorTranslationRunKey),
    [TranslatorTranslationNamespace.APPROVAL]: Object.values(TranslatorTranslationApprovalKey),
};

/**
 * The shipped `CatalogNode` reduced to `locale -> namespace -> translations`,
 * so the suite checks the assembled catalog (catching namespace mis-wiring),
 * not the source records.
 */
function toRegistry(): Record<string, Record<string, Translations>> {
    const registry: Record<string, Record<string, Translations>> = {};

    for (const locale of CATALOGS.data) {
        const namespaces: Record<string, Translations> = {};

        for (const child of locale.data) {
            if (child.type !== 'namespace') {
                continue;
            }

            const data: Translations = {};

            for (const grandChild of child.data) {
                if (grandChild.type === 'translations') {
                    Object.assign(data, grandChild.data);
                }
            }

            namespaces[child.name] = data;
        }

        registry[locale.name] = namespaces;
    }

    return registry;
}

const registry = toRegistry();
const authoredLocales = Object.keys(registry);

describe('locale parity', () => {
    it('authors the en locale', () => {
        expect(authoredLocales).toContain('en');
    });

    it('authors the configured DEFAULT_LOCALE', () => {
        expect(authoredLocales).toContain(DEFAULT_LOCALE);
    });

    for (const locale of authoredLocales) {
        const namespaces = registry[locale] ?? {};

        describe(`locale "${locale}"`, () => {
            it('has exactly the namespaces of the enum', () => {
                expect(Object.keys(namespaces).sort()).toEqual(Object.values(TranslatorTranslationNamespace).sort());
            });

            for (const namespace of Object.values(TranslatorTranslationNamespace)) {
                const expectedKeys = EXPECTED_KEYS[namespace].slice().sort();
                const translations = namespaces[namespace] ?? {};

                it(`namespace "${namespace}" has exactly the expected keys`, () => {
                    expect(Object.keys(translations).sort()).toEqual(expectedKeys);
                });

                it(`namespace "${namespace}" has non-empty values`, () => {
                    for (const key of expectedKeys) {
                        const value = translations[key];

                        // a plain string or an ilingo plural node (`{ type: 'plural', data: { one, other } }`)
                        if (typeof value === 'string') {
                            expect(value.trim().length).toBeGreaterThan(0);
                        } else {
                            const node = value as { type?: string, data?: Record<string, unknown> };

                            expect(node.type).toBe('plural');

                            const buckets = Object.values(node.data ?? {});

                            expect(buckets.length).toBeGreaterThan(0);

                            for (const bucket of buckets) {
                                expect(typeof bucket).toBe('string');
                                expect((bucket as string).trim().length).toBeGreaterThan(0);
                            }
                        }
                    }
                });
            }
        });
    }
});
