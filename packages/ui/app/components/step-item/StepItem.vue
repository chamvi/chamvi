<script setup lang="ts">
/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ITranslateT, useTranslateSync, useTranslationsForNamespace  } from '@ilingo/vue';
import { TranslatorTranslationApprovalKey, TranslatorTranslationNamespace, TranslatorTranslationRunKey } from '@chamvi/i18n';
import { computed } from 'vue';
import type { StepWire } from '@chamvi/http-kit';
import { formatTokens } from '../../runs/helpers/index.ts';
import JsonBlock from '../json-block/JsonBlock.vue';
import {
    approverName,
    beforeAfter,
    compactionFigures,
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
const figures = computed(() => compactionFigures(props.step));
const selected = computed(() => (props.step.kind === 'wait' ? selectedLabels(props.step) : []));
const translate = useTranslateSync();
const t = useTranslationsForNamespace(TranslatorTranslationNamespace.RUN, [
    { key: TranslatorTranslationRunKey.TOOL_ERROR },
    { key: TranslatorTranslationRunKey.STEP_ERROR },
    { key: TranslatorTranslationRunKey.TAG_APPROVED },
    { key: TranslatorTranslationRunKey.TAG_DENIED },
    { key: TranslatorTranslationRunKey.LABEL_FINISH_REASON },
    { key: TranslatorTranslationRunKey.LABEL_TEXT },
    { key: TranslatorTranslationRunKey.LABEL_TOOL_CALLS },
    { key: TranslatorTranslationRunKey.LABEL_INPUT },
    { key: TranslatorTranslationRunKey.LABEL_DECISION },
    { key: TranslatorTranslationRunKey.LABEL_OUTPUT },
    { key: TranslatorTranslationRunKey.LABEL_COMPACTION },
    { key: TranslatorTranslationRunKey.LABEL_MESSAGES },
    { key: TranslatorTranslationRunKey.TOKENS },
]);
const approval = useTranslationsForNamespace(TranslatorTranslationNamespace.APPROVAL, [
    { key: TranslatorTranslationApprovalKey.APPROVED },
    { key: TranslatorTranslationApprovalKey.DENIED },
]);
const runNamespace = TranslatorTranslationNamespace.RUN;
const approvalNamespace = TranslatorTranslationNamespace.APPROVAL;
/** The decision line's sentence per variant (by whom, why); `undefined` for the bare word. */
const tagKey = computed(() => (wait.value.approved ? TranslatorTranslationRunKey.TAG_APPROVED_BY : TranslatorTranslationRunKey.TAG_DENIED_BY));
const decisionKey = computed(() => {
    const by = approverName(wait.value) !== undefined;
    const reason = !!wait.value.reason;

    if (!by && !reason) {
        return undefined;
    }

    const { approved } = wait.value;

    if (by && reason) {
        return approved ? TranslatorTranslationApprovalKey.APPROVED_BY_REASON : TranslatorTranslationApprovalKey.DENIED_BY_REASON;
    }

    if (by) {
        return approved ? TranslatorTranslationApprovalKey.APPROVED_BY : TranslatorTranslationApprovalKey.DENIED_BY;
    }

    return approved ? TranslatorTranslationApprovalKey.APPROVED_REASON : TranslatorTranslationApprovalKey.DENIED_REASON;
});
// the approver's name and kind, and the reason, are the run's data: slot content or plain interpolation,
// never data in a slot template (a kind is a free string)
const byText = (name: string) => translate({
    namespace: TranslatorTranslationNamespace.RUN,
    key: TranslatorTranslationRunKey.BY,
    data: { name },
});
const reasonText = (reason: string) => translate({
    namespace: TranslatorTranslationNamespace.APPROVAL,
    key: TranslatorTranslationApprovalKey.REASON,
    data: { reason },
});
const selectedText = computed(() => translate({
    namespace: TranslatorTranslationNamespace.RUN,
    key: TranslatorTranslationRunKey.SELECTED,
    data: { labels: selected.value.join(', ') },
}));
const title = computed(() => stepTitle(props.step, translate));
const meta = computed(() => stepMeta(props.step, translate));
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
                <span :class="['ch-title', { 'ch-mono': step.kind === 'tool' || step.kind === 'wait' }]">{{ title }}</span>
                <span
                    v-if="step.error !== undefined"
                    class="ch-tag ch-tag-error"
                >{{ step.kind === 'compaction' ? t.stepError : t.toolError }}</span>
                <span
                    v-if="step.kind === 'wait'"
                    :class="['ch-tag', wait.approved ? 'ch-tag-effect' : 'ch-tag-error']"
                    data-testid="decision"
                >
                    <ITranslateT
                        v-if="approverName(wait)"
                        tag=""
                        :path="`${runNamespace}.${tagKey}`"
                    >
                        <template #by>
                            {{ byText(approverName(wait)!) }}
                        </template>
                    </ITranslateT>
                    <template v-else>
                        {{ wait.approved ? t.tagApproved : t.tagDenied }}
                    </template>
                </span>
                <span class="ch-meta">{{ meta }}</span>
            </VCCollapseTrigger>
            <VCCollapseContent class="ch-step-body">
                <template v-if="step.kind === 'llm'">
                    <span class="ch-field-label">{{ t.labelFinishReason }}</span>
                    <div class="ch-step-text ch-mono">
                        {{ llm.finishReason ?? '—' }}
                    </div>
                    <template v-if="llm.text">
                        <span class="ch-field-label">{{ t.labelText }}</span>
                        <div class="ch-step-text">
                            {{ llm.text }}
                        </div>
                    </template>
                    <template v-if="llm.toolCalls?.length">
                        <span class="ch-field-label">{{ t.labelToolCalls }}</span>
                        <JsonBlock :value="llm.toolCalls" />
                    </template>
                </template>
                <template v-else-if="step.kind === 'compaction'">
                    <template v-if="figures">
                        <span class="ch-field-label">{{ t.labelCompaction }}</span>
                        <div class="ch-step-text">
                            {{ title }}
                        </div>
                        <!-- a trim keeps every message -->
                        <template v-if="figures.messages.before !== figures.messages.after">
                            <span class="ch-field-label">{{ t.labelMessages }}</span>
                            <div class="ch-step-text ch-mono">
                                {{ beforeAfter(figures.messages) }}
                            </div>
                        </template>
                        <span class="ch-field-label">{{ t.tokens }}</span>
                        <div class="ch-step-text ch-mono">
                            {{ beforeAfter(figures.tokens, formatTokens) }}
                        </div>
                    </template>
                </template>
                <template v-else>
                    <span class="ch-field-label">{{ t.labelInput }}</span>
                    <JsonBlock :value="step.input" />
                    <template v-if="step.kind === 'wait'">
                        <span class="ch-field-label">{{ t.labelDecision }}</span>
                        <div class="ch-step-text">
                            <ITranslateT
                                v-if="decisionKey"
                                tag=""
                                :path="`${approvalNamespace}.${decisionKey}`"
                            >
                                <template #by>
                                    <ITranslateT
                                        tag=""
                                        :path="`${runNamespace}.${TranslatorTranslationRunKey.DECISION_APPROVER}`"
                                    >
                                        <template #name>
                                            <b>{{ approverName(wait) }}</b>
                                        </template>
                                        <template #kind>
                                            {{ wait.approver?.kind }}
                                        </template>
                                    </ITranslateT>
                                </template>
                                <template #reason>
                                    {{ reasonText(wait.reason ?? '') }}
                                </template>
                            </ITranslateT>
                            <template v-else>
                                {{ wait.approved ? approval.approved : approval.denied }}
                            </template>
                        </div>
                        <div
                            v-if="selected.length > 0"
                            class="ch-step-text"
                            data-testid="selected"
                        >
                            {{ selectedText }}
                        </div>
                    </template>
                    <template v-else-if="step.error === undefined">
                        <span class="ch-field-label">{{ t.labelOutput }}</span>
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
