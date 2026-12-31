<script setup lang="ts">
/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { AgentSettingSource } from '@chamvi/core-kit';
import { useTranslationsForNamespace } from '@ilingo/vue';
import { TranslatorTranslationAgentSettingKey, TranslatorTranslationNamespace } from '@chamvi/i18n';
import { computed } from 'vue';

/** Where a value of an agent comes from. */
const props = defineProps<{
    source: AgentSettingSource;
    /** Read `overridden` instead of `assigned` for a stored value. */
    overridden?: boolean;
}>();

const t = useTranslationsForNamespace(TranslatorTranslationNamespace.AGENT_SETTING, [
    { key: TranslatorTranslationAgentSettingKey.ASSIGNED },
    { key: TranslatorTranslationAgentSettingKey.OVERRIDDEN },
    { key: TranslatorTranslationAgentSettingKey.FROM_CODE },
    { key: TranslatorTranslationAgentSettingKey.DEFAULT },
]);
const label = computed(() => {
    switch (props.source) {
        case 'setting': return props.overridden ? t.overridden : t.assigned;
        case 'code': return t.fromCode;
        default: return t.default;
    }
});
</script>

<template>
    <span :class="['ch-tag', { 'ch-tag-set': source === 'setting' }]">{{ label }}</span>
</template>
