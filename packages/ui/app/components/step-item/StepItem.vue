<script setup lang="ts">
/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { computed } from 'vue';
import type { StepWire } from '@chamvi/http-kit';
import JsonBlock from '../json-block/JsonBlock.vue';
import {
    approverName,
    errorText,
    llmOutput,
    selectedLabels,
    stepMeta,
    stepTitle,
    waitOutput,
} from './helpers.ts';

const props = defineProps<{ step: StepWire }>();

const llm = computed(() => llmOutput(props.step));
const wait = computed(() => waitOutput(props.step));
const selected = computed(() => (props.step.kind === 'wait' ? selectedLabels(props.step) : []));
const classes = computed(() => ['ch-step', `ch-step-${props.step.kind}`, { 'ch-step-err': props.step.error !== undefined }]);
</script>

<template>
    <li
        :class="classes"
        :data-kind="step.kind"
        data-testid="step"
    >
        <span class="ch-step-mark" />
        <VCCollapse class="ch-card ch-step-card">
            <VCCollapseTrigger class="ch-step-sum">
                <span class="ch-step-idx">#{{ step.index }}</span>
                <span :class="['ch-kind', `ch-kind-${step.kind}`]">{{ step.kind }}</span>
                <span :class="['ch-title', { 'ch-mono': step.kind !== 'llm' }]">{{ stepTitle(step) }}</span>
                <span
                    v-if="step.error !== undefined"
                    class="ch-tag ch-tag-error"
                >tool error</span>
                <span
                    v-if="step.kind === 'wait'"
                    :class="['ch-tag', wait.approved ? 'ch-tag-effect' : 'ch-tag-error']"
                    data-testid="decision"
                >{{ wait.approved ? 'approved' : 'denied' }}<template v-if="approverName(wait)"> by {{ approverName(wait) }}</template></span>
                <span class="ch-meta">{{ stepMeta(step) }}</span>
            </VCCollapseTrigger>
            <VCCollapseContent class="ch-step-body">
                <template v-if="step.kind === 'llm'">
                    <span class="ch-field-label">Finish reason</span>
                    <div class="ch-step-text ch-mono">
                        {{ llm.finishReason ?? '—' }}
                    </div>
                    <template v-if="llm.text">
                        <span class="ch-field-label">Text</span>
                        <div class="ch-step-text">
                            {{ llm.text }}
                        </div>
                    </template>
                    <template v-if="llm.toolCalls?.length">
                        <span class="ch-field-label">Tool calls</span>
                        <JsonBlock :value="llm.toolCalls" />
                    </template>
                </template>
                <template v-else>
                    <span class="ch-field-label">Input</span>
                    <JsonBlock :value="step.input" />
                    <template v-if="step.kind === 'wait'">
                        <span class="ch-field-label">Decision</span>
                        <div class="ch-step-text">
                            {{ wait.approved ? 'Approved' : 'Denied' }}<template v-if="approverName(wait)">
                                by <b>{{ approverName(wait) }}</b> ({{ wait.approver?.kind }})
                            </template><template v-if="wait.reason">
                                : “{{ wait.reason }}”
                            </template>
                        </div>
                        <div
                            v-if="selected.length > 0"
                            class="ch-step-text"
                            data-testid="selected"
                        >
                            Selected: {{ selected.join(', ') }}
                        </div>
                    </template>
                    <template v-else-if="step.error === undefined">
                        <span class="ch-field-label">Output</span>
                        <JsonBlock :value="step.output" />
                    </template>
                </template>
                <div
                    v-if="step.error !== undefined"
                    class="ch-err-line"
                >
                    {{ errorText(step.error) }}
                </div>
            </VCCollapseContent>
        </VCCollapse>
    </li>
</template>
