<script setup lang="ts">
/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { useTranslateSync, useTranslationsForNamespace } from '@ilingo/vue';
import { Permission } from '@chamvi/access';
import {
    TranslatorTranslationConnectionKey,
    TranslatorTranslationEntityKey,
    TranslatorTranslationFieldKey,
    TranslatorTranslationNamespace,
} from '@chamvi/i18n';
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import EmptyState from '../components/empty-state/EmptyState.vue';
import { 
    NavIcon, 
    StatusBadge, 
    connectionProblem, 
    useAppContext, 
    useConnections, 
} from '@chamvi/ui-kit';
import PageHead from '../components/page-head/PageHead.vue';
import { RouteName } from '../router/constants.ts';

const { client } = useAppContext();
const translate = useTranslateSync();
const {
    connections,
    error,
    loaded,
} = useConnections(client.connection);

const title = useTranslationsForNamespace(TranslatorTranslationNamespace.ENTITY, [{ key: TranslatorTranslationEntityKey.CONNECTION }]);
const column = useTranslationsForNamespace(TranslatorTranslationNamespace.ENTITY, [{ key: TranslatorTranslationEntityKey.CONNECTION, count: 1 }]);
const fields = useTranslationsForNamespace(TranslatorTranslationNamespace.FIELD, [{ key: TranslatorTranslationFieldKey.STATUS }]);
const t = useTranslationsForNamespace(TranslatorTranslationNamespace.CONNECTION, [
    { key: TranslatorTranslationConnectionKey.LIST_LEDE },
    { key: TranslatorTranslationConnectionKey.LIST_COUNT, count: computed(() => connections.value.length) },
    { key: TranslatorTranslationConnectionKey.LIST_EMPTY_TITLE },
    { key: TranslatorTranslationConnectionKey.LIST_EMPTY_TEXT, data: { read: Permission.CONNECTION_READ, write: Permission.CONNECTION_WRITE } },
    { key: TranslatorTranslationConnectionKey.COLUMN_TYPE },
]);
</script>

<template>
    <PageHead
        :title="title.connection"
        :lede="t.listLede"
    >
        <span
            v-if="loaded && !error"
            class="ch-live"
        >{{ t.listCount }}</span>
    </PageHead>

    <div
        v-if="error"
        class="ch-card ch-notice"
    >
        {{ error.code }} · {{ error.message }}
    </div>
    <div
        v-else-if="loaded && connections.length === 0"
        class="ch-card"
    >
        <EmptyState
            icon="connections"
            :title="t.listEmptyTitle"
            :text="t.listEmptyText"
        />
    </div>
    <div
        v-else-if="connections.length > 0"
        class="ch-card ch-table-card"
    >
        <div class="ch-table-wrap">
            <table
                class="ch-t"
                data-testid="connections"
            >
                <thead>
                    <tr>
                        <th>{{ column.connection }}</th>
                        <th>{{ t.columnType }}</th>
                        <th>{{ fields.status }}</th>
                        <th />
                    </tr>
                </thead>
                <tbody>
                    <tr
                        v-for="connection in connections"
                        :key="connection.name"
                        :data-connection="connection.name"
                    >
                        <td>
                            <RouterLink
                                class="ch-id"
                                :to="{ name: RouteName.CONNECTION, params: { name: connection.name } }"
                            >
                                {{ connection.name }}
                            </RouterLink>
                        </td>
                        <td class="ch-mono">
                            {{ connection.type }}
                        </td>
                        <td>
                            <StatusBadge
                                :status="connection.status"
                                :state="connection.state"
                                :live="connection.live"
                            />
                            <p
                                v-if="connectionProblem(connection, translate)"
                                class="ch-hint"
                                data-testid="connection-problem"
                            >
                                {{ connectionProblem(connection, translate) }}
                            </p>
                        </td>
                        <td>
                            <span class="ch-go"><NavIcon name="go" /></span>
                        </td>
                    </tr>
                </tbody>
            </table>
        </div>
    </div>
</template>
