/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import installButton from '@vuecs/button';
import vuecs from '@vuecs/core';
import installCountdown from '@vuecs/countdown';
import installElements from '@vuecs/elements';
import installForms from '@vuecs/forms';
import installIcon from '@vuecs/icon';
import lucide from '@vuecs/icons-lucide';
import installOverlays from '@vuecs/overlays';
import installPagination from '@vuecs/pagination';
import installPlaceholder from '@vuecs/placeholder';
import installTable from '@vuecs/table';
import installTimeago from '@vuecs/timeago';
import {
    DEFAULT_LOCALE,
    TranslatorTranslationCommonKey,
    TranslatorTranslationNamespace,
    matchLocale,
} from '@chamvi/i18n';
import uiKitTheme from '@chamvi/ui-kit-theme';
import { useTranslateSync } from '@ilingo/vue';
import { syncLocale } from '@ilingo/vuecs';
import { installLocale } from '@vuecs/locale';
import { computed } from 'vue';
import type { App } from 'vue';
import { installTranslator } from '../translator/index.ts';
import { EMPTY_VALUE } from './constants.ts';

/**
 * vuecs with the kit's theme, its component packages, the locale and the
 * catalogs (the chamvi ones and the form validation messages): what
 * `mountPage` installs before a page mounts, for an app or a test that mounts
 * a page itself. The vuecs theme manager is first-install-wins, so call it
 * before any other vuecs install.
 */
export function installVuecs(app: App): void {
    // read while a button renders: the translator is installed further down
    const loadingLabel = computed(() => useTranslateSync(app)({
        namespace: TranslatorTranslationNamespace.COMMON,
        key: TranslatorTranslationCommonKey.LOADING,
    }));

    app.use(vuecs, {
        themes: [uiKitTheme()],
        icons: [lucide()],
        // an absent figure or fact shows the dashboard's em dash, not vuecs' en dash
        defaults: {
            button: { loadingLabel },
            statCard: { placeholder: EMPTY_VALUE },
            descriptionList: { placeholder: EMPTY_VALUE },
        },
    });

    for (const plugin of [
        installIcon,
        installButton,
        installCountdown,
        installElements,
        installForms,
        installOverlays,
        installPagination,
        installPlaceholder,
        installTable,
        installTimeago,
    ]) {
        app.use(plugin);
    }

    // pinned, not the browser language: no catalog but en exists yet, and an
    // `auto` source would change vuecs' month names and number formats; no
    // vc-locale entry (signOut does not clear it), <html lang> left as served
    installLocale(app, {
        initial: 'en-US',
        // an override at runtime stays on it too
        supported: ['en-US'],
        persist: false,
        syncLang: false,
    });
    installTranslator(app, { locale: DEFAULT_LOCALE });
    // the catalogs follow the vuecs locale, narrowed onto a language with a catalog
    syncLocale(app, { match: matchLocale });
}
