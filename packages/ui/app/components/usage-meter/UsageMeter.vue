<script setup lang="ts">
/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { computed } from 'vue';

const props = defineProps<{
    label: string;
    value: string;
    ratio?: number
}>();
const width = computed(() => `${Math.round(Math.min(1, Math.max(0, props.ratio ?? 0)) * 100)}%`);
</script>

<template>
    <div
        class="ch-meter"
        data-testid="usage-meter"
    >
        <div class="ch-meter-top">
            <span class="ch-muted">{{ label }}</span>
            <span>{{ value }}</span>
        </div>
        <div class="ch-bar ch-u-accent">
            <i :style="{ width }" />
        </div>
    </div>
</template>
