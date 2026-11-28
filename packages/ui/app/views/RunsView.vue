<script setup lang="ts">
/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { RunStatusLiteral } from '@chamvi/core-kit';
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
import { useAppContext, useTranslate } from '@chamvi/ui-kit';
import { useRunActivity, useRunCounts, useRunList } from '../runs/composables.ts';
import {
    ALL_AGENTS,
    RUN_DATE_PRESETS,
    RUN_LIST_POLL_MS,
    RUN_STATUSES,
} from '../runs/constants.ts';
import { formatTokens } from '../runs/helpers/index.ts';
import { filterFromQuery, queryFromFilter } from '../runs/query.ts';

const { client } = useAppContext();
const translate = useTranslate();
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

const agentOptions = computed(() => [
    { value: ALL_AGENTS, label: 'all agents' },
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

function toggleStatus(status: RunStatusLiteral): void {
    const current = filter.value.status ?? [];

    update({ status: current.includes(status) ? current.filter((s) => s !== status) : [...current, status] });
}

const filtered = computed(() => !!filter.value.agent || !!filter.value.status?.length || !!filter.value.from || !!filter.value.to);
</script>

<template>
    <PageHead
        title="Runs"
        :lede="`Every run of every agent, newest first. Refreshes every ${RUN_LIST_POLL_MS / 1000} s.`"
    >
        <span :class="['ch-live', { off: !!error }]">polling · {{ RUN_LIST_POLL_MS / 1000 }} s</span>
    </PageHead>

    <div
        v-if="error?.status === 403"
        class="ch-card ch-notice"
    >
        Listing runs needs <b class="ch-mono">chamvi_run_read</b>. Ask for it, or open a run or an approval by its link.
    </div>
    <template v-else>
        <div class="ch-stats">
            <div class="ch-card ch-stat ch-stat-run">
                <small>Running</small><b>{{ counts.running ?? '—' }}</b><span>right now</span>
            </div>
            <div class="ch-card ch-stat ch-stat-wait">
                <small>Waiting</small><b>{{ counts.waiting ?? '—' }}</b>
                <span v-if="oldest">oldest asked <VCTimeago :datetime="oldest.updatedAt" /></span>
                <span v-else>for an approval</span>
            </div>
            <div class="ch-card ch-stat ch-stat-fail">
                <small>Failed · 24 h</small><b>{{ activity.failed }}{{ plus }}</b>
                <span>{{ failedSummary(activity, translate) }}</span>
            </div>
            <div class="ch-card ch-stat">
                <small>Tokens · 24 h</small><b>{{ formatTokens(activity.tokens) }}{{ plus }}</b>
                <span>{{ tokenShares(activity.runs) || 'no runs' }}</span>
            </div>
        </div>

        <div class="ch-toolbar">
            <VCFormGroup label-tag="span">
                <template #label>
                    <label for="runs-agent">Agent</label>
                </template>
                <VCFormSelect
                    id="runs-agent"
                    v-model="agent"
                    :options="agentOptions"
                    placeholder="all agents"
                />
            </VCFormGroup>
            <div
                class="ch-field"
                style="min-width: 0; flex: 1"
            >
                <span class="ch-field-label">Status</span>
                <div>
                    <div
                        class="ch-seg"
                        role="group"
                        aria-label="Status filter"
                    >
                        <button
                            v-for="status in RUN_STATUSES"
                            :key="status"
                            type="button"
                            :data-status="status"
                            :aria-pressed="(filter.status ?? []).includes(status)"
                            @click="toggleStatus(status)"
                        >
                            {{ status }}
                        </button>
                    </div>
                </div>
            </div>
            <div class="ch-field ch-date-range">
                <VCFormDateRange
                    v-model="range"
                    :presets="RUN_DATE_PRESETS"
                    from-label="Created from"
                    to-label="Created until"
                    presets-label="Created in"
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
                    title="No runs match these filters"
                    text="Widen the status or date filter, or pick all agents."
                    action-label="Clear filters"
                    @action="update({ agent: undefined, status: undefined, from: undefined, to: undefined })"
                />
                <EmptyState
                    v-else
                    icon="play"
                    title="No runs yet"
                    text="Runs appear here once a trigger starts one."
                />
            </template>
        </RunsTable>
    </template>
</template>
