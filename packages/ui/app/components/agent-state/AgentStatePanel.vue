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
    TranslatorTranslationActionKey,
    TranslatorTranslationNamespace,
    TranslatorTranslationStateKey,
} from '@chamvi/i18n';
import { computed, ref, watch } from 'vue';
import type { KvEntry } from '@chamvi/core-kit';
import type { DocEntry } from '@chamvi/http-kit';
import type { useAgentState } from '../../state/composables.ts';
import { DOC_PAGE_SIZE } from '../../state/constants.ts';
import { docColumns, inlineJson } from '../../state/helpers.ts';
import EmptyState from '../empty-state/EmptyState.vue';
import JsonBlock from '../json-block/JsonBlock.vue';
import { NavIcon } from '@chamvi/ui-kit';
import { panelId, tabId } from '../tab-list/helpers.ts';
import TabList from '../tab-list/TabList.vue';

const props = defineProps<{
    agent: string;
    /** A private agent's state also needs `chamvi_agent_read` for it. */
    isPrivate?: boolean;
    state: ReturnType<typeof useAgentState>;
}>();

const STATE_TABS = ['kv', 'collections'] as const;
const tab = ref<typeof STATE_TABS[number]>('kv');
const collection = ref<string>();
const kvOpen = ref<string[]>([]);
const docOpen = ref<string[]>([]);

watch(() => props.state.collections.value, (list) => {
    collection.value = list[0];
}, { immediate: true });
watch(collection, (name) => {
    docOpen.value = [];

    if (name && !props.state.docs.value[name]) {
        void props.state.loadCollection(name);
    }
}, { immediate: true });

const docs = computed<DocEntry[]>(() => (collection.value ? props.state.docs.value[collection.value] ?? [] : []));
const docKeys = computed(() => docColumns(docs.value));

const translate = useTranslateSync();
const t = useTranslationsForNamespace(TranslatorTranslationNamespace.STATE, [
    { key: TranslatorTranslationStateKey.LEDE, data: { name: computed(() => props.agent) } },
    { key: TranslatorTranslationStateKey.READ_ONLY },
    { key: TranslatorTranslationStateKey.KINDS },
    { key: TranslatorTranslationStateKey.KEY_VALUE },
    { key: TranslatorTranslationStateKey.COLLECTIONS },
    { key: TranslatorTranslationStateKey.KEYS_EMPTY_TITLE },
    { key: TranslatorTranslationStateKey.KEY },
    { key: TranslatorTranslationStateKey.VALUE },
    { key: TranslatorTranslationStateKey.VALUE_JSON },
    { key: TranslatorTranslationStateKey.COLLECTIONS_EMPTY_TITLE },
    { key: TranslatorTranslationStateKey.DOCS_FIRST, data: { count: DOC_PAGE_SIZE } },
    { key: TranslatorTranslationStateKey.DOCS_EMPTY_TITLE },
]);
const actions = useTranslationsForNamespace(TranslatorTranslationNamespace.ACTION, [{ key: TranslatorTranslationActionKey.LOAD_MORE }]);
const stateNamespace = TranslatorTranslationNamespace.STATE;
const stateText = (key: TranslatorTranslationStateKey, data: Record<string, unknown>) => translate({
    namespace: TranslatorTranslationNamespace.STATE,
    key,
    data,
});

function cell(doc: DocEntry, key: string): string {
    if (key === 'id') {
        return doc.id;
    }

    return doc[key] === undefined ? '' : inlineJson(doc[key]);
}

function toggle(which: 'kv' | 'doc', key: string): void {
    const list = which === 'kv' ? kvOpen : docOpen;

    list.value = list.value.includes(key) ? list.value.filter((k) => k !== key) : [...list.value, key];
}
</script>

<template>
    <div class="ch-tab-lede">
        <p>{{ t.lede }}</p>
        <span class="ch-ro"><NavIcon name="lock" />{{ t.readOnly }}</span>
    </div>

    <div
        v-if="state.error.value?.status === 403"
        class="ch-card ch-notice"
    >
        <ITranslateT
            tag=""
            :path="`${stateNamespace}.${isPrivate ? TranslatorTranslationStateKey.FORBIDDEN_PRIVATE : TranslatorTranslationStateKey.FORBIDDEN}`"
        >
            <template #permission>
                <b class="ch-mono">{{ Permission.STATE_READ }}</b>
            </template>
            <template #agentPermission>
                <b class="ch-mono">{{ Permission.AGENT_READ }}</b>
            </template>
        </ITranslateT>
    </div>
    <template v-else>
        <TabList
            v-model="tab"
            :tabs="STATE_TABS"
            prefix="state"
            :label="t.kinds"
        >
            <template #tab="{ tab: id }">
                <template v-if="id === 'kv'">
                    {{ t.keyValue }} <span class="ch-count">{{ state.kv.value.length }}{{ state.moreKv.value ? '+' : '' }}</span>
                </template>
                <template v-else>
                    {{ t.collections }} <span class="ch-count">{{ state.collections.value.length }}</span>
                </template>
            </template>
        </TabList>

        <div
            :id="panelId('state')"
            role="tabpanel"
            :aria-labelledby="tabId('state', tab)"
        >
            <template v-if="tab === 'kv'">
                <div
                    v-if="state.kv.value.length === 0"
                    class="ch-card"
                >
                    <EmptyState
                        icon="lock"
                        :title="t.keysEmptyTitle"
                        :text="stateText(TranslatorTranslationStateKey.KEYS_EMPTY_TEXT, { name: agent })"
                    />
                </div>
                <div
                    v-else
                    class="ch-card ch-table-card"
                >
                    <div class="ch-table-wrap">
                        <table
                            class="ch-t ch-stack"
                            data-testid="kv"
                        >
                            <thead>
                                <tr>
                                    <th style="width: 220px">
                                        {{ t.key }}
                                    </th>
                                    <th>{{ t.valueJson }}</th>
                                </tr>
                            </thead>
                            <tbody>
                                <template
                                    v-for="entry in (state.kv.value as KvEntry[])"
                                    :key="entry.key"
                                >
                                    <tr
                                        class="clickable"
                                        tabindex="0"
                                        :aria-expanded="kvOpen.includes(entry.key)"
                                        @click="toggle('kv', entry.key)"
                                        @keydown.enter.prevent="toggle('kv', entry.key)"
                                    >
                                        <td
                                            :data-label="t.key"
                                            class="ch-mono"
                                            style="font-size: 13px; white-space: nowrap"
                                        >
                                            <span class="ch-caret-x" />{{ entry.key }}
                                        </td>
                                        <td
                                            :data-label="t.value"
                                            class="full"
                                        >
                                            <span class="ch-json-inline">{{ inlineJson(entry.value) }}</span>
                                        </td>
                                    </tr>
                                    <tr
                                        v-if="kvOpen.includes(entry.key)"
                                        class="ch-expansion"
                                    >
                                        <td colspan="2">
                                            <JsonBlock :value="entry.value" />
                                        </td>
                                    </tr>
                                </template>
                            </tbody>
                        </table>
                    </div>
                    <div
                        v-if="state.moreKv.value"
                        class="ch-pager"
                    >
                        <span>{{ stateText(TranslatorTranslationStateKey.SHOWN, { count: state.kv.value.length }) }}</span>
                        <VCButton
                            class="ch-btn ch-btn-sm"
                            @click="state.loadMoreKv()"
                        >
                            {{ actions.loadMore }}
                        </VCButton>
                    </div>
                </div>
            </template>

            <div
                v-else-if="state.collections.value.length === 0"
                class="ch-card"
            >
                <EmptyState
                    icon="lock"
                    :title="t.collectionsEmptyTitle"
                    :text="stateText(TranslatorTranslationStateKey.COLLECTIONS_EMPTY_TEXT, { name: agent })"
                />
            </div>
            <div
                v-else
                class="ch-split"
            >
                <div class="ch-card">
                    <div class="ch-list-head ch-field-label">
                        {{ t.collections }}
                    </div>
                    <ul class="ch-list">
                        <li
                            v-for="name in state.collections.value"
                            :key="name"
                        >
                            <button
                                type="button"
                                :aria-current="name === collection"
                                @click="collection = name"
                            >
                                <span>{{ name }}</span><span v-if="state.docs.value[name]">{{ state.docs.value[name]!.length }}</span>
                            </button>
                        </li>
                    </ul>
                </div>
                <div
                    v-if="collection"
                    style="min-width: 0"
                >
                    <p
                        v-if="docs.length === DOC_PAGE_SIZE"
                        class="ch-hint"
                        style="margin-bottom: 10px"
                    >
                        {{ t.docsFirst }}
                    </p>
                    <div class="ch-card ch-table-card">
                        <div class="ch-table-wrap">
                            <table class="ch-t ch-stack">
                                <thead>
                                    <tr>
                                        <th
                                            v-for="key in docKeys"
                                            :key="key"
                                        >
                                            {{ key }}
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <template
                                        v-for="doc in docs"
                                        :key="doc.id"
                                    >
                                        <tr
                                            class="clickable"
                                            tabindex="0"
                                            :aria-expanded="docOpen.includes(doc.id)"
                                            @click="toggle('doc', doc.id)"
                                            @keydown.enter.prevent="toggle('doc', doc.id)"
                                        >
                                            <td
                                                v-for="key in docKeys"
                                                :key="key"
                                                :data-label="key"
                                                :class="['ch-mono', { full: key === 'id' }]"
                                                style="font-size: 12.5px"
                                            >
                                                <span
                                                    v-if="key === 'id'"
                                                    class="ch-caret-x"
                                                /><span :class="{ 'ch-json-inline': key !== 'id' }">{{ cell(doc, key) }}</span>
                                            </td>
                                        </tr>
                                        <tr
                                            v-if="docOpen.includes(doc.id)"
                                            class="ch-expansion"
                                        >
                                            <td :colspan="docKeys.length">
                                                <JsonBlock :value="doc" />
                                            </td>
                                        </tr>
                                    </template>
                                    <tr v-if="docs.length === 0">
                                        <td
                                            :colspan="docKeys.length"
                                            class="full"
                                        >
                                            <EmptyState
                                                icon="search"
                                                :title="t.docsEmptyTitle"
                                                :text="stateText(TranslatorTranslationStateKey.DOCS_EMPTY_TEXT, { name: collection })"
                                            />
                                        </td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    </template>
</template>
