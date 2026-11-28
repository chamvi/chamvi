/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { CATALOGS } from '@chamvi/i18n';
import { install as installIlingoValidup } from '@ilingo/validup-vue';
import { install as installIlingoVue } from '@ilingo/vue';
import { MemoryStore } from 'ilingo';
import type { App } from 'vue';
import type { TranslatorInstallOptions } from './types.ts';

/**
 * `@ilingo/vue` with the chamvi catalogs (the instance and the locale ref),
 * then `@ilingo/validup-vue`, which looks the instance up and adds the
 * validation messages of every form (`<IFieldValidation>`).
 */
export function installTranslator(app: App, options: TranslatorInstallOptions = {}): void {
    installIlingoVue(app, {
        store: new MemoryStore({ data: CATALOGS }),
        ...(options.locale ? { locale: options.locale } : {}),
    });
    installIlingoValidup(app);
}
