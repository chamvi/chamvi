<script setup lang="ts">
/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ITranslateT, useTranslationsForNamespace  } from '@ilingo/vue';
import {
    TranslatorTranslationEntityKey,
    TranslatorTranslationNamespace,
    TranslatorTranslationScheduleKey,
} from '@chamvi/i18n';
import { computed } from 'vue';
import EmptyState from '../components/empty-state/EmptyState.vue';
import PageHead from '../components/page-head/PageHead.vue';
import ScheduleCard from '../components/schedule-card/ScheduleCard.vue';
import { useAppContext } from '@chamvi/ui-kit';
import { useSchedules } from '../schedules/composables.ts';
import { groupByAgent } from '../schedules/helpers.ts';

const { client } = useAppContext();
const { schedules, error } = useSchedules(client);
const list = computed(() => groupByAgent(schedules.value).flatMap((group) => group.schedules));

const entities = useTranslationsForNamespace(TranslatorTranslationNamespace.ENTITY, [{ key: TranslatorTranslationEntityKey.SCHEDULE }]);
const t = useTranslationsForNamespace(TranslatorTranslationNamespace.SCHEDULE, [
    { key: TranslatorTranslationScheduleKey.LEDE },
    { key: TranslatorTranslationScheduleKey.COUNT, count: computed(() => list.value.length) },
    { key: TranslatorTranslationScheduleKey.EMPTY_TITLE },
    { key: TranslatorTranslationScheduleKey.EMPTY_TEXT },
]);
const scheduleNamespace = TranslatorTranslationNamespace.SCHEDULE;
</script>

<template>
    <PageHead
        :title="entities.schedule"
        :lede="t.lede"
    >
        <span
            v-if="!error"
            class="ch-live"
        >{{ t.count }}</span>
    </PageHead>

    <div
        v-if="error?.status === 403"
        class="ch-card ch-notice"
    >
        <ITranslateT
            tag=""
            :path="`${scheduleNamespace}.${TranslatorTranslationScheduleKey.FORBIDDEN}`"
        >
            <template #permission>
                <b class="ch-mono">chamvi_run_read</b>
            </template>
        </ITranslateT>
    </div>
    <div
        v-else-if="list.length === 0"
        class="ch-card"
    >
        <EmptyState
            icon="schedules"
            :title="t.emptyTitle"
            :text="t.emptyText"
        />
    </div>
    <div
        v-else
        class="ch-sched-cards"
    >
        <ScheduleCard
            v-for="schedule in list"
            :key="`${schedule.agent}:${schedule.channel}:${schedule.trigger}`"
            :schedule="schedule"
        />
    </div>
</template>
