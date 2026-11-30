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
    TranslatorTranslationComponentKey,
    TranslatorTranslationEntityKey,
    TranslatorTranslationFieldKey,
    TranslatorTranslationNamespace,
} from '@chamvi/i18n';
import { useAppContext } from '@chamvi/ui-kit';
import type { ComponentWire } from '@chamvi/http-kit';
import EmptyState from '../components/empty-state/EmptyState.vue';
import PageHead from '../components/page-head/PageHead.vue';
import { useComponents } from '../component-status/composables.ts';
import { COMPONENT_STATE_LABELS, COMPONENT_TIME_COLUMNS } from '../component-status/constants.ts';
import {
    absoluteTime,
    componentState,
    componentSummary,
    startsChannels,
} from '../component-status/helpers.ts';
import type { ComponentTimeKey } from '../component-status/types.ts';
import { computed } from 'vue';

const { client } = useAppContext();
const {
    components,
    error,
    loaded,
} = useComponents(client);

const translate = useTranslateSync();
// the page title reads the plural, the first column's head the singular (a batch lists a key once)
const title = useTranslationsForNamespace(TranslatorTranslationNamespace.ENTITY, [{ key: TranslatorTranslationEntityKey.COMPONENT }]);
const column = useTranslationsForNamespace(TranslatorTranslationNamespace.ENTITY, [{ key: TranslatorTranslationEntityKey.COMPONENT, count: 1 }]);
const fields = useTranslationsForNamespace(TranslatorTranslationNamespace.FIELD, [{ key: TranslatorTranslationFieldKey.STATUS }]);
const t = useTranslationsForNamespace(TranslatorTranslationNamespace.COMPONENT, [
    { key: TranslatorTranslationComponentKey.LEDE },
    { key: TranslatorTranslationComponentKey.EMPTY_TITLE },
    { key: TranslatorTranslationComponentKey.EMPTY_TEXT },
]);
const componentNamespace = TranslatorTranslationNamespace.COMPONENT;
const columns = computed(() => COMPONENT_TIME_COLUMNS.map((column) => ({ key: column.key, label: translate(column.label) })));

// the red mark goes on the last error only while it is why the component reads failing
const failMark = (component: ComponentWire, key: ComponentTimeKey) => key === 'lastErrorAt' &&
    componentState(component).tone === 'failed';
</script>

<template>
    <PageHead
        :title="title.component"
        :lede="t.lede"
    >
        <span
            v-if="loaded && !error"
            class="ch-live"
            data-testid="components-count"
        >{{ componentSummary(components, translate) }}</span>
    </PageHead>

    <div
        v-if="error?.status === 403"
        class="ch-card ch-notice"
        data-testid="components-forbidden"
    >
        <ITranslateT
            tag=""
            :path="`${componentNamespace}.${TranslatorTranslationComponentKey.FORBIDDEN}`"
        >
            <template #permission>
                <b class="ch-mono">{{ Permission.COMPONENT_READ }}</b>
            </template>
        </ITranslateT>
    </div>
    <div
        v-else-if="error"
        class="ch-card ch-notice"
        data-testid="components-error"
    >
        {{ error.code }} · {{ error.message }}
    </div>
    <div
        v-else-if="loaded && components.length === 0"
        class="ch-card"
    >
        <EmptyState
            icon="components"
            :title="t.emptyTitle"
            :text="t.emptyText"
        />
    </div>
    <div
        v-else-if="components.length > 0"
        class="ch-card ch-table-card"
    >
        <div class="ch-table-wrap">
            <table
                class="ch-t ch-stack"
                data-testid="components"
            >
                <thead>
                    <tr>
                        <th>{{ column.component }}</th>
                        <th>{{ fields.status }}</th>
                        <th
                            v-for="time in columns"
                            :key="time.key"
                        >
                            {{ time.label }}
                        </th>
                    </tr>
                </thead>
                <tbody>
                    <tr
                        v-for="(component, index) in components"
                        :key="`${component.kind}:${component.name}`"
                        :class="{ 'ch-kind-break': startsChannels(components, index) }"
                        :data-component="component.name"
                        :data-kind="component.kind"
                    >
                        <td class="full">
                            <span class="ch-comp-name">{{ component.name }}</span>
                            {{ ' ' }}
                            <span :class="['ch-kind', { 'ch-kind-channel': component.kind === 'channel' }]">{{ component.kind }}</span>
                        </td>
                        <td :data-label="fields.status">
                            <span
                                :class="['ch-chip', `ch-chip-${componentState(component).tone}`]"
                                data-testid="component-status"
                            >{{ translate(COMPONENT_STATE_LABELS[componentState(component).label]) }}</span>
                        </td>
                        <td
                            v-for="time in columns"
                            :key="time.key"
                            :data-label="time.label"
                            :data-time="time.key"
                        >
                            <span
                                v-if="component[time.key]"
                                :class="['ch-when', { 'ch-when-fail': failMark(component, time.key) }]"
                                :title="absoluteTime(component[time.key]!)"
                            ><VCTimeago :datetime="component[time.key]!" /></span>
                            <span
                                v-else
                                class="ch-muted"
                            >—</span>
                        </td>
                    </tr>
                </tbody>
            </table>
        </div>
    </div>
</template>
