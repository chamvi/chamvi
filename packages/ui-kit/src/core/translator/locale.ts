/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

// Upstream: tada5hi/ilingo#1082 (local copy until @ilingo/vue ships batch translations and a @vuecs/locale bridge)

import { matchLocale } from '@chamvi/i18n';
import { injectLocale } from '@ilingo/vue';
import { useLocaleManager } from '@vuecs/locale';
import type { App } from 'vue';
import { watch } from 'vue';
import { runInAppScope } from '../scope.ts';

function tryUseLocaleManager() {
    // throws when the app did not install @vuecs/locale's plugin
    try {
        return useLocaleManager();
    } catch {
        return undefined;
    }
}

/**
 * One-way bridge: the ilingo locale (the catalogs) follows the resolved
 * locale of `@vuecs/locale` (the source of truth), narrowed onto an authored
 * catalog; a language without one leaves the ilingo locale as it is. A no-op
 * without the vuecs locale plugin.
 */
export function syncTranslatorLocaleFromManager(app: App): void {
    const manager = app.runWithContext(() => tryUseLocaleManager());

    if (!manager) {
        return;
    }

    // in the app's own scope, so the watcher stops when the app unmounts
    runInAppScope(app, () => {
        const ilingo = injectLocale();

        watch(
            manager.resolved,
            (value) => {
                const mapped = matchLocale(value);

                if (mapped && mapped !== ilingo.value) {
                    ilingo.value = mapped;
                }
            },
            { immediate: true },
        );
    });
}
