<script setup lang="ts">
/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { useTranslateSync, useTranslationsForNamespace } from '@ilingo/vue';
import type { RunStatusLiteral } from '@chamvi/core-kit';
import {
    TranslatorTranslationActionKey,
    TranslatorTranslationAgentKey,
    TranslatorTranslationFieldKey,
    TranslatorTranslationNamespace,
} from '@chamvi/i18n';
import type { DateRangeValue } from '@vuecs/forms';
import { computed, shallowRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import type { AgentWire } from '@chamvi/http-kit';
import type { RunListFilter } from '../../runs/types.ts';
import { useAppContext } from '@chamvi/ui-kit';
import { useRunList } from '../../runs/composables.ts';
import { RUN_STATUSES } from '../../runs/constants.ts';
import { runDatePresets } from '../../runs/helpers/index.ts';
import { filterFromQuery, queryFromFilter } from '../../runs/query.ts';
import EmptyState from '../empty-state/EmptyState.vue';
import RunsTable from '../runs-table/RunsTable.vue';

const props = defineProps<{ agent: AgentWire }>();

const { client } = useAppContext();
const route = useRoute();
const router = useRouter();

// the status and date filters and the page live in the query, next to ?tab=runs
const read = (): RunListFilter => ({ ...filterFromQuery(route.query), agent: props.agent.name });
const filter = shallowRef<RunListFilter>(read());

watch(() => [route.query, props.agent.name], () => {
    filter.value = read();
});

const { page, loading } = useRunList(client, filter);

function update(next: Partial<RunListFilter>): void {
    const query = queryFromFilter({
        ...filter.value,
        agent: undefined,
        offset: 0,
        ...next,
    });

    void router.replace({ query: { ...query, tab: 'runs' } });
}

const range = computed({
    get: (): DateRangeValue => ({ from: filter.value.from, to: filter.value.to }),
    set: (value: DateRangeValue) => update({ from: value.from, to: value.to }),
});

function toggleStatus(status: RunStatusLiteral): void {
    const current = filter.value.status ?? [];

    update({ status: current.includes(status) ? current.filter((s) => s !== status) : [...current, status] });
}

const translate = useTranslateSync();
const presets = computed(() => runDatePresets(translate));
const t = useTranslationsForNamespace(TranslatorTranslationNamespace.AGENT, [
    { key: TranslatorTranslationAgentKey.RUNS_NO_MATCH_TITLE },
    { key: TranslatorTranslationAgentKey.RUNS_EMPTY },
]);
const fields = useTranslationsForNamespace(TranslatorTranslationNamespace.FIELD, [
    { key: TranslatorTranslationFieldKey.STATUS },
    { key: TranslatorTranslationFieldKey.STATUS_FILTER },
    { key: TranslatorTranslationFieldKey.CREATED_FROM },
    { key: TranslatorTranslationFieldKey.CREATED_UNTIL },
    { key: TranslatorTranslationFieldKey.CREATED_IN },
]);
const actions = useTranslationsForNamespace(TranslatorTranslationNamespace.ACTION, [{ key: TranslatorTranslationActionKey.CLEAR_FILTERS }]);
const agentText = (key: TranslatorTranslationAgentKey) => translate({
    namespace: TranslatorTranslationNamespace.AGENT,
    key,
    data: { name: props.agent.name },
});

const filtered = computed(() => !!filter.value.status?.length || !!filter.value.from || !!filter.value.to);
</script>

<template>
    <div class="ch-toolbar">
        <div
            class="ch-field"
            style="min-width: 0; flex: 1"
        >
            <span class="ch-field-label">{{ fields.status }}</span>
            <div>
                <div
                    class="ch-seg"
                    role="group"
                    :aria-label="fields.statusFilter"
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
                :presets="presets"
                :from-label="fields.createdFrom"
                :to-label="fields.createdUntil"
                :presets-label="fields.createdIn"
                :theme-class="{ label: 'ch-field-label' }"
            />
        </div>
    </div>
    <RunsTable
        :page="page"
        :agents="[agent]"
        :loading="loading"
        :scoped="agent.name"
        @page="(offset) => update({ offset })"
    >
        <template #empty>
            <EmptyState
                v-if="filtered"
                variant="noResults"
                icon="search"
                :title="t.runsNoMatchTitle"
                :text="agentText(TranslatorTranslationAgentKey.RUNS_NO_MATCH_TEXT)"
                :action-label="actions.clearFilters"
                @action="update({ status: undefined, from: undefined, to: undefined })"
            />
            <EmptyState
                v-else
                icon="play"
                :title="t.runsEmpty"
                :text="agentText(TranslatorTranslationAgentKey.RUNS_EMPTY_TEXT)"
            />
        </template>
    </RunsTable>
</template>
