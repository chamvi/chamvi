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
import type { DescriptionListItem } from '@vuecs/elements';
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import { settingLabel, settingText } from '../../agents/settings/helpers.ts';
import { RouteName } from '../../router/constants.ts';
import { formatTokens, parentOf, subtreeTotal } from '../../runs/helpers/index.ts';

const props = defineProps<{ run: RunWire; live: boolean }>();

const translate = useTranslateSync();
const t = useTranslationsForNamespace(TranslatorTranslationNamespace.RUN, [
    { key: TranslatorTranslationRunKey.FACT_AGENT },
    { key: TranslatorTranslationRunKey.TRIGGER },
    { key: TranslatorTranslationRunKey.FACT_SUBTREE },
    { key: TranslatorTranslationRunKey.FACT_KEY },
    { key: TranslatorTranslationRunKey.FACT_INVOKER },
    { key: TranslatorTranslationRunKey.FACT_STARTED },
    { key: TranslatorTranslationRunKey.FACT_FINISHED },
    { key: TranslatorTranslationRunKey.FACT_SETTINGS },
    { key: TranslatorTranslationRunKey.FACT_LIVE },
    { key: TranslatorTranslationRunKey.LIVE_ON },
    { key: TranslatorTranslationRunKey.LIVE_OFF },
]);

const subtree = computed(() => subtreeTotal(props.run));
const subtreeText = computed(() => translate({
    namespace: TranslatorTranslationNamespace.RUN,
    key: TranslatorTranslationRunKey.TOKENS_SHORT,
    data: { tokens: formatTokens(subtree.value ?? 0) },
}));
const parent = computed(() => parentOf(props.run, translate));
const startedAt = computed(() => new Date(props.run.startedAt ?? props.run.createdAt).toLocaleTimeString());

/** The stored settings the run took when it started, not the model it used. */
const settings = computed(() => Object.entries(props.run.settings ?? {})
    .map(([name, value]) => `${settingLabel(name, translate)}: ${settingText(name, value, translate)}`));

/** The facts of the run head; a hidden one is left out, its value is the `value-<key>` slot. */
const facts = computed((): DescriptionListItem[] => [
    { key: 'agent', label: t.factAgent },
    { key: 'trigger', label: t.trigger },
    {
        key: 'parent',
        label: parent.value?.label ?? '',
        hidden: !parent.value,
    },
    {
        key: 'subtree',
        label: t.factSubtree,
        hidden: subtree.value === undefined,
    },
    {
        key: 'key',
        label: t.factKey,
        hidden: !props.run.concurrencyKey,
    },
    {
        key: 'invoker',
        label: t.factInvoker,
        hidden: !props.run.trigger.invoker,
    },
    { key: 'started', label: t.factStarted },
    {
        key: 'finished',
        label: t.factFinished,
        hidden: !props.run.finishedAt,
    },
    {
        key: 'settings',
        label: t.factSettings,
        hidden: settings.value.length === 0,
    },
    { key: 'live', label: t.factLive },
]);
</script>

<template>
    <VCDescriptionList :items="facts">
        <template #value-agent>
            <span data-testid="run-agent">
                <RouterLink
                    :to="{ name: RouteName.AGENT, params: { name: run.agent } }"
                    data-testid="agent-link"
                >
                    {{ run.agent }}
                </RouterLink>
            </span>
        </template>
        <template #value-trigger>
            <span class="ch-fact-mono">{{ run.trigger.trigger }}</span>
        </template>
        <template #value-parent>
            <span
                v-if="parent"
                class="ch-fact-mono"
            >
                <template v-if="parent.remote">{{ parent.runId }}</template>
                <RouterLink
                    v-else
                    :to="{ name: RouteName.RUN, params: { id: parent.runId } }"
                >
                    {{ parent.runId }}
                </RouterLink>
            </span>
        </template>
        <template #value-subtree>
            <span
                class="ch-tnum"
                data-testid="subtree-total"
            >
                {{ subtreeText }}
            </span>
        </template>
        <template #value-key>
            <span class="ch-fact-mono">{{ run.concurrencyKey }}</span>
        </template>
        <template #value-invoker>
            <template v-if="run.trigger.invoker">
                {{ run.trigger.invoker.name ?? run.trigger.invoker.id }}
                <span class="ch-muted ch-mono">({{ run.trigger.invoker.kind }})</span>
            </template>
        </template>
        <template #value-started>
            <span class="ch-tnum">{{ startedAt }}</span>
        </template>
        <template #value-finished>
            <VCTimeago
                v-if="run.finishedAt"
                :datetime="run.finishedAt"
            />
        </template>
        <template #value-settings>
            <span
                class="ch-trigs"
                data-testid="run-settings"
            >
                <span
                    v-for="text in settings"
                    :key="text"
                    class="ch-tag"
                >{{ text }}</span>
            </span>
        </template>
        <template #value-live>
            <span data-testid="live">{{ live ? t.liveOn : t.liveOff }}</span>
        </template>
    </VCDescriptionList>
</template>
