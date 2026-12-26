<script setup lang="ts">
/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { useTranslateSync, useTranslationsForNamespace } from '@ilingo/vue';
import {
    TranslatorTranslationConnectionKey,
    TranslatorTranslationEntityKey,
    TranslatorTranslationNamespace,
} from '@chamvi/i18n';
import { computed } from 'vue';
import { connectionBadge, connectionProblem } from '../entities/connection/helpers.ts';
import type { ConnectionTypeWire, ConnectionWire } from '@chamvi/http-kit';

const props = defineProps<{
    type: ConnectionTypeWire;
    connections: readonly ConnectionWire[];
    /** The session is allowed `chamvi_connection_create` (`session.allowed(...)`). */
    canCreate?: boolean;
    /** The name of the open connection. */
    current?: string;
    /** The last read of `connections` failed: without an account the column then claims nothing. */
    failed?: boolean;
}>();

const emit = defineEmits<{ select: [name: string]; add: [] }>();

const translate = useTranslateSync();
const entities = useTranslationsForNamespace(TranslatorTranslationNamespace.ENTITY, [
    { key: TranslatorTranslationEntityKey.ACCOUNT },
]);
const t = useTranslationsForNamespace(TranslatorTranslationNamespace.CONNECTION, [
    { key: TranslatorTranslationConnectionKey.ACCOUNTS_EMPTY },
    { key: TranslatorTranslationConnectionKey.ACCOUNT_ADD },
]);

const accounts = computed(() => props.connections
    .filter((connection) => connection.type === props.type.type)
    .map((connection) => ({
        name: connection.name,
        label: connection.account ?? connection.name,
        badge: connectionBadge(connection, translate),
        problem: connectionProblem(connection, translate),
    })));

// the type takes several accounts, the app can store them (`creatable`), and the session may create
const canAdd = computed(() => props.type.multiple && props.type.creatable && props.canCreate === true);
</script>

<template>
    <nav
        class="ch-accounts"
        :aria-label="entities.account"
    >
        <div class="ch-nav-group">
            {{ entities.account }}
        </div>
        <button
            v-for="account in accounts"
            :key="account.name"
            type="button"
            class="ch-nav-item"
            :data-account="account.name"
            :aria-current="current === account.name ? 'page' : undefined"
            :title="account.problem"
            @click="emit('select', account.name)"
        >
            <span
                :class="['ch-dot', `ch-dot-${account.badge.tone}`]"
                :title="account.badge.label"
                role="img"
                :aria-label="account.badge.label"
            />
            <span class="ch-account-text">
                <span class="ch-account-name">{{ account.label }}</span>
                <span
                    v-if="account.problem"
                    class="ch-hint"
                    data-testid="account-problem"
                >{{ account.badge.label }}</span>
            </span>
        </button>
        <p
            v-if="accounts.length === 0 && !failed"
            class="ch-accounts-empty"
        >
            {{ t.accountsEmpty }}
        </p>
        <button
            v-if="canAdd"
            type="button"
            class="ch-nav-item ch-account-add"
            @click="emit('add')"
        >
            {{ t.accountAdd }}
        </button>
    </nav>
</template>
