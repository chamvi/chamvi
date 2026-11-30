<script setup lang="ts">
/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { useTranslateSync, useTranslationsForNamespace } from '@ilingo/vue';
import { TranslatorTranslationAgentKey, TranslatorTranslationCommonKey, TranslatorTranslationNamespace } from '@chamvi/i18n';
import { computed } from 'vue';
import { activityLabel } from '../../agents/helpers/index.ts';
import type { Activity } from '../../agents/types.ts';

const props = defineProps<{ activity: Activity }>();

const translate = useTranslateSync();
const t = useTranslationsForNamespace(TranslatorTranslationNamespace.AGENT, [
    { key: TranslatorTranslationAgentKey.ACTIVITY },
    { key: TranslatorTranslationAgentKey.ACTIVITY_NONE },
    { key: TranslatorTranslationAgentKey.ACTIVITY_SATURATED },
    { key: TranslatorTranslationAgentKey.AXIS_START },
    { key: TranslatorTranslationAgentKey.AXIS_HALF },
    { key: TranslatorTranslationAgentKey.AXIS_NOW },
]);

const count = computed(() => `${props.activity.count}${props.activity.saturated ? '+' : ''}`);
const hint = computed(() => (props.activity.saturated ? t.activitySaturated : undefined));
const label = computed(() => activityLabel(props.activity, translate));
const runs = computed(() => (props.activity.count ?
    translate({
        namespace: TranslatorTranslationNamespace.AGENT,
        key: TranslatorTranslationAgentKey.ACTIVITY_RUNS,
        data: { count: count.value },
    }) :
    translate({ namespace: TranslatorTranslationNamespace.COMMON, key: TranslatorTranslationCommonKey.NONE })));
</script>

<template>
    <div class="ch-activity">
        <div class="ch-act-top">
            <span>{{ t.activity }}</span>
            <span :title="hint">{{ runs }}</span>
        </div>
        <div
            class="ch-strip"
            role="img"
            :aria-label="label"
            data-testid="activity"
        >
            <i
                v-for="mark in activity.marks"
                :key="mark.id"
                :class="`ch-m-${mark.status}`"
                :style="{ left: `${mark.left.toFixed(2)}%` }"
            />
            <span
                v-if="activity.marks.length === 0"
                class="ch-strip-none"
            ><span>{{ t.activityNone }}</span></span>
        </div>
        <div
            class="ch-act-axis"
            aria-hidden="true"
        >
            <span>{{ t.axisStart }}</span><span>{{ t.axisHalf }}</span><span>{{ t.axisNow }}</span>
        </div>
    </div>
</template>
