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
    TranslatorTranslationAgentKey,
    TranslatorTranslationEntityKey,
    TranslatorTranslationModelKey,
    TranslatorTranslationNamespace,
    TranslatorTranslationScheduleKey,
    TranslatorTranslationStateKey,
} from '@chamvi/i18n';
import { storeParam } from '@vuecs/core';
import type { DescriptionListItem } from '@vuecs/elements';
import { useToast } from '@vuecs/overlays';
import { computed, ref } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { useAgentDetail } from '../agents/composables.ts';
import {
    canStartAgent,
    channelChips,
    formatBudgetTime,
    lastRunOf,
} from '../agents/helpers/index.ts';
import type { StartRunView } from '@chamvi/core-kit';
import { NavIcon, useAppContext } from '@chamvi/ui-kit';
import AgentOverview from '../components/agent-overview/AgentOverview.vue';
import AgentRuns from '../components/agent-runs/AgentRuns.vue';
import AgentStatePanel from '../components/agent-state/AgentStatePanel.vue';
import ChannelChip from '../components/channel-chip/ChannelChip.vue';
import EmptyState from '../components/empty-state/EmptyState.vue';
import ScheduleCard from '../components/schedule-card/ScheduleCard.vue';
import SourceTag from '../components/source-tag/SourceTag.vue';
import StartRunModal from '../components/start-run/StartRunModal.vue';
import { panelId, tabId } from '../components/tab-list/helpers.ts';
import TabList from '../components/tab-list/TabList.vue';
import { RouteName } from '../router/constants.ts';
import { formatTokens, shortId } from '../runs/helpers/index.ts';
import { queryFromFilter } from '../runs/query.ts';
import { useAgentState } from '../state/composables.ts';

const TABS = ['overview', 'runs', 'state', 'schedules'] as const;
type Tab = typeof TABS[number];

const tabParam = storeParam.enum(TABS);

const { client, session } = useAppContext();
const route = useRoute();
const router = useRouter();
const toast = useToast();

const name = computed(() => String(route.params.name));
const detail = useAgentDetail(client, name);
const {
    agent,
    schedules,
    error,
} = detail;
const stateName = computed<string | undefined>(() => (agent.value ? agent.value.name : undefined));
const state = useAgentState(client, stateName);

const tab = computed<Tab>({
    get: () => (typeof route.query.tab === 'string' ? tabParam.parse(route.query.tab) : undefined) ?? 'overview',
    set: (value) => {
        void router.replace({ query: value === 'overview' ? {} : { tab: value } });
    },
});

const chips = computed(() => (agent.value ? channelChips(agent.value, schedules.value) : []));
const canStart = computed(() => (agent.value ? canStartAgent(agent.value, session.allowed) : false));
// an upper bound: a grant for another agent shows the settings page's 403
const canConfigure = computed(() => session.allowed(Permission.AGENT_WRITE));
const invoker = computed(() => session.principal.value?.name ?? session.principal.value?.id);
const stateCount = computed(() => (state.error.value ? undefined :
    `${state.kv.value.length + state.collections.value.length}${state.moreKv.value ? '+' : ''}`));
const startOpen = ref(false);

const translate = useTranslateSync();
const t = useTranslationsForNamespace(TranslatorTranslationNamespace.AGENT, [
    { key: TranslatorTranslationAgentKey.BACK, data: { name } },
    { key: TranslatorTranslationAgentKey.NOT_FOUND_TITLE },
    { key: TranslatorTranslationAgentKey.NOT_FOUND_TEXT, data: { name } },
    { key: TranslatorTranslationAgentKey.PRIVATE },
    { key: TranslatorTranslationAgentKey.FACT_MODEL },
    { key: TranslatorTranslationAgentKey.FACT_MAX_STEPS },
    { key: TranslatorTranslationAgentKey.FACT_TIMEOUT },
    { key: TranslatorTranslationAgentKey.FACT_MAX_TOKENS },
    { key: TranslatorTranslationAgentKey.FACT_STATE },
    { key: TranslatorTranslationAgentKey.NO_LIMIT },
    { key: TranslatorTranslationAgentKey.NO_COLLECTIONS },
    { key: TranslatorTranslationAgentKey.TOOLS_NOTE },
    { key: TranslatorTranslationAgentKey.SECTIONS },
    { key: TranslatorTranslationAgentKey.OVERVIEW },
]);
const entities = useTranslationsForNamespace(TranslatorTranslationNamespace.ENTITY, [
    { key: TranslatorTranslationEntityKey.RUN },
    { key: TranslatorTranslationEntityKey.SCHEDULE },
]);
const stateTexts = useTranslationsForNamespace(TranslatorTranslationNamespace.STATE, [{ key: TranslatorTranslationStateKey.TITLE }]);
const schedulesTexts = useTranslationsForNamespace(TranslatorTranslationNamespace.SCHEDULE, [{ key: TranslatorTranslationScheduleKey.EMPTY_TITLE }]);
const actions = useTranslationsForNamespace(TranslatorTranslationNamespace.ACTION, [
    { key: TranslatorTranslationActionKey.SETTINGS },
    { key: TranslatorTranslationActionKey.START_RUN },
    { key: TranslatorTranslationActionKey.VIEW_ALL_RUNS },
]);
// RUNS_FORBIDDEN takes the agent name as data, not as a slot: a name is lower-case
// letters, digits and dashes (AGENT_NAME_PATTERN), so it never reads as a placeholder
const agentNamespace = TranslatorTranslationNamespace.AGENT;
const text = (namespace: string, key: string, data: Record<string, unknown>) => translate({
    namespace,
    key,
    data,
});
const agentText = (key: TranslatorTranslationAgentKey, data: Record<string, unknown>) => text(TranslatorTranslationNamespace.AGENT, key, data);
const scheduleText = (key: TranslatorTranslationScheduleKey, data: Record<string, unknown>) => text(
    TranslatorTranslationNamespace.SCHEDULE,
    key,
    data,
);

const insteadOf = computed(() => text(
    TranslatorTranslationNamespace.MODEL,
    TranslatorTranslationModelKey.INSTEAD_OF,
    { model: agent.value?.model?.overridden },
));

/** The budget and state facts of the head; a `value-<key>` slot renders a styled value. */
const facts = computed((): DescriptionListItem[] => [
    {
        key: 'model',
        label: t.factModel,
        hidden: !agent.value?.model,
    },
    {
        key: 'steps',
        label: t.factMaxSteps,
        value: agent.value?.budget.maxSteps,
    },
    {
        key: 'timeout',
        label: t.factTimeout,
        value: agent.value ? formatBudgetTime(agent.value.budget.timeoutMs, translate) : undefined,
    },
    { key: 'tokens', label: t.factMaxTokens },
    { key: 'state', label: t.factState },
]);
const emptyRunsText = computed(() => agentText(
    canStart.value ? TranslatorTranslationAgentKey.EMPTY_RUNS_STARTABLE : TranslatorTranslationAgentKey.EMPTY_RUNS,
    { name: name.value },
));

function onStarted(result: StartRunView): void {
    toast.add({
        title: result.deduplicated ?
            agentText(TranslatorTranslationAgentKey.STARTED_ALREADY, { id: shortId(result.runId) }) :
            agentText(TranslatorTranslationAgentKey.STARTED, { name: name.value, id: shortId(result.runId) }),
        color: 'success',
    });
}
</script>

<template>
    <RouterLink
        class="ch-back"
        :to="{ name: RouteName.AGENTS }"
    >
        <NavIcon name="back" />{{ t.back }}
    </RouterLink>

    <div
        v-if="error?.status === 403"
        class="ch-card ch-notice"
    >
        <ITranslateT
            tag=""
            :path="`${agentNamespace}.${TranslatorTranslationAgentKey.READ_FORBIDDEN}`"
        >
            <template #permission>
                <b class="ch-mono">chamvi_run_read</b>
            </template>
        </ITranslateT>
    </div>
    <div
        v-else-if="detail.notFound.value"
        class="ch-card"
    >
        <EmptyState
            icon="search"
            :title="t.notFoundTitle"
            :text="t.notFoundText"
        />
    </div>
    <p
        v-else-if="error"
        class="ch-err-line"
        data-testid="agent-error"
    >
        <ITranslateT
            v-if="agent"
            tag=""
            :path="`${agentNamespace}.${TranslatorTranslationAgentKey.STALE}`"
        >
            <template #error>
                {{ error.code }} · {{ error.message }}
            </template>
        </ITranslateT>
        <template v-else>
            {{ error.code }} · {{ error.message }}
        </template>
    </p>

    <template v-if="agent">
        <section class="ch-card ch-run-head ch-agent-head">
            <div class="ch-run-head-top">
                <div class="ch-run-title">
                    <h1 class="ch-display">
                        {{ agent.name }}
                    </h1>
                    <span
                        v-if="agent.private"
                        class="ch-tag"
                        data-testid="agent-private"
                        :title="agentText(TranslatorTranslationAgentKey.PRIVATE_TITLE, { permission: Permission.AGENT_READ, name: agent.name })"
                    ><NavIcon name="lock" />{{ t.private }}</span>
                    <div class="ch-head-actions">
                        <VCButton
                            v-if="canStart"
                            class="ch-btn ch-btn-primary"
                            @click="startOpen = true"
                        >
                            <NavIcon name="play" />{{ actions.startRun }}
                        </VCButton>
                        <RouterLink
                            class="ch-btn"
                            :to="{ name: RouteName.RUNS, query: queryFromFilter({ agent: agent.name }) }"
                        >
                            {{ actions.viewAllRuns }}
                        </RouterLink>
                        <RouterLink
                            v-if="canConfigure"
                            class="ch-btn"
                            data-testid="agent-settings-link"
                            :to="{ name: RouteName.AGENT_SETTINGS, params: { name: agent.name } }"
                        >
                            {{ actions.settings }}
                        </RouterLink>
                    </div>
                </div>
                <div class="ch-trigs">
                    <ChannelChip
                        v-for="chip in chips"
                        :key="`${chip.channel}:${chip.id}`"
                        :chip="chip"
                    />
                </div>
                <VCDescriptionList :items="facts">
                    <template #value-model>
                        <span
                            v-if="agent.model"
                            class="ch-trigs"
                            data-testid="agent-model"
                        >
                            <span class="ch-model-name">{{ agent.model.ref }}</span>
                            <SourceTag :source="agent.model.source" />
                            <span
                                v-if="agent.model.overridden"
                                class="ch-hint"
                            >{{ insteadOf }}</span>
                        </span>
                    </template>
                    <template #value-steps="{ value, placeholder }">
                        <span class="ch-tnum">{{ value ?? placeholder }}</span>
                    </template>
                    <template #value-tokens>
                        <span
                            v-if="agent.budget.maxTokens"
                            class="ch-tnum"
                        >{{ formatTokens(agent.budget.maxTokens) }}</span>
                        <span
                            v-else
                            class="ch-muted"
                        >{{ t.noLimit }}</span>
                    </template>
                    <template #value-state>
                        <template v-if="agent.state.length">
                            <span
                                v-for="collection in agent.state"
                                :key="collection"
                                class="ch-tag"
                            >{{ collection }}</span>
                        </template>
                        <span
                            v-else
                            class="ch-muted"
                        >{{ t.noCollections }}</span>
                    </template>
                </VCDescriptionList>
            </div>
            <p class="ch-head-note">
                {{ t.toolsNote }}
            </p>
        </section>

        <TabList
            v-model="tab"
            :tabs="TABS"
            prefix="agent"
            :label="t.sections"
        >
            <template #tab="{ tab: id }">
                <template v-if="id === 'overview'">
                    {{ t.overview }}
                </template>
                <template v-else-if="id === 'runs'">
                    {{ entities.run }} <span class="ch-count">{{ detail.totalRuns.value }}</span>
                </template>
                <template v-else-if="id === 'state'">
                    {{ stateTexts.title }} <span
                        v-if="stateCount !== undefined"
                        class="ch-count"
                    >{{ stateCount }}</span>
                </template>
                <template v-else>
                    {{ entities.schedule }} <span class="ch-count">{{ schedules.length }}</span>
                </template>
            </template>
        </TabList>

        <div
            :id="panelId('agent')"
            role="tabpanel"
            :aria-labelledby="tabId('agent', tab)"
        >
            <div
                v-if="detail.forbidden.value && tab !== 'state' && tab !== 'schedules'"
                class="ch-card ch-notice"
                data-testid="agent-forbidden"
            >
                <ITranslateT
                    tag=""
                    :path="`${agentNamespace}.${TranslatorTranslationAgentKey.RUNS_FORBIDDEN}`"
                    :data="{ name: agent.name }"
                >
                    <template #permission>
                        <b class="ch-mono">{{ Permission.AGENT_READ }}</b>
                    </template>
                </ITranslateT>
            </div>
            <template v-if="tab === 'runs'">
                <AgentRuns
                    v-if="!detail.forbidden.value"
                    :agent="agent"
                />
            </template>
            <AgentStatePanel
                v-else-if="tab === 'state'"
                :agent="agent.name"
                :is-private="agent.private"
                :state="state"
            />
            <template v-else-if="tab === 'schedules'">
                <template v-if="schedules.length">
                    <div class="ch-tab-lede">
                        <p>{{ scheduleText(TranslatorTranslationScheduleKey.AGENT_LEDE, { name: agent.name }) }}</p>
                    </div>
                    <div class="ch-sched-cards">
                        <ScheduleCard
                            v-for="schedule in schedules"
                            :key="`${schedule.channel}:${schedule.trigger}`"
                            :schedule="schedule"
                            :last="lastRunOf(detail.runs.value, schedule.trigger)"
                        />
                    </div>
                </template>
                <div
                    v-else
                    class="ch-card"
                >
                    <EmptyState
                        icon="schedules"
                        :title="schedulesTexts.emptyTitle"
                        :text="scheduleText(TranslatorTranslationScheduleKey.AGENT_EMPTY_TEXT, { name: agent.name })"
                    />
                </div>
            </template>
            <AgentOverview
                v-else
                :agent="agent"
                :detail="detail"
                :chips="chips"
                :can-start="canStart"
                :empty-runs-text="emptyRunsText"
                @start="startOpen = true"
            />
        </div>

        <StartRunModal
            v-model:open="startOpen"
            :agent="agent.name"
            :invoker="invoker"
            :start="detail.start"
            @started="onStarted"
        />
    </template>
</template>
