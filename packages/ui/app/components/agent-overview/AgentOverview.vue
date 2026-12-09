<script setup lang="ts">
/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ITranslateT, useTranslateSync, useTranslationsForNamespace  } from '@ilingo/vue';
import {
    TranslatorTranslationActionKey,
    TranslatorTranslationAgentKey,
    TranslatorTranslationNamespace,
} from '@chamvi/i18n';
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import type { AgentWire } from '@chamvi/http-kit';
import { NavIcon, StatusChip, useAppContext } from '@chamvi/ui-kit';
import type { useAgentDetail } from '../../agents/composables.ts';
import { failedSummary, oldestWaiting } from '../../agents/helpers/index.ts';
import type { ChannelChip as Chip } from '../../agents/types.ts';
import { approvalLinkQuery } from '../../approvals/helpers/index.ts';
import { RouteName } from '../../router/constants.ts';
import { formatTokens, shortId, waitToolName } from '../../runs/helpers/index.ts';
import { formatFireTime } from '../../schedules/helpers.ts';
import ChannelChip from '../channel-chip/ChannelChip.vue';
import EmptyState from '../empty-state/EmptyState.vue';
import ExpiryCountdown from '../expiry-countdown/ExpiryCountdown.vue';

const props = defineProps<{
    agent: AgentWire;
    detail: ReturnType<typeof useAgentDetail>;
    chips: Chip[];
    canStart: boolean;
    emptyRunsText: string;
}>();

const emit = defineEmits<{ start: [] }>();

const { config } = useAppContext();
const activity = computed(() => props.detail.activity.value);
const schedules = computed(() => props.detail.schedules.value);
const oldest = computed(() => oldestWaiting(props.detail.waitingRuns.value));

const translate = useTranslateSync();
const t = useTranslationsForNamespace(TranslatorTranslationNamespace.AGENT, [
    { key: TranslatorTranslationAgentKey.RUNS },
    { key: TranslatorTranslationAgentKey.NOTHING_STARTED },
    { key: TranslatorTranslationAgentKey.FAILED },
    { key: TranslatorTranslationAgentKey.WAITING },
    { key: TranslatorTranslationAgentKey.NO_APPROVALS_OPEN },
    { key: TranslatorTranslationAgentKey.TOKENS },
    { key: TranslatorTranslationAgentKey.NO_TOKEN_CAP },
    { key: TranslatorTranslationAgentKey.RECENT_RUNS },
    { key: TranslatorTranslationAgentKey.RUNS_EMPTY },
    { key: TranslatorTranslationAgentKey.WAITING_FOR_APPROVAL },
    { key: TranslatorTranslationAgentKey.NOTHING_WAITING },
    { key: TranslatorTranslationAgentKey.CHANNELS },
    { key: TranslatorTranslationAgentKey.ENDPOINT_NEXT },
    { key: TranslatorTranslationAgentKey.ENDPOINT_HOOK },
    { key: TranslatorTranslationAgentKey.ENDPOINT_ROUTE },
]);
const actions = useTranslationsForNamespace(TranslatorTranslationNamespace.ACTION, [
    { key: TranslatorTranslationActionKey.START_RUN },
    { key: TranslatorTranslationActionKey.OPEN_APPROVALS },
]);
const agentNamespace = TranslatorTranslationNamespace.AGENT;
const agentText = (key: TranslatorTranslationAgentKey, data: Record<string, unknown>) => translate({
    namespace: TranslatorTranslationNamespace.AGENT,
    key,
    data,
});

const runningLine = computed(() => (activity.value.count || props.detail.running.value ?
    agentText(TranslatorTranslationAgentKey.RUNNING_NOW, { count: props.detail.running.value }) :
    t.nothingStarted));
const tokenCap = computed(() => (props.agent.budget.maxTokens ?
    agentText(TranslatorTranslationAgentKey.TOKEN_CAP, { tokens: formatTokens(props.agent.budget.maxTokens) }) :
    t.noTokenCap));

/** `run 0000000d · prod`: a waiting run's short id and its concurrency key. */
function waitingSub(run: { id: string; concurrencyKey?: string }): string {
    const id = agentText(TranslatorTranslationAgentKey.WAITING_RUN, { id: shortId(run.id) });

    return run.concurrencyKey ? `${id} · ${run.concurrencyKey}` : id;
}

function runSub(run: { trigger: { trigger: string; invoker?: { id: string; name?: string } }; concurrencyKey?: string }): string {
    if (run.concurrencyKey) {
        return `${run.trigger.trigger} · ${run.concurrencyKey}`;
    }

    if (run.trigger.invoker) {
        return agentText(TranslatorTranslationAgentKey.RUN_BY, {
            trigger: run.trigger.trigger,
            name: run.trigger.invoker.name ?? run.trigger.invoker.id,
        });
    }

    return run.trigger.trigger;
}

/** The cron schedule of a chip's subscription, if it is one. */
function scheduleOf(chip: Chip) {
    return schedules.value.find((s) => s.channel === chip.channel && s.trigger === chip.id);
}
</script>

<template>
    <div
        v-if="!detail.forbidden.value"
        class="ch-stats"
    >
        <VCStatCard
            class="ch-stat-run"
            :label="t.runs"
            :subtitle="runningLine"
        >
            <template #value>
                <span data-testid="runs-24h">{{ activity.count }}{{ activity.saturated ? '+' : '' }}</span>
            </template>
        </VCStatCard>
        <VCStatCard
            class="ch-stat-fail"
            :label="t.failed"
            :value="activity.failed"
            :subtitle="failedSummary(activity, translate)"
        />
        <VCStatCard
            class="ch-stat-wait"
            :label="t.waiting"
            :value="detail.waitingTotal.value"
            :subtitle="oldest ? undefined : t.noApprovalsOpen"
        >
            <template
                v-if="oldest"
                #subtitle
            >
                <ITranslateT
                    tag=""
                    :path="`${agentNamespace}.${TranslatorTranslationAgentKey.OLDEST_ASKED}`"
                >
                    <template #time>
                        <VCTimeago :datetime="oldest.updatedAt" />
                    </template>
                </ITranslateT>
            </template>
        </VCStatCard>
        <VCStatCard
            :label="t.tokens"
            :value="`${formatTokens(activity.tokens)}${activity.saturated ? '+' : ''}`"
            :subtitle="tokenCap"
        />
    </div>
    <div class="ch-ov">
        <div class="ch-ov-col">
            <section
                v-if="!detail.forbidden.value"
                class="ch-card ch-panel"
            >
                <div class="ch-panel-head">
                    <h3>{{ t.recentRuns }}</h3>
                    <RouterLink
                        v-if="detail.recent.value.length"
                        :to="{ query: { tab: 'runs' } }"
                    >
                        {{ agentText(TranslatorTranslationAgentKey.ALL_RUNS_OF, { name: agent.name }) }}
                    </RouterLink>
                </div>
                <ul
                    v-if="detail.recent.value.length"
                    class="ch-rows"
                    data-testid="recent-runs"
                >
                    <li
                        v-for="run in detail.recent.value"
                        :key="run.id"
                    >
                        <RouterLink
                            class="ch-rrow"
                            :to="{ name: RouteName.RUN, params: { id: run.id } }"
                        >
                            <StatusChip :status="run.status" />
                            <span class="ch-rrow-main">
                                <span class="ch-id">{{ shortId(run.id) }}</span>
                                <span class="ch-sub">{{ runSub(run) }}</span>
                            </span>
                            <span class="ch-when"><VCTimeago :datetime="run.createdAt" /></span>
                        </RouterLink>
                    </li>
                </ul>
                <EmptyState
                    v-else
                    icon="play"
                    :title="t.runsEmpty"
                    :text="emptyRunsText"
                >
                    <VCButton
                        v-if="canStart"
                        class="ch-btn ch-btn-sm ch-btn-primary"
                        @click="emit('start')"
                    >
                        <NavIcon name="play" />{{ actions.startRun }}
                    </VCButton>
                </EmptyState>
            </section>
        </div>
        <div class="ch-ov-col">
            <section
                v-if="!detail.forbidden.value"
                class="ch-card ch-panel"
            >
                <div class="ch-panel-head">
                    <h3>
                        {{ t.waitingForApproval }}<span
                            v-if="detail.waitingTotal.value"
                            class="ch-badge"
                        >{{ detail.waitingTotal.value }}</span>
                    </h3>
                    <RouterLink
                        v-if="detail.waitingRuns.value.length"
                        :to="{ name: RouteName.APPROVALS }"
                    >
                        {{ actions.openApprovals }}
                    </RouterLink>
                </div>
                <ul
                    v-if="detail.waitingRuns.value.length"
                    class="ch-rows"
                >
                    <li
                        v-for="run in detail.waitingRuns.value"
                        :key="run.id"
                    >
                        <RouterLink
                            class="ch-aprow"
                            :to="{ name: RouteName.APPROVALS, query: approvalLinkQuery(run) }"
                        >
                            <b>{{ waitToolName(run) }}</b>
                            <span class="ch-aprow-timer"><ExpiryCountdown :until="run.waiting!.expiresAt" /></span>
                            <span class="ch-sub">{{ waitingSub(run) }}</span>
                        </RouterLink>
                    </li>
                </ul>
                <p
                    v-else
                    class="ch-panel-empty"
                >
                    {{ t.nothingWaiting }}
                </p>
            </section>
            <section class="ch-card ch-panel">
                <div class="ch-panel-head">
                    <h3>{{ t.channels }}</h3>
                    <span>{{ chips.length }}</span>
                </div>
                <ul class="ch-rows ch-tlist">
                    <li
                        v-for="chip in chips"
                        :key="`${chip.channel}:${chip.id}`"
                    >
                        <div class="ch-tlist-top">
                            <ChannelChip :chip="chip" />
                            <code v-if="chip.id !== chip.channel && chip.id !== `${chip.channel}:${chip.detail}`">{{ chip.id }}</code>
                        </div>
                        <div
                            v-if="scheduleOf(chip)"
                            class="ch-endpoint"
                        >
                            <em>{{ t.endpointNext }}</em>
                            <code><ExpiryCountdown
                                :until="scheduleOf(chip)!.nextAt"
                                :soon-ms="0"
                            /> · {{ formatFireTime(scheduleOf(chip)!.nextAt, scheduleOf(chip)!.timezone) }}</code>
                        </div>
                        <div
                            v-else-if="chip.hook"
                            class="ch-endpoint"
                        >
                            <em>{{ t.endpointHook }}</em><code>POST {{ chip.hook }}</code>
                        </div>
                        <div
                            v-else-if="chip.channel === 'http'"
                            class="ch-endpoint"
                        >
                            <em>{{ t.endpointRoute }}</em><code>POST {{ config.apiBase }}/agents/{{ agent.name }}/runs</code>
                        </div>
                    </li>
                </ul>
            </section>
        </div>
    </div>
</template>
