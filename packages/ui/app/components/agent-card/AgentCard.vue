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
    TranslatorTranslationAgentKey,
    TranslatorTranslationCommonKey,
    TranslatorTranslationNamespace,
    TranslatorTranslationStateKey,
} from '@chamvi/i18n';
import { computed } from 'vue';
import { ACTIVITY_LIMIT } from '../../agents/constants.ts';
import { formatBudgetTime } from '../../agents/helpers/index.ts';
import type { AgentRollup, ChannelChip as Chip } from '../../agents/types.ts';
import type { AgentWire } from '@chamvi/http-kit';
import type { DescriptionListItem } from '@vuecs/elements';
import { RouteName } from '../../router/constants.ts';
import { remoteLabel, shortId } from '../../runs/helpers/index.ts';
import ActivityStrip from '../activity-strip/ActivityStrip.vue';
import ChannelChip from '../channel-chip/ChannelChip.vue';
import ExpiryCountdown from '../expiry-countdown/ExpiryCountdown.vue';
import { NavIcon, StatusChip } from '@chamvi/ui-kit';

const props = defineProps<{
    agent: AgentWire;
    chips: Chip[];
    rollup?: AgentRollup;
    /** Set when the principal may not read the agent's runs: shown instead of the rollup. */
    hidden?: string;
}>();

const translate = useTranslateSync();
const t = useTranslationsForNamespace(TranslatorTranslationNamespace.AGENT, [
    { key: TranslatorTranslationAgentKey.PRIVATE },
    { key: TranslatorTranslationAgentKey.RUNNING },
    { key: TranslatorTranslationAgentKey.WAITING },
    { key: TranslatorTranslationAgentKey.NEXT_CRON },
    { key: TranslatorTranslationAgentKey.LAST_BEYOND, data: { count: ACTIVITY_LIMIT } },
    { key: TranslatorTranslationAgentKey.NO_RUNS },
    { key: TranslatorTranslationAgentKey.START_FROM_PAGE },
    { key: TranslatorTranslationAgentKey.FACT_MODEL },
    { key: TranslatorTranslationAgentKey.BUDGET },
    { key: TranslatorTranslationAgentKey.NO_COLLECTIONS },
]);
const common = useTranslationsForNamespace(TranslatorTranslationNamespace.COMMON, [{ key: TranslatorTranslationCommonKey.LAST_RUN }]);
const state = useTranslationsForNamespace(TranslatorTranslationNamespace.STATE, [{ key: TranslatorTranslationStateKey.TITLE }]);

const agentNamespace = TranslatorTranslationNamespace.AGENT;
const agentText = (key: TranslatorTranslationAgentKey, data: Record<string, unknown>) => translate({
    namespace: TranslatorTranslationNamespace.AGENT,
    key,
    data,
});
const budget = computed(() => agentText(TranslatorTranslationAgentKey.BUDGET_SUMMARY, {
    steps: props.agent.budget.maxSteps ?? '—',
    timeout: formatBudgetTime(props.agent.budget.timeoutMs, translate),
}));
const foot = computed((): DescriptionListItem[] => [
    {
        key: 'model',
        label: t.factModel,
        value: props.agent.model?.ref,
        hidden: !props.agent.model,
    },
    {
        key: 'budget',
        label: t.budget,
        value: budget.value,
    },
    { key: 'state', label: state.title },
]);
/* the compact rows of the card's foot (`.ch-agent-foot`, @chamvi/ui-kit-theme), not a page head's facts */
const FOOT_CLASSES = {
    root: 'ch-agent-foot',
    item: '',
    term: '',
    description: '',
};
</script>

<template>
    <article
        class="ch-card ch-agent-card"
        data-testid="agent-card"
        :data-agent="agent.name"
    >
        <div class="ch-agent-top">
            <h2 class="ch-display">
                <!-- the one link of the card, stretched over it (::after); the last-run link sits above -->
                <RouterLink
                    class="ch-card-link"
                    :to="{ name: RouteName.AGENT, params: { name: agent.name } }"
                >
                    {{ agent.name }}
                </RouterLink>
            </h2>
            <span
                v-if="agent.private"
                class="ch-tag"
                data-testid="agent-private"
                :title="agentText(TranslatorTranslationAgentKey.PRIVATE_TITLE, { permission: Permission.AGENT_READ, name: agent.name })"
            ><NavIcon name="lock" />{{ t.private }}</span>
            <span
                v-if="agent.remote"
                class="ch-tag"
                data-testid="agent-remote"
                :title="agentText(TranslatorTranslationAgentKey.REMOTE_TITLE, { peer: agent.remote.peer, agent: agent.remote.agent })"
            >{{ agentText(TranslatorTranslationAgentKey.REMOTE, { target: remoteLabel(agent.remote) }) }}</span>
            <NavIcon name="go" />
        </div>
        <div class="ch-trigs">
            <ChannelChip
                v-for="chip in chips"
                :key="`${chip.channel}:${chip.id}`"
                :chip="chip"
            />
        </div>
        <p
            v-if="hidden"
            class="ch-hidden-runs"
            data-testid="agent-runs-hidden"
        >
            <NavIcon name="lock" />{{ hidden }}
        </p>
        <template v-else-if="rollup">
            <div class="ch-nums">
                <div :class="['ch-n-run', { zero: !rollup.running }]">
                    <small>{{ t.running }}</small><b>{{ rollup.running }}</b>
                </div>
                <div :class="['ch-n-wait', { zero: !rollup.waiting }]">
                    <small>{{ t.waiting }}</small><b>{{ rollup.waiting }}</b>
                </div>
                <div :class="{ zero: !rollup.nextFire }">
                    <small>{{ t.nextCron }}</small>
                    <ExpiryCountdown
                        v-if="rollup.nextFire"
                        :until="rollup.nextFire.nextAt"
                        :soon-ms="0"
                    />
                    <b
                        v-else
                        class="ch-mono"
                    >—</b>
                </div>
            </div>
            <ActivityStrip :activity="rollup.activity" />
            <div class="ch-last">
                <span class="ch-field-label">{{ common.lastRun }}</span>
                <div
                    v-if="rollup.last"
                    class="ch-last-row"
                >
                    <StatusChip :status="rollup.last.status" />
                    <RouterLink
                        class="ch-id"
                        :to="{ name: RouteName.RUN, params: { id: rollup.last.id } }"
                    >
                        {{ shortId(rollup.last.id) }}
                    </RouterLink>
                    <span class="ch-when"><VCTimeago :datetime="rollup.last.createdAt" /></span>
                </div>
                <p v-else-if="rollup.lastBeyond">
                    {{ t.lastBeyond }}
                </p>
                <p v-else-if="chips.some((c) => c.channel === 'http')">
                    <ITranslateT
                        tag=""
                        :path="`${agentNamespace}.${TranslatorTranslationAgentKey.NO_RUNS_STARTABLE}`"
                    >
                        <template #start>
                            {{ t.startFromPage }}
                        </template>
                    </ITranslateT>
                </p>
                <p v-else>
                    {{ t.noRuns }}
                </p>
            </div>
        </template>
        <VCDescriptionList
            :items="foot"
            :theme-class="FOOT_CLASSES"
        >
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
                    class="none"
                >{{ t.noCollections }}</span>
            </template>
        </VCDescriptionList>
    </article>
</template>
