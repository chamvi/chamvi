<script setup lang="ts">
/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ITranslateT, useTranslateSync, useTranslationsForNamespace  } from '@ilingo/vue';
import {
    TranslatorTranslationEntityKey,
    TranslatorTranslationFieldKey,
    TranslatorTranslationNamespace,
    TranslatorTranslationRunKey,
} from '@chamvi/i18n';
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import type { RunPage, RunWire } from '@chamvi/http-kit';
import { StatusChip } from '@chamvi/ui-kit';
import { RouteName } from '../../router/constants.ts';
import { childRole, shortId } from '../../runs/helpers/index.ts';

const props = defineProps<{ page: RunPage | undefined; forbidden: boolean }>();

const rows = computed(() => props.page?.data ?? []);
const translate = useTranslateSync();
const t = useTranslationsForNamespace(TranslatorTranslationNamespace.RUN, [{ key: TranslatorTranslationRunKey.CHILDREN }]);
const runNamespace = TranslatorTranslationNamespace.RUN;
const columns = computed(() => [
    {
        key: 'id',
        label: translate({
            namespace: TranslatorTranslationNamespace.ENTITY,
            key: TranslatorTranslationEntityKey.RUN,
            count: 1,
        }),
    },
    {
        key: 'agent',
        label: translate({
            namespace: TranslatorTranslationNamespace.ENTITY,
            key: TranslatorTranslationEntityKey.AGENT,
            count: 1,
        }),
    },
    { key: 'role', label: translate({ namespace: TranslatorTranslationNamespace.RUN, key: TranslatorTranslationRunKey.COLUMN_ROLE }) },
    { key: 'status', label: translate({ namespace: TranslatorTranslationNamespace.FIELD, key: TranslatorTranslationFieldKey.STATUS }) },
]);
const childRow = (value: unknown) => value as RunWire;
</script>

<template>
    <template v-if="forbidden || rows.length > 0">
        <div class="ch-section-head">
            <h2 class="ch-display">
                {{ t.children }}
            </h2>
            <span v-if="page">{{ page.meta.total }}</span>
        </div>
        <div
            v-if="forbidden"
            class="ch-card ch-notice"
            style="margin-bottom: 26px"
            data-testid="children-forbidden"
        >
            <ITranslateT
                tag=""
                :path="`${runNamespace}.${TranslatorTranslationRunKey.CHILDREN_FORBIDDEN}`"
            >
                <template #permission>
                    <b class="ch-mono">chamvi_run_read</b>
                </template>
            </ITranslateT>
        </div>
        <div
            v-else
            class="ch-card ch-table-card"
            style="margin-bottom: 26px"
        >
            <div class="ch-table-wrap">
                <VCTable
                    class="ch-t ch-stack"
                    :columns="columns"
                    :data="rows"
                    data-testid="children"
                >
                    <template #cell-id="{ row: value }">
                        <RouterLink
                            class="ch-id"
                            :to="{ name: RouteName.RUN, params: { id: childRow(value).id } }"
                            data-testid="child-link"
                        >
                            {{ shortId(childRow(value).id) }}
                        </RouterLink>
                    </template>
                    <template #cell-agent="{ row: value }">
                        <RouterLink :to="{ name: RouteName.AGENT, params: { name: childRow(value).agent } }">
                            {{ childRow(value).agent }}
                        </RouterLink>
                    </template>
                    <template #cell-role="{ row: value }">
                        <span class="ch-mono">{{ childRole(childRow(value)) }}</span>
                    </template>
                    <template #cell-status="{ row: value }">
                        <StatusChip :status="childRow(value).status" />
                    </template>
                </VCTable>
            </div>
        </div>
    </template>
</template>
