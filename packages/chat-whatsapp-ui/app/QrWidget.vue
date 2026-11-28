<script setup lang="ts">
/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { TranslatorTranslationConnectionKey, TranslatorTranslationNamespace } from '@chamvi/i18n';
import { useTranslationsForNamespace } from '@chamvi/ui-kit';
import { computed } from 'vue';
import { qrDataUrl } from './helpers.ts';

// pairing material: rendered here only, never shown as text or logged
const props = defineProps<{ value: string }>();
const src = computed(() => qrDataUrl(props.value));
const t = useTranslationsForNamespace(TranslatorTranslationNamespace.CONNECTION, [
    { key: TranslatorTranslationConnectionKey.PAIRING_QR_ALT },
    { key: TranslatorTranslationConnectionKey.PAIRING_QR_HINT },
]);
</script>

<template>
    <figure class="ch-qr-widget">
        <img
            :src="src"
            :alt="t.pairingQrAlt"
            width="264"
            height="264"
            data-testid="connection-qr"
        >
        <figcaption>{{ t.pairingQrHint }}</figcaption>
    </figure>
</template>
