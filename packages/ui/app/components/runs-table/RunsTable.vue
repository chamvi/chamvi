<script setup lang="ts">
/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { useTranslateSync } from '@ilingo/vue';
import {
    TranslatorTranslationEntityKey,
    TranslatorTranslationFieldKey,
    TranslatorTranslationNamespace,
    TranslatorTranslationRunKey,
} from '@chamvi/i18n';
import type { TableSortState } from '@vuecs/table';
import { computed } from 'vue';
import { RouterLink, useRouter } from 'vue-router';
import type { AgentWire, RunPage, RunWire } from '@chamvi/http-kit';
import { RouteName } from '../../router/constants.ts';
import { RUN_LIST_PAGE_SIZE } from '../../runs/constants.ts';
import { formatInOut, formatTokens, shortId } from '../../runs/helpers/index.ts';
import { NavIcon, StatusChip } from '@chamvi/ui-kit';

const props = defineProps<{
    page?: RunPage;
    agents: readonly AgentWire[];
    loading?: boolean;
    /** The agent the table is scoped to: the trigger column replaces the agent column. */
    scoped?: string;
}>();

const emit = defineEmits<{ page: [offset: number] }>();

/** The order the runs came in (the API sorts, the table never does). */
const sort = defineModel<TableSortState>('sort');

defineSlots<{ empty?: () => unknown }>();

const router = useRouter();
const translate = useTranslateSync();
const runText = (key: TranslatorTranslationRunKey, data?: Record<string, unknown>) => translate({
    namespace: TranslatorTranslationNamespace.RUN,
    key,
    ...(data ? { data } : {}),
});

const columns = computed(() => [
    {
        key: 'id',
        label: translate({
            namespace: TranslatorTranslationNamespace.ENTITY,
            key: TranslatorTranslationEntityKey.RUN,
            count: 1,
        }),
    },
    props.scoped ?
        { key: 'trigger', label: runText(TranslatorTranslationRunKey.COLUMN_TRIGGER) } :
        { key: 'agent', label: runText(TranslatorTranslationRunKey.COLUMN_AGENT_TRIGGER) },
    { key: 'status', label: translate({ namespace: TranslatorTranslationNamespace.FIELD, key: TranslatorTranslationFieldKey.STATUS }) },
    { key: 'usage', label: runText(TranslatorTranslationRunKey.COLUMN_USAGE) },
    {
        key: 'createdAt',
        label: runText(TranslatorTranslationRunKey.COLUMN_STARTED),
        sortable: true,
    },
    { key: 'go', label: '' },
]);

function maxTokensOf(run: RunWire): number | undefined {
    return props.agents.find((a) => a.name === run.agent)?.budget.maxTokens;
}

function tokens(run: RunWire): number {
    return run.usage.inputTokens + run.usage.outputTokens;
}


function ratio(run: RunWire): number {
    const max = maxTokensOf(run);

    return max ? Math.min(100, Math.round(tokens(run) / max * 100)) : 0;
}

function by(run: RunWire): string {
    const { invoker, channel } = run.trigger;

    return invoker ?
        runText(TranslatorTranslationRunKey.BY_VIA, { name: invoker.name ?? invoker.id, channel }) :
        runText(TranslatorTranslationRunKey.VIA, { channel });
}

function open(run: RunWire): void {
    void router.push({ name: RouteName.RUN, params: { id: run.id } });
}

/** The page past the last one of a list that shrank: the pager asks for the last page (`clamp-page`), nothing matches in none. */
const stranded = computed(() => !!props.page && props.page.data.length === 0 && props.page.meta.total > 0);

const range = computed(() => {
    const meta = props.page?.meta;

    if (!meta || meta.total === 0) {
        return runText(TranslatorTranslationRunKey.RANGE_NONE);
    }

    return runText(TranslatorTranslationRunKey.RANGE, {
        from: meta.offset + 1,
        to: Math.min(meta.offset + meta.limit, meta.total),
        total: meta.total,
    });
});

const row = (value: unknown) => value as RunWire;

/* the mockup's quiet mono pager (`.ch-pager .vc-pagination`, @chamvi/ui-kit-theme), not the theme's filled buttons */
const PAGER_CLASSES = {
    root: 'vc-pagination',
    item: 'vc-pagination-item',
    link: 'vc-pagination-link',
    linkActive: '',
    ellipsis: 'vc-pagination-ellipsis',
};
const PAGER_VARIANT = { variant: 'plain', size: 'plain' };
/* a landmark of its own: a <nav> named by the label, its pages spans (an <li> needs a list) */
const pagerLabel = computed(() => runText(TranslatorTranslationRunKey.PAGES));
</script>

<template>
    <div class="ch-card ch-table-card">
        <div
            v-if="page && page.data.length === 0 && !stranded"
            data-testid="runs-empty"
        >
            <slot name="empty" />
        </div>
        <div
            v-else
            class="ch-table-wrap"
        >
            <VCTable
                v-model:sort="sort"
                class="ch-t ch-stack"
                :columns="columns"
                :data="page?.data ?? []"
                :busy="stranded || (loading && !page)"
                row-clickable
                must-sort
                data-testid="runs"
                @row-click="(value: RunWire) => open(value)"
            >
                <template #cell-id="{ row: value }">
                    <span class="ch-id">{{ shortId(row(value).id) }}</span>
                    <div class="ch-sub ch-mono">
                        {{ row(value).concurrencyKey ?? '—' }}
                    </div>
                </template>
                <template #cell-agent="{ row: value }">
                    <RouterLink
                        :to="{ name: RouteName.AGENT, params: { name: row(value).agent } }"
                        data-testid="agent-link"
                        @click.stop
                    >
                        {{ row(value).agent }}
                    </RouterLink>
                    <div class="ch-sub">
                        {{ row(value).trigger.trigger }}
                    </div>
                </template>
                <template #cell-trigger="{ row: value }">
                    <span
                        class="ch-mono"
                        style="font-size: 12.5px"
                    >{{ row(value).trigger.trigger }}</span>
                    <div class="ch-sub">
                        {{ by(row(value)) }}
                    </div>
                </template>
                <template #cell-status="{ row: value }">
                    <StatusChip :status="row(value).status" />
                </template>
                <template #cell-usage="{ row: value }">
                    <div class="ch-usage">
                        <div class="ch-usage-top">
                            <span class="ch-muted">{{ formatInOut(row(value).usage, translate) }}</span>
                            <span>{{ runText(TranslatorTranslationRunKey.TOKENS_SHORT, { tokens: formatTokens(tokens(row(value))) }) }}</span>
                        </div>
                        <div :class="['ch-bar', `ch-u-${row(value).status}`]">
                            <i :style="{ width: `${ratio(row(value))}%` }" />
                        </div>
                    </div>
                </template>
                <template #cell-createdAt="{ row: value }">
                    <span class="ch-when"><VCTimeago :datetime="row(value).createdAt" /></span>
                </template>
                <template #cell-go>
                    <span
                        class="ch-go"
                        aria-hidden="true"
                    ><NavIcon name="go" /></span>
                </template>
            </VCTable>
        </div>
        <div
            v-if="page && (page.data.length > 0 || stranded)"
            class="ch-pager"
        >
            <span class="ch-tnum">{{ stranded ? '' : range }}</span>
            <!-- no `busy` while a poll loads: it disables the links, so one with the focus would lose it every few seconds -->
            <VCPagination
                v-if="page.meta.total > RUN_LIST_PAGE_SIZE || stranded"
                as="nav"
                item-as="span"
                :label="pagerLabel"
                :total="page.meta.total"
                :limit="page.meta.limit"
                :offset="page.meta.offset"
                clamp-page
                :theme-class="PAGER_CLASSES"
                :theme-variant="PAGER_VARIANT"
                @load="(meta: { offset: number }) => emit('page', meta.offset)"
            />
        </div>
    </div>
</template>
