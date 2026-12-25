<script setup lang="ts">
/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { useTranslationsForNamespace } from '@ilingo/vue';
import { TranslatorTranslationConnectionKey, TranslatorTranslationNamespace } from '@chamvi/i18n';
import { computed, shallowRef } from 'vue';
import {
    AccountsColumn,
    AppShell,
    ConnectionForm,
    ConnectionPanel,
    useAppContext,
    useUiPages,
} from '@chamvi/ui-kit';
import { CONNECTION_WRITE, TELEGRAM_TYPE } from './constants.ts';

const { client, session } = useAppContext();
const {
    connections,
    connectionsError,
    loaded,
    refresh,
} = useUiPages();
const api = client.connection;
const t = useTranslationsForNamespace(TranslatorTranslationNamespace.CONNECTION, [
    { key: TranslatorTranslationConnectionKey.TELEGRAM_EMPTY },
    { key: TranslatorTranslationConnectionKey.TELEGRAM_FORM_TITLE },
    { key: TranslatorTranslationConnectionKey.TELEGRAM_HELD },
    { key: TranslatorTranslationConnectionKey.TELEGRAM_IDS_HINT },
    { key: TranslatorTranslationConnectionKey.TELEGRAM_LOCKED_HINT },
    { key: TranslatorTranslationConnectionKey.TELEGRAM_UNCONFIGURED },
    { key: TranslatorTranslationConnectionKey.TELEGRAM_USERS_HINT },
]);

const chosen = shallowRef(new URLSearchParams(globalThis.location.search).get('connection') ?? undefined);
const bots = computed(() => connections.value.filter((connection) => connection.type === TELEGRAM_TYPE.type));
// a query naming another type's connection, or one that is gone, falls back to the first bot
const current = computed(() => {
    const listed = bots.value.some((entry) => entry.name === chosen.value);

    return listed ? chosen.value : bots.value[0]?.name;
});
// a bot set in code is not editable: no form, and the panel names a problem itself
const editable = computed(() => bots.value.find((entry) => entry.name === current.value)?.editable === true);
// an upper bound: the server decides per connection
const write = computed(() => (current.value === undefined ? undefined : session.allowed(CONNECTION_WRITE)));

/** The open bot lives in the query, so a reload comes back to it. */
function open(name: string): void {
    chosen.value = name;

    const url = new URL(globalThis.location.href);

    url.searchParams.set('connection', name);
    globalThis.history.replaceState(globalThis.history.state, '', url);
}
</script>

<template>
    <AppShell
        :principal="session.principal.value"
        current="chat-telegram"
    >
        <template #accounts>
            <!-- its "No accounts yet." is a claim only an answered list can make -->
            <AccountsColumn
                v-if="current || !connectionsError"
                :type="TELEGRAM_TYPE"
                :connections="connections"
                :current="current"
                @select="open($event)"
            />
        </template>

        <ConnectionPanel
            v-if="current && write !== undefined"
            :key="`${current}:${write}`"
            :api="api"
            :name="current"
            :write="write"
            :session-only="editable"
            bot
        >
            <template #status="{ connection }">
                <div
                    v-if="connection.status === 'held_elsewhere' && connection.live !== false"
                    class="ch-card ch-notice"
                    role="status"
                    data-testid="telegram-held"
                >
                    {{ t.telegramHeld }}
                </div>
            </template>
        </ConnectionPanel>
        <ConnectionForm
            v-if="current && editable"
            :key="current"
            :name="current"
            :type="TELEGRAM_TYPE.type"
            embedded
            bot
            :title="t.telegramFormTitle"
            :unconfigured-text="t.telegramUnconfigured"
            @changed="refresh()"
        >
            <template #intro="{ locked }">
                <div
                    class="ch-hint"
                    data-testid="telegram-hints"
                >
                    <p>{{ t.telegramIdsHint }}</p>
                    <p>{{ t.telegramUsersHint }}</p>
                    <p v-if="locked">
                        {{ t.telegramLockedHint }}
                    </p>
                </div>
            </template>
        </ConnectionForm>
        <div
            v-if="!current && connectionsError"
            class="ch-card ch-notice"
            role="status"
            data-testid="connections-error"
        >
            {{ connectionsError.code }} · {{ connectionsError.message }}
        </div>
        <div
            v-else-if="loaded && !current"
            class="ch-card ch-notice"
            data-testid="connections-empty"
        >
            {{ t.telegramEmpty }}
        </div>
    </AppShell>
</template>
