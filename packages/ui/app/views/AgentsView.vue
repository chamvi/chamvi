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
    TranslatorTranslationEntityKey,
    TranslatorTranslationNamespace,
} from '@chamvi/i18n';
import { computed, ref } from 'vue';
import { useAgentRollups } from '../agents/composables.ts';
import { channelChips, hiddenRunsNotice, matchesName } from '../agents/helpers/index.ts';
import AgentCard from '../components/agent-card/AgentCard.vue';
import EmptyState from '../components/empty-state/EmptyState.vue';
import PageHead from '../components/page-head/PageHead.vue';
import { useAppContext } from '@chamvi/ui-kit';

const { client, session } = useAppContext();
const {
    agents,
    issues,
    schedules,
    rollups,
    error,
    loaded,
} = useAgentRollups(client);

const translate = useTranslateSync();
const query = ref('');
const shown = computed(() => agents.value.filter((agent) => matchesName(agent, query.value)));
// a private agent's card says why its runs are missing
const hidden = computed(() => Object.fromEntries(agents.value.map((agent) => [agent.name, hiddenRunsNotice(agent, session.allowed, translate)])));

const entities = useTranslationsForNamespace(TranslatorTranslationNamespace.ENTITY, [{ key: TranslatorTranslationEntityKey.AGENT }]);
const t = useTranslationsForNamespace(TranslatorTranslationNamespace.AGENT, [
    { key: TranslatorTranslationAgentKey.LEDE },
    { key: TranslatorTranslationAgentKey.COUNT, count: computed(() => agents.value.length) },
    { key: TranslatorTranslationAgentKey.ISSUES, count: computed(() => issues.value.length) },
    { key: TranslatorTranslationAgentKey.FILTER_LABEL },
    { key: TranslatorTranslationAgentKey.FILTER_PLACEHOLDER },
    { key: TranslatorTranslationAgentKey.NO_MATCH_TITLE },
    { key: TranslatorTranslationAgentKey.NO_MATCH_TEXT, data: { query: computed(() => query.value.trim()) } },
    { key: TranslatorTranslationAgentKey.EMPTY_TITLE },
    { key: TranslatorTranslationAgentKey.EMPTY_TEXT },
]);
const actions = useTranslationsForNamespace(TranslatorTranslationNamespace.ACTION, [{ key: TranslatorTranslationActionKey.CLEAR_FILTER }]);
const agentNamespace = TranslatorTranslationNamespace.AGENT;
</script>

<template>
    <PageHead
        :title="entities.agent"
        :lede="t.lede"
    >
        <span
            v-if="loaded && !error"
            class="ch-live"
        >{{ t.count }}</span>
    </PageHead>

    <div
        v-if="error?.status === 403"
        class="ch-card ch-notice"
    >
        <ITranslateT
            tag=""
            :path="`${agentNamespace}.${TranslatorTranslationAgentKey.LIST_FORBIDDEN}`"
        >
            <template #permission>
                <b class="ch-mono">chamvi_run_read</b>
            </template>
        </ITranslateT>
    </div>
    <template v-else>
        <p
            v-if="error"
            class="ch-err-line"
            style="margin-bottom: 14px"
        >
            {{ error.code }} · {{ error.message }}
        </p>
        <div
            v-if="issues.length > 0"
            class="ch-card ch-notice ch-load-issues"
            role="status"
            data-testid="agent-issues"
        >
            <p>{{ t.issues }}</p>
            <p
                v-for="issue in issues"
                :key="issue.agent"
            >
                <code class="ch-mono">{{ issue.agent }}</code> {{ issue.message }}
            </p>
        </div>
        <div class="ch-toolbar">
            <VCFormGroup
                label-tag="span"
                style="width: 260px; max-width: 100%"
            >
                <template #label>
                    <label for="agent-filter">{{ t.filterLabel }}</label>
                </template>
                <VCFormInput
                    id="agent-filter"
                    v-model="query"
                    class="ch-mono"
                    type="search"
                    :placeholder="t.filterPlaceholder"
                    autocomplete="off"
                    name="agent-filter"
                />
            </VCFormGroup>
        </div>
        <div
            v-if="shown.length > 0"
            class="ch-agent-cards"
        >
            <AgentCard
                v-for="agent in shown"
                :key="agent.name"
                :agent="agent"
                :chips="channelChips(agent, schedules)"
                :rollup="rollups[agent.name]"
                :hidden="hidden[agent.name]"
            />
        </div>
        <div
            v-else-if="loaded && agents.length > 0"
            class="ch-card"
        >
            <EmptyState
                variant="noResults"
                icon="search"
                :title="t.noMatchTitle"
                :text="t.noMatchText"
                :action-label="actions.clearFilter"
                @action="query = ''"
            />
        </div>
        <div
            v-else-if="loaded && !error"
            class="ch-card"
        >
            <EmptyState
                icon="agents"
                :title="t.emptyTitle"
                :text="t.emptyText"
            />
        </div>
    </template>
</template>
