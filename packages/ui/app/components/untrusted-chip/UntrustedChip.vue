<script setup lang="ts">
/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { useTranslateSync, useTranslationsForNamespace } from '@ilingo/vue';
import { TranslatorTranslationNamespace, TranslatorTranslationRunKey } from '@chamvi/i18n';
import type { RunWire } from '@chamvi/http-kit';

defineProps<{ taint?: RunWire['taint'] }>();

const translate = useTranslateSync();
const t = useTranslationsForNamespace(TranslatorTranslationNamespace.RUN, [{ key: TranslatorTranslationRunKey.UNTRUSTED }]);
const runText = (key: TranslatorTranslationRunKey, taint: NonNullable<RunWire['taint']>) => translate({
    namespace: TranslatorTranslationNamespace.RUN,
    key,
    data: { source: taint.source, at: taint.at },
});
</script>

<template>
    <span
        v-if="taint"
        class="ch-chip ch-chip-untrusted"
        :title="runText(TranslatorTranslationRunKey.UNTRUSTED_TITLE, taint)"
        :aria-label="runText(TranslatorTranslationRunKey.UNTRUSTED_LABEL, taint)"
        data-testid="untrusted-content"
    >{{ t.untrusted }}</span>
</template>
