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
    TranslatorTranslationCommonKey,
    TranslatorTranslationEntityKey,
    TranslatorTranslationFieldKey,
    TranslatorTranslationNamespace,
    TranslatorTranslationRunKey,
} from '@chamvi/i18n';
import type { DateRangeValue } from '@vuecs/forms';
import {
    computed,
    inject,
    shallowRef,
    watch,
} from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { failedSummary, oldestWaiting, tokenShares } from '../agents/helpers/index.ts';
import { useAgents } from '../agents/composables.ts';
import { INBOX } from '../approvals/constants.ts';
import type { RunListFilter } from '../runs/types.ts';
import EmptyState from '../components/empty-state/EmptyState.vue';
import PageHead from '../components/page-head/PageHead.vue';
import RunsTable from '../components/runs-table/RunsTable.vue';
import { useAppContext } from '@chamvi/ui-kit';
import {
    useRunActivity,
    useRunCounts,
    useRunList,
    useRunSort,
} from '../runs/composables.ts';
import {
    ALL_AGENTS,
    RUN_LIST_POLL_MS,
    RUN_STATUSES,
} from '../runs/constants.ts';
import { formatTokens, runDatePresets } from '../runs/helpers/index.ts';
import { filterFromQuery, queryFromFilter, runStatusesOf } from '../runs/query.ts';

const { client } = useAppContext();
const translate = useTranslateSync();
const route = useRoute();
const router = useRouter();

const filter = shallowRef<RunListFilter>(filterFromQuery(route.query));

watch(() => route.query, (query) => {
    filter.value = filterFromQuery(query);
});

const {
    page,
    error,
    loading,
} = useRunList(client, filter);
const { agents } = useAgents(client);

// the cards count every agent, on one slower poller
const { counts } = useRunCounts(client, ['running', 'waiting']);
// failed and tokens over the last 24 h, from the newest runs
const { activity } = useRunActivity(client);
const inbox = inject(INBOX, undefined);
const oldest = computed(() => (inbox ? oldestWaiting(inbox.runs.value) : undefined));
const plus = computed(() => (activity.value.saturated ? '+' : ''));

const seconds = RUN_LIST_POLL_MS / 1000;
const entities = useTranslationsForNamespace(TranslatorTranslationNamespace.ENTITY, [{ key: TranslatorTranslationEntityKey.RUN }]);
const entity = useTranslationsForNamespace(TranslatorTranslationNamespace.ENTITY, [{ key: TranslatorTranslationEntityKey.AGENT, count: 1 }]);
const t = useTranslationsForNamespace(TranslatorTranslationNamespace.RUN, [
    { key: TranslatorTranslationRunKey.LEDE, data: { seconds } },
    { key: TranslatorTranslationRunKey.LEDE_OLDEST_FIRST, data: { seconds } },
    { key: TranslatorTranslationRunKey.RIGHT_NOW },
    { key: TranslatorTranslationRunKey.FOR_AN_APPROVAL },
    { key: TranslatorTranslationRunKey.NO_RUNS },
    { key: TranslatorTranslationRunKey.ALL_AGENTS },
    { key: TranslatorTranslationRunKey.LIST_NO_MATCH_TEXT },
    { key: TranslatorTranslationRunKey.LIST_EMPTY_TEXT },
]);
const agentTexts = useTranslationsForNamespace(TranslatorTranslationNamespace.AGENT, [
    { key: TranslatorTranslationAgentKey.RUNNING },
    { key: TranslatorTranslationAgentKey.WAITING },
    { key: TranslatorTranslationAgentKey.FAILED },
    { key: TranslatorTranslationAgentKey.TOKENS },
    { key: TranslatorTranslationAgentKey.RUNS_NO_MATCH_TITLE },
    { key: TranslatorTranslationAgentKey.RUNS_EMPTY },
]);
const common = useTranslationsForNamespace(TranslatorTranslationNamespace.COMMON, [
    { key: TranslatorTranslationCommonKey.POLLING, data: { seconds } },
]);
const fields = useTranslationsForNamespace(TranslatorTranslationNamespace.FIELD, [
    { key: TranslatorTranslationFieldKey.STATUS },
    { key: TranslatorTranslationFieldKey.STATUS_FILTER },
    { key: TranslatorTranslationFieldKey.CREATED_FROM },
    { key: TranslatorTranslationFieldKey.CREATED_UNTIL },
    { key: TranslatorTranslationFieldKey.CREATED_IN },
]);
const actions = useTranslationsForNamespace(TranslatorTranslationNamespace.ACTION, [{ key: TranslatorTranslationActionKey.CLEAR_FILTERS }]);
const runNamespace = TranslatorTranslationNamespace.RUN;
const agentNamespace = TranslatorTranslationNamespace.AGENT;
const presets = computed(() => runDatePresets(translate));

const agentOptions = computed(() => [
    { value: ALL_AGENTS, label: t.allAgents },
    ...agents.value.map((agent) => ({ value: agent.name, label: agent.name })),
]);

function update(next: Partial<RunListFilter>): void {
    void router.replace({
        query: queryFromFilter({
            ...filter.value,
            offset: 0,
            ...next,
        }),
    });
}

const agent = computed({
    get: () => filter.value.agent ?? ALL_AGENTS,
    set: (value: string) => update({ agent: value === ALL_AGENTS ? undefined : value }),
});

const range = computed({
    get: (): DateRangeValue => ({ from: filter.value.from, to: filter.value.to }),
    set: (value: DateRangeValue) => update({ from: value.from, to: value.to }),
});

const status = computed({
    get: () => filter.value.status ?? [],
    set: (value: unknown[]) => update({ status: runStatusesOf(value) }),
});

const sort = useRunSort(filter, update);

const filtered = computed(() => !!filter.value.agent || !!filter.value.status?.length || !!filter.value.from || !!filter.value.to);
</script>

<template>
    <PageHead
        :title="entities.run"
        :lede="filter.sort ? t.ledeOldestFirst : t.lede"
    >
        <span :class="['ch-live', { off: !!error }]">{{ common.polling }}</span>
    </PageHead>

    <div
        v-if="error?.status === 403"
        class="ch-card ch-notice"
    >
        <ITranslateT
            tag=""
            :path="`${runNamespace}.${TranslatorTranslationRunKey.LIST_FORBIDDEN}`"
        >
            <template #permission>
                <b class="ch-mono">chamvi_run_read</b>
            </template>
        </ITranslateT>
    </div>
    <template v-else>
        <div class="ch-stats">
            <VCStatCard
                class="ch-stat-run"
                :label="agentTexts.running"
                :value="counts.running"
                :subtitle="t.rightNow"
            />
            <VCStatCard
                class="ch-stat-wait"
                :label="agentTexts.waiting"
                :value="counts.waiting"
                :subtitle="oldest ? undefined : t.forAnApproval"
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
                class="ch-stat-fail"
                :label="agentTexts.failed"
                :value="`${activity.failed}${plus}`"
                :subtitle="failedSummary(activity, translate)"
            />
            <VCStatCard
                :label="agentTexts.tokens"
                :value="`${formatTokens(activity.tokens)}${plus}`"
                :subtitle="tokenShares(activity.runs) || t.noRuns"
            />
        </div>

        <div class="ch-toolbar">
            <VCFormGroup label-tag="span">
                <template #label>
                    <label for="runs-agent">{{ entity.agent }}</label>
                </template>
                <VCFormSelect
                    id="runs-agent"
                    v-model="agent"
                    :options="agentOptions"
                    :placeholder="t.allAgents"
                />
            </VCFormGroup>
            <div
                class="ch-field"
                style="min-width: 0; flex: 1"
            >
                <span class="ch-field-label">{{ fields.status }}</span>
                <div>
                    <VCFormCheckboxGroup
                        v-model="status"
                        segmented
                        role="group"
                        :aria-label="fields.statusFilter"
                    >
                        <VCFormCheckbox
                            v-for="value in RUN_STATUSES"
                            :key="value"
                            :value="value"
                            :label-content="value"
                            :data-status="value"
                        />
                    </VCFormCheckboxGroup>
                </div>
            </div>
            <div class="ch-field ch-date-range">
                <VCFormDateRange
                    v-model="range"
                    :presets="presets"
                    :from-label="fields.createdFrom"
                    :to-label="fields.createdUntil"
                    :presets-label="fields.createdIn"
                    :theme-class="{ label: 'ch-field-label' }"
                />
            </div>
        </div>

        <p
            v-if="error"
            class="ch-err-line"
            style="margin-bottom: 12px"
        >
            {{ error.code }} · {{ error.message }}
        </p>
        <RunsTable
            v-model:sort="sort"
            :page="page"
            :agents="agents"
            :loading="loading"
            @page="(offset) => update({ offset })"
        >
            <template #empty>
                <EmptyState
                    v-if="filtered"
                    variant="noResults"
                    icon="search"
                    :title="agentTexts.runsNoMatchTitle"
                    :text="t.listNoMatchText"
                    :action-label="actions.clearFilters"
                    @action="update({ agent: undefined, status: undefined, from: undefined, to: undefined })"
                />
                <EmptyState
                    v-else
                    icon="play"
                    :title="agentTexts.runsEmpty"
                    :text="t.listEmptyText"
                />
            </template>
        </RunsTable>
    </template>
</template>
