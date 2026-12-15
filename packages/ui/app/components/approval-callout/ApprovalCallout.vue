<script setup lang="ts">
/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ITranslateT, useTranslateSync, useTranslationsForNamespace  } from '@ilingo/vue';
import { Permission } from '@chamvi/access';
import {
    TranslatorTranslationActionKey,
    TranslatorTranslationApprovalKey,
    TranslatorTranslationNamespace,
    TranslatorTranslationRunKey,
} from '@chamvi/i18n';
import {
    VCFormCheckbox,
    VCFormCheckboxGroup,
    VCFormRadio,
    VCFormRadioGroup,
} from '@vuecs/forms';
import {
    computed,
    nextTick,
    onMounted,
    ref,
    watch,
} from 'vue';
import { RouterLink } from 'vue-router';
import type { RunWire } from '@chamvi/http-kit';
import type { DescriptionListItem } from '@vuecs/elements';
import {
    approvalWaitOf,
    canApprove,
    detailLines,
    jsonBody,
    notifiedLine,
} from '../../approvals/helpers/index.ts';
import { useArtifactTiles } from '../../artifacts/composables.ts';
import { approvalArtifactIds } from '../../artifacts/helpers.ts';
import type { ArtifactTile } from '../../artifacts/types.ts';
import { NavIcon, StatusChip, useAppContext } from '@chamvi/ui-kit';
import { RouteName } from '../../router/constants.ts';
import { shortId } from '../../runs/helpers/index.ts';
import ArtifactStrip from '../artifact-strip/ArtifactStrip.vue';
import ArtifactViewer from '../artifact-viewer/ArtifactViewer.vue';
import ExpiryCountdown from '../expiry-countdown/ExpiryCountdown.vue';
import JsonBlock from '../json-block/JsonBlock.vue';

const props = defineProps<{
    run: RunWire;
    /** The session is allowed `chamvi_agent_approve` (an upper bound: the API may still refuse with 403). */
    canAnswer: boolean;
    busy?: boolean;
    /** The approval a link opened: highlighted, scrolled into view and focused. */
    highlight?: boolean;
}>();

const emit = defineEmits<{ answer: [approved: boolean, reason: string, selected: string[]] }>();
const reason = ref('');
/** The chosen option ids of a choice approval (one for radios). */
const selected = ref<string[]>([]);
const single = ref<string>();

/** The run's approval wait point; a dispatch wait renders nothing. */
const waiting = computed(() => approvalWaitOf(props.run));
const options = computed(() => waiting.value?.options ?? []);
const multiple = computed(() => waiting.value?.multiple === true);
const chosen = computed<string[]>(() => {
    if (multiple.value) {
        return selected.value;
    }

    return single.value !== undefined ? [single.value] : [];
});
/** A JSON body (a trust approval: the tool, its input and the taint) is pretty-printed; any other body stays text. */
const structured = computed(() => (waiting.value?.body ? jsonBody(waiting.value.body) : undefined));
const approvable = computed(() => !waiting.value || canApprove(waiting.value, chosen.value));
/** The choice: one checkbox group (an array) or one radio group (an id), each row its own markup. */
const choiceGroup = computed(() => (multiple.value ? VCFormCheckboxGroup : VCFormRadioGroup));
const choiceControl = computed(() => (multiple.value ? VCFormCheckbox : VCFormRadio));
const choiceModel = computed(() => (multiple.value ? selected.value : single.value));

function choose(value: unknown): void {
    if (multiple.value) {
        selected.value = Array.isArray(value) ? value.map(String) : [];
    } else {
        single.value = value === null || value === undefined ? undefined : String(value);
    }
}

/** By position: an option id may hold characters an element id cannot. */
const optionId = (index: number) => `option-${props.run.id}-${index}`;

const { client } = useAppContext();
/** The images of the wait point: loaded once mounted, reloaded (and the old URLs revoked) per approval id. */
const artifacts = useArtifactTiles({
    client,
    runId: () => props.run.id,
    key: () => waiting.value?.approvalId,
    refresh: () => props.run,
    ids: () => approvalArtifactIds(waiting.value),
});
const viewing = ref<ArtifactTile>();
const viewerOpen = ref(false);

function view(tile: ArtifactTile): void {
    viewing.value = tile;
    viewerOpen.value = true;
}

onMounted(artifacts.start);

// another wait point of the run: its options and images are others
watch(() => waiting.value?.approvalId, () => {
    selected.value = [];
    single.value = undefined;
    viewerOpen.value = false;
    viewing.value = undefined;
});

function send(approved: boolean): void {
    // a denial selects nothing
    emit('answer', approved, reason.value, approved ? [...chosen.value] : []);
}

const translate = useTranslateSync();
const t = useTranslationsForNamespace(TranslatorTranslationNamespace.APPROVAL, [
    { key: TranslatorTranslationApprovalKey.EXPIRES_IN },
    { key: TranslatorTranslationApprovalKey.THEN_DENIED },
    { key: TranslatorTranslationApprovalKey.TAINT_WARNING },
    { key: TranslatorTranslationApprovalKey.NO_DETAILS },
    { key: TranslatorTranslationApprovalKey.CHOOSE_ONE },
    { key: TranslatorTranslationApprovalKey.CHOOSE_MANY },
    { key: TranslatorTranslationApprovalKey.SELECT_ALL },
    { key: TranslatorTranslationApprovalKey.DETAILS },
    { key: TranslatorTranslationApprovalKey.META_REQUESTED },
    { key: TranslatorTranslationApprovalKey.META_NOTIFIED },
    { key: TranslatorTranslationApprovalKey.REASON_LABEL },
    { key: TranslatorTranslationApprovalKey.REASON_PLACEHOLDER },
    { key: TranslatorTranslationApprovalKey.ANSWER_HINT },
]);
// the tool row's label is the run timeline's fallback tool name
const runTexts = useTranslationsForNamespace(TranslatorTranslationNamespace.RUN, [{ key: TranslatorTranslationRunKey.STEP_TOOL }]);
const actions = useTranslationsForNamespace(TranslatorTranslationNamespace.ACTION, [
    { key: TranslatorTranslationActionKey.DENY },
    { key: TranslatorTranslationActionKey.APPROVE },
]);
// ANSWER_FORBIDDEN takes the agent name as data, not a slot: a name never holds braces (AGENT_NAME_PATTERN)
const approvalNamespace = TranslatorTranslationNamespace.APPROVAL;
// the title is the tool's text: plain interpolation, never a slot template
const linkedLabel = computed(() => (waiting.value ?
    translate({
        namespace: TranslatorTranslationNamespace.APPROVAL,
        key: TranslatorTranslationApprovalKey.LINKED_LABEL,
        data: { title: waiting.value.title, id: shortId(props.run.id) },
    }) :
    undefined));

const notified = computed(() => notifiedLine(props.run, translate));
const meta = computed((): DescriptionListItem[] => [
    {
        key: 'tool',
        label: runTexts.stepTool,
        value: waiting.value?.toolName,
    },
    { key: 'requested', label: t.metaRequested },
    {
        key: 'notified',
        label: t.metaNotified,
        value: notified.value.text,
    },
]);
/* one grid of two columns over every pair (`.ch-callout-meta`, @chamvi/ui-kit-theme), not a page head's facts */
const META_CLASSES = {
    root: 'ch-callout-meta',
    item: '',
    term: '',
    description: '',
};

const root = ref<globalThis.HTMLElement>();
async function reveal(): Promise<void> {
    if (!props.highlight) {
        return;
    }

    await nextTick();
    root.value?.scrollIntoView({ block: 'center' });
    root.value?.focus({ preventScroll: true });
}
onMounted(reveal);
watch(() => props.highlight, reveal);
</script>

<template>
    <article
        v-if="waiting"
        ref="root"
        :class="['ch-callout', { linked: highlight }]"
        data-testid="approval"
        :data-run="run.id"
        :data-linked="highlight ? 'true' : undefined"
        :tabindex="highlight ? -1 : undefined"
        :aria-label="highlight ? linkedLabel : undefined"
    >
        <div class="ch-callout-head">
            <span class="ch-callout-icon"><NavIcon name="hand" /></span>
            <div class="ch-callout-title">
                <h2><span data-testid="approval-title">{{ waiting.title }}</span><StatusChip status="waiting" /></h2>
                <p>
                    <ITranslateT
                        tag=""
                        :path="`${approvalNamespace}.${TranslatorTranslationApprovalKey.RUN_LINE}`"
                    >
                        <template #agent>
                            <RouterLink
                                :to="{ name: RouteName.AGENT, params: { name: run.agent } }"
                                data-testid="agent-link"
                            >
                                {{ run.agent }}
                            </RouterLink>
                        </template>
                        <template #id>
                            <RouterLink
                                class="ch-mono"
                                :to="{ name: RouteName.RUN, params: { id: run.id } }"
                            >
                                {{ shortId(run.id) }}
                            </RouterLink>
                        </template>
                    </ITranslateT>
                    <template v-if="run.concurrencyKey">
                        · {{ run.concurrencyKey }}
                    </template>
                </p>
            </div>
            <div class="ch-timer">
                <small>{{ t.expiresIn }}</small>
                <ExpiryCountdown :until="waiting.expiresAt" />
                <span>{{ t.thenDenied }}</span>
            </div>
        </div>
        <div class="ch-callout-body">
            <div>
                <p
                    v-if="run.taint"
                    class="ch-taint-warning"
                    role="note"
                    data-testid="approval-untrusted-content"
                >
                    {{ t.taintWarning }}
                </p>
                <div
                    v-if="structured !== undefined"
                    class="ch-callout-json"
                    data-testid="approval-body"
                >
                    <JsonBlock :value="structured" />
                </div>
                <p
                    v-else-if="waiting.body"
                    class="ch-callout-text"
                    data-testid="approval-body"
                    v-text="waiting.body"
                />
                <p
                    v-else
                    class="ch-callout-text ch-muted"
                >
                    {{ t.noDetails }}
                </p>
                <ArtifactStrip
                    :tiles="artifacts.tilesOf(waiting.artifacts)"
                    @open="view"
                    @download="artifacts.download"
                />
                <fieldset
                    v-if="options.length > 0"
                    class="ch-callout-options"
                    data-testid="approval-options"
                >
                    <legend class="ch-field-label">
                        {{ multiple ? t.chooseMany : t.chooseOne }}
                    </legend>
                    <component
                        :is="choiceGroup"
                        :model-value="choiceModel"
                        :name="`option-${run.id}`"
                        :disabled="!canAnswer"
                        :all-values="multiple ? options.map((option) => option.id) : undefined"
                        class="ch-callout-option-list"
                        @update:model-value="choose"
                    >
                        <div
                            v-if="multiple"
                            class="ch-callout-option-head ch-callout-select-all"
                            data-testid="approval-select-all"
                        >
                            <VCFormCheckbox
                                :id="`option-${run.id}-all`"
                                parent
                                :label="false"
                            />
                            <label :for="`option-${run.id}-all`">{{ t.selectAll }}</label>
                        </div>
                        <div
                            v-for="(option, index) in options"
                            :key="option.id"
                            class="ch-callout-option"
                        >
                            <div
                                class="ch-callout-option-head"
                                data-testid="approval-option"
                                :data-option="option.id"
                            >
                                <component
                                    :is="choiceControl"
                                    :id="optionId(index)"
                                    :value="option.id"
                                    :label="false"
                                />
                                <label :for="optionId(index)">
                                    <span>{{ option.label }}</span>
                                    <span class="ch-mono ch-muted">{{ option.id }}</span>
                                </label>
                            </div>
                            <ArtifactStrip
                                :tiles="artifacts.tilesOf(option.artifacts)"
                                @open="view"
                                @download="artifacts.download"
                            />
                            <details v-if="option.detail">
                                <summary>{{ t.details }}</summary>
                                <pre class="ch-option-detail"><template
                                    v-for="(line, index) in detailLines(option.detail)"
                                    :key="index"
                                ><span :class="line.kind ? `ch-diff-${line.kind}` : undefined">{{ line.text }}</span>{{ '\n' }}</template></pre>
                            </details>
                        </div>
                    </component>
                </fieldset>
            </div>
            <div>
                <VCDescriptionList
                    :items="meta"
                    :theme-class="META_CLASSES"
                >
                    <template #value-tool="{ value }">
                        <span
                            class="ch-mono"
                            data-testid="approval-tool"
                        >{{ value }}</span>
                    </template>
                    <template #value-requested>
                        <VCTimeago :datetime="run.updatedAt" />
                    </template>
                    <template #value-notified="{ value }">
                        <span
                            :class="{ warn: notified.warn }"
                            data-testid="notified"
                        >{{ value }}</span>
                    </template>
                </VCDescriptionList>
                <VCFormGroup
                    v-if="canAnswer"
                    :label-content="t.reasonLabel"
                >
                    <VCFormTextarea
                        v-model="reason"
                        class="ch-textarea"
                        rows="3"
                        :placeholder="t.reasonPlaceholder"
                    />
                </VCFormGroup>
            </div>
        </div>
        <div class="ch-callout-foot">
            <p v-if="canAnswer">
                {{ t.answerHint }}
            </p>
            <p v-else>
                <ITranslateT
                    tag=""
                    :path="`${approvalNamespace}.${TranslatorTranslationApprovalKey.ANSWER_FORBIDDEN}`"
                    :data="{ agent: run.agent }"
                >
                    <template #permission>
                        <span class="ch-mono">{{ Permission.AGENT_APPROVE }}</span>
                    </template>
                </ITranslateT>
            </p>
            <div
                v-if="canAnswer"
                class="ch-callout-actions"
            >
                <VCButton
                    class="ch-btn"
                    :disabled="busy"
                    data-testid="deny"
                    @click="send(false)"
                >
                    {{ actions.deny }}
                </VCButton>
                <VCButton
                    class="ch-btn ch-btn-primary"
                    :loading="busy"
                    :disabled="busy || !approvable"
                    data-testid="approve"
                    @click="send(true)"
                >
                    <NavIcon name="check" />{{ actions.approve }}
                </VCButton>
            </div>
        </div>
        <ArtifactViewer
            v-model:open="viewerOpen"
            :tile="viewing"
        />
    </article>
</template>
