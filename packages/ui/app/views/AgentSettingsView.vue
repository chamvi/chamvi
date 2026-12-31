<script setup lang="ts">
/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { useTranslationsForNamespace } from '@ilingo/vue';
import { TranslatorTranslationAgentSettingKey, TranslatorTranslationNamespace } from '@chamvi/i18n';
import { NavIcon } from '@chamvi/ui-kit';
import { computed } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import AgentSettingsForm from '../components/agent-settings/AgentSettingsForm.vue';
import { RouteName } from '../router/constants.ts';

const route = useRoute();
const name = computed(() => String(route.params.name));
const t = useTranslationsForNamespace(TranslatorTranslationNamespace.AGENT_SETTING, [
    { key: TranslatorTranslationAgentSettingKey.BACK, data: { name } },
    { key: TranslatorTranslationAgentSettingKey.LEDE },
    { key: TranslatorTranslationAgentSettingKey.TITLE, data: { name } },
]);
</script>

<template>
    <RouterLink
        class="ch-back"
        :to="{ name: RouteName.AGENT, params: { name } }"
    >
        <NavIcon name="back" />{{ t.back }}
    </RouterLink>
    <header class="ch-page-head">
        <div class="ch-page-head-main">
            <h1 class="ch-display">
                {{ t.title }}
            </h1>
            <p>{{ t.lede }}</p>
        </div>
    </header>
    <AgentSettingsForm
        :key="name"
        :agent="name"
    />
</template>
