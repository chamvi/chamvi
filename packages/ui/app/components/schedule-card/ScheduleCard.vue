<script setup lang="ts">
/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ITranslateT, useTranslateSync, useTranslationsForNamespace  } from '@ilingo/vue';
import { TranslatorTranslationNamespace, TranslatorTranslationScheduleKey } from '@chamvi/i18n';
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import type { RunWire, ScheduleWire } from '@chamvi/http-kit';
import { RouteName } from '../../router/constants.ts';
import { describeCron, formatFireTime } from '../../schedules/helpers.ts';
import ExpiryCountdown from '../expiry-countdown/ExpiryCountdown.vue';
import { StatusChip } from '@chamvi/ui-kit';

const props = defineProps<{
    schedule: ScheduleWire;
    /** The trigger's newest run: `null` when none is among the runs read, `undefined` to leave the line out. */
    last?: RunWire | null;
}>();

const translate = useTranslateSync();
const t = useTranslationsForNamespace(TranslatorTranslationNamespace.SCHEDULE, [
    { key: TranslatorTranslationScheduleKey.SERVER_TIME_ZONE },
    { key: TranslatorTranslationScheduleKey.NEXT_FIRE },
    { key: TranslatorTranslationScheduleKey.NO_RECENT_RUN },
]);
const scheduleNamespace = TranslatorTranslationNamespace.SCHEDULE;

const reading = computed(() => {
    const zone = props.schedule.timezone ?? t.serverTimeZone;
    const text = describeCron(props.schedule.expression, translate);

    return text ? `${text} · ${zone}` : zone;
});
</script>

<template>
    <div
        class="ch-card ch-sched"
        data-testid="schedule"
    >
        <div class="ch-sched-top">
            <b><RouterLink
                :to="{ name: RouteName.AGENT, params: { name: schedule.agent } }"
                data-testid="agent-link"
            >{{ schedule.agent }}</RouterLink></b>
            <span>{{ schedule.trigger }}</span>
        </div>
        <div class="ch-sched-expr">
            <span class="ch-cron">{{ schedule.expression }}</span>
            <span>{{ reading }}</span>
        </div>
        <div class="ch-sched-next">
            <span class="ch-field-label">{{ t.nextFire }}</span>
            <ExpiryCountdown
                :until="schedule.nextAt"
                :soon-ms="0"
            />
            <span>{{ formatFireTime(schedule.nextAt, schedule.timezone) }}</span>
        </div>
        <div class="ch-sched-foot">
            <span><ITranslateT
                tag=""
                :path="`${scheduleNamespace}.${TranslatorTranslationScheduleKey.OVERLAP}`"
            >
                <template #mode>
                    <b>{{ schedule.overlap }}</b>
                </template>
            </ITranslateT></span>
            <span v-if="last"><ITranslateT
                tag=""
                :path="`${scheduleNamespace}.${TranslatorTranslationScheduleKey.LAST}`"
            >
                <template #status>
                    <StatusChip :status="last.status" />
                </template>
                <template #time>
                    <VCTimeago :datetime="last.createdAt" />
                </template>
            </ITranslateT></span>
            <span v-else-if="last === null">{{ t.noRecentRun }}</span>
        </div>
    </div>
</template>
