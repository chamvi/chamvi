<script setup lang="ts">
/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ITranslateT, useTranslateSync, useTranslationsForNamespace  } from '@ilingo/vue';
import {
    TranslatorTranslationApprovalKey,
    TranslatorTranslationCommonKey,
    TranslatorTranslationEntityKey,
    TranslatorTranslationNamespace,
    TranslatorTranslationRunKey,
} from '@chamvi/i18n';
import { useToast } from '@vuecs/overlays';
import { useIntervalFn, useNow } from '@vueuse/core';
import { computed, inject, ref } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import { Permission } from '@chamvi/access';
import type { RunWire } from '@chamvi/http-kit';
import { useApprovals, useLinkedApproval } from '../approvals/composables.ts';
import { INBOX, INBOX_POLL_MS  } from '../approvals/constants.ts';
import {
    approvableAgents,
    approvalWaitOf,
    linkNotice,
    linkedApprovalState,
    pendingApprovals,
    readApprovalLink,
} from '../approvals/helpers/index.ts';
import type { AnswerResult, DecidedApproval } from '../approvals/types.ts';
import { NavIcon, StatusChip, useAppContext } from '@chamvi/ui-kit';
import ApprovalCallout from '../components/approval-callout/ApprovalCallout.vue';
import EmptyState from '../components/empty-state/EmptyState.vue';
import PageHead from '../components/page-head/PageHead.vue';
import { RouteName } from '../router/constants.ts';
import { shortId, waitToolName } from '../runs/helpers/index.ts';

const { client, session } = useAppContext();
const toast = useToast();
const translate = useTranslateSync();
const approvalText = (key: TranslatorTranslationApprovalKey, data: Record<string, unknown> = {}) => translate({
    namespace: TranslatorTranslationNamespace.APPROVAL,
    key,
    data,
});
const entities = useTranslationsForNamespace(TranslatorTranslationNamespace.ENTITY, [{ key: TranslatorTranslationEntityKey.APPROVAL }]);
const t = useTranslationsForNamespace(TranslatorTranslationNamespace.APPROVAL, [
    { key: TranslatorTranslationApprovalKey.LEDE },
    { key: TranslatorTranslationApprovalKey.EMPTY_TITLE },
    { key: TranslatorTranslationApprovalKey.EMPTY_TEXT },
]);
const common = useTranslationsForNamespace(TranslatorTranslationNamespace.COMMON, [
    { key: TranslatorTranslationCommonKey.POLLING, data: { seconds: INBOX_POLL_MS / 1000 } },
]);
const approvalNamespace = TranslatorTranslationNamespace.APPROVAL;
/** The decided card's line per variant (by whom, why); `undefined` for the message alone. */
function decidedKey(entry: DecidedApproval): TranslatorTranslationApprovalKey | undefined {
    const by = entry.result === 'answered' && !!entry.by;

    if (by && entry.reason) {
        return TranslatorTranslationApprovalKey.DECIDED_BY_REASON;
    }

    if (by) {
        return TranslatorTranslationApprovalKey.DECIDED_BY;
    }

    return entry.reason ? TranslatorTranslationApprovalKey.DECIDED_REASON : undefined;
}
const byText = (name: string) => translate({
    namespace: TranslatorTranslationNamespace.RUN,
    key: TranslatorTranslationRunKey.BY,
    data: { name },
});
const inbox = inject(INBOX, undefined) ?? useApprovals(client);

const principalName = computed(() => session.principal.value?.name ?? session.principal.value?.id);

const decided = ref<DecidedApproval[]>([]);
const busy = ref<string>();

// the approval link `?run=&approval=`
const route = useRoute();
const approvalLink = computed(() => readApprovalLink(route.query));
const linked = useLinkedApproval(client, approvalLink, inbox.runs);

// the agents with a run on this page the session may answer for (an upper bound: a refusal shows as 403)
const approvable = computed<ReadonlySet<string>>(() => approvableAgents(
    session.allowed,
    linked.run.value ? [...inbox.runs.value, linked.run.value] : inbox.runs.value,
));
const canAnswer = (agent: string) => approvable.value.has(agent);
// an approval expires without an answer of the API too. Not useNow() of @authup/client-web-kit: importing
// it here loads that package (about 270 kB) for a pasted token as well, which the session loads only for authup
const now = useNow({ scheduler: (tick) => useIntervalFn(tick, INBOX_POLL_MS) });
const linkedState = computed(() => (linked.link.value ?
    linkedApprovalState({
        link: linked.link.value,
        run: linked.run.value,
        error: linked.error.value,
        decided: decided.value,
        approvable: approvable.value,
        now: now.value.getTime(),
    }) :
    undefined));
const linkedRun = computed(() => {
    const state = linkedState.value;

    return state?.kind === 'pending' || state?.kind === 'forbidden' ? state.run : undefined;
});
const notice = computed(() => (linkedState.value && linked.link.value ? linkNotice(linkedState.value, linked.link.value, translate) : undefined));

// an expired approval stays out of the inbox too: the next poll may still list it as waiting
const linkRunId = computed(() => {
    const state = linkedState.value;

    return state?.kind === 'moved-on' && state.reason === 'expired' ? state.run.id : linkedRun.value?.id;
});
const pending = computed(() => pendingApprovals(inbox.runs.value, decided.value, linkRunId.value));

const MESSAGES: Record<AnswerResult, (approved: boolean, agent: string) => string> = {
    answered: (approved) => approvalText(approved ? TranslatorTranslationApprovalKey.APPROVED : TranslatorTranslationApprovalKey.DENIED),
    'already-answered': () => approvalText(TranslatorTranslationApprovalKey.ALREADY_ANSWERED),
    // the API refused (403): the session's verdict is an upper bound
    forbidden: (_approved, agent) => approvalText(TranslatorTranslationApprovalKey.ANSWER_REFUSED, { permission: Permission.AGENT_APPROVE, agent }),
};

async function answer(run: RunWire, approved: boolean, reason: string, selected: string[] = []): Promise<void> {
    busy.value = run.id;

    try {
        const result = await inbox.answer(run, approved, reason, selected);

        decided.value = [{
            run,
            result,
            approved,
            reason: reason.trim() || undefined,
            by: principalName.value,
            at: new Date().toISOString(),
        }, ...decided.value.filter((d) => d.run.id !== run.id)];
        toast.add({
            title: approvalText(TranslatorTranslationApprovalKey.ANSWERED, { message: MESSAGES[result](approved, run.agent), id: shortId(run.id) }),
            color: result === 'answered' ? 'success' : 'warning',
        });

        if (run.id === linked.link.value?.runId) {
            void linked.refresh();
        }
    } catch (e) {
        toast.add({
            title: approvalText(TranslatorTranslationApprovalKey.ANSWER_FAILED),
            description: e instanceof Error ? e.message : String(e),
            color: 'error',
        });
    } finally {
        busy.value = undefined;
    }
}

</script>

<template>
    <PageHead
        :title="entities.approval"
        :lede="t.lede"
    >
        <span :class="['ch-live', { off: !!inbox.error.value }]">{{ common.polling }}</span>
    </PageHead>

    <div class="ch-callouts">
        <div
            v-if="notice"
            class="ch-card ch-notice ch-link-notice"
            role="status"
            data-testid="link-notice"
            :data-kind="linkedState?.kind"
        >
            <span
                v-if="notice.status"
                class="ch-status"
            >{{ notice.status }}</span>
            <span>{{ notice.text }}</span>
            <RouterLink
                v-if="notice.runId"
                class="ch-mono"
                :to="{ name: RouteName.RUN, params: { id: notice.runId } }"
                data-testid="link-notice-run"
            >
                {{ approvalText(TranslatorTranslationApprovalKey.OPEN_RUN, { id: shortId(notice.runId) }) }}
            </RouterLink>
        </div>

        <ApprovalCallout
            v-if="linkedRun"
            :key="`linked-${linkedRun.id}-${approvalWaitOf(linkedRun)?.approvalId}`"
            :run="linkedRun"
            :can-answer="linkedState?.kind === 'pending'"
            :busy="busy === linkedRun.id"
            :highlight="linkedState?.kind === 'pending'"
            @answer="(approved, reason, selected) => answer(linkedRun!, approved, reason, selected)"
        />

        <div
            v-if="inbox.error.value?.status === 403"
            class="ch-card ch-notice"
        >
            <ITranslateT
                tag=""
                :path="`${approvalNamespace}.${TranslatorTranslationApprovalKey.INBOX_FORBIDDEN}`"
            >
                <template #runRead>
                    <b class="ch-mono">chamvi_run_read</b>
                </template>
                <template #agentRun>
                    <b class="ch-mono">chamvi_agent_run</b>
                </template>
            </ITranslateT>
        </div>

        <div
            v-for="entry in decided"
            :key="`decided-${entry.run.id}`"
            :class="['ch-callout', 'decided', { denied: !(entry.result === 'answered' && entry.approved) }]"
            data-testid="decided"
        >
            <div class="ch-callout-head">
                <span class="ch-callout-icon"><NavIcon :name="entry.result === 'answered' && entry.approved ? 'check' : 'cross'" /></span>
                <div class="ch-callout-title">
                    <h2>
                        {{ waitToolName(entry.run) }}
                        <StatusChip
                            v-if="entry.result === 'answered'"
                            status="queued"
                        />
                    </h2>
                    <p>
                        <ITranslateT
                            tag=""
                            :path="`${approvalNamespace}.${TranslatorTranslationApprovalKey.RUN_LINE}`"
                        >
                            <template #agent>
                                <RouterLink
                                    :to="{ name: RouteName.AGENT, params: { name: entry.run.agent } }"
                                    data-testid="agent-link"
                                >
                                    {{ entry.run.agent }}
                                </RouterLink>
                            </template>
                            <template #id>
                                <RouterLink
                                    class="ch-mono"
                                    :to="{ name: RouteName.RUN, params: { id: entry.run.id } }"
                                >
                                    {{ shortId(entry.run.id) }}
                                </RouterLink>
                            </template>
                        </ITranslateT>
                    </p>
                </div>
                <span class="ch-decision">
                    <ITranslateT
                        v-if="decidedKey(entry)"
                        tag=""
                        :path="`${approvalNamespace}.${decidedKey(entry)}`"
                    >
                        <template #message>
                            <b>{{ MESSAGES[entry.result](entry.approved, entry.run.agent) }}</b>
                        </template>
                        <template #by>
                            {{ byText(entry.by ?? '') }}
                        </template>
                        <template #reason>
                            {{ approvalText(TranslatorTranslationApprovalKey.REASON, { reason: entry.reason ?? '' }) }}
                        </template>
                    </ITranslateT>
                    <b v-else>{{ MESSAGES[entry.result](entry.approved, entry.run.agent) }}</b>
                    <template v-if="entry.at">
                        <span> · </span>
                        <VCTimeago :datetime="entry.at" />
                    </template>
                </span>
            </div>
        </div>

        <ApprovalCallout
            v-for="run in pending"
            :key="`${run.id}-${approvalWaitOf(run)?.approvalId}`"
            :run="run"
            :can-answer="canAnswer(run.agent)"
            :busy="busy === run.id"
            @answer="(approved, reason, selected) => answer(run, approved, reason, selected)"
        />

        <div
            v-if="!inbox.error.value && pending.length === 0 && !linkedRun && !notice && linkedState?.kind !== 'loading'"
            class="ch-card"
        >
            <EmptyState
                icon="check"
                :title="t.emptyTitle"
                :text="t.emptyText"
            />
        </div>
    </div>
</template>
