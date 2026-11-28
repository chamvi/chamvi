<script setup lang="ts">
/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { TranslatorTranslationAppKey, TranslatorTranslationNamespace } from '@chamvi/i18n';
import { useTranslationsForNamespace } from '@chamvi/ui-kit';

defineProps<{ title: string; lede?: string }>();

// the crumb is the nav group, lower-cased like the title after it
const app = useTranslationsForNamespace(TranslatorTranslationNamespace.APP, [{ key: TranslatorTranslationAppKey.NAV_OPERATE }]);
</script>

<template>
    <header class="ch-page-head">
        <div class="ch-page-head-main">
            <div class="ch-crumbs">
                {{ app.navOperate.toLowerCase() }} <i>/</i> {{ title.toLowerCase() }}
            </div>
            <h1 class="ch-display">
                {{ title }}
            </h1>
            <p v-if="lede">
                {{ lede }}
            </p>
        </div>
        <div
            v-if="$slots.default"
            class="ch-page-head-aside"
        >
            <slot />
        </div>
    </header>
</template>
