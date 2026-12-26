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
    ConnectionsNotice, 
    useAppContext, 
    useUiPages, 
} from '@chamvi/ui-kit';
import { CONNECTION_WRITE, WHATSAPP_TYPE } from './constants.ts';
import QrWidget from './QrWidget.vue';

const { client, session } = useAppContext();
const {
    connections,
    connectionsError,
    loaded,
    refresh,
} = useUiPages();
const api = client.connection;
const t = useTranslationsForNamespace(TranslatorTranslationNamespace.CONNECTION, [
    { key: TranslatorTranslationConnectionKey.WHATSAPP_EMPTY },
    { key: TranslatorTranslationConnectionKey.WHATSAPP_POLICY_EMPTY },
    { key: TranslatorTranslationConnectionKey.WHATSAPP_POLICY_TITLE },
]);

const chosen = shallowRef(new URLSearchParams(globalThis.location.search).get('connection') ?? undefined);
const sessions = computed(() => connections.value.filter((connection) => connection.type === WHATSAPP_TYPE.type));
// a query naming another type's connection, or one that is gone, falls back to the first session
const current = computed(() => {
    const listed = sessions.value.some((entry) => entry.name === chosen.value);

    return listed ? chosen.value : sessions.value[0]?.name;
});
// a policy set in code is not editable: no form, and the panel names a problem itself
const editable = computed(() => sessions.value.find((entry) => entry.name === current.value)?.editable === true);
// the QR stream and reset follow the session's verdict (an upper bound: a refused reset shows its 403 inline)
const write = computed(() => (current.value === undefined ? undefined : session.allowed(CONNECTION_WRITE)));

/** The open session lives in the query, so a reload comes back to it. */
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
        current="chat-whatsapp"
    >
        <template #accounts>
            <AccountsColumn
                :type="WHATSAPP_TYPE"
                :connections="connections"
                :current="current"
                :failed="connectionsError !== undefined"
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
        >
            <template #widgets="{ widgets }">
                <section
                    v-for="(widget, index) in widgets"
                    :key="`${widget.kind}:${index}`"
                    class="ch-card ch-connection-widget"
                >
                    <QrWidget
                        v-if="widget.kind === 'qr'"
                        :value="widget.value"
                    />
                </section>
            </template>
        </ConnectionPanel>
        <ConnectionForm
            v-if="current && editable"
            :key="current"
            :name="current"
            :type="WHATSAPP_TYPE.type"
            embedded
            :title="t.whatsappPolicyTitle"
            :unconfigured-text="t.whatsappPolicyEmpty"
            @changed="refresh()"
        />
        <ConnectionsNotice
            v-if="loaded && !current"
            :error="connectionsError"
            :empty-text="t.whatsappEmpty"
        />
    </AppShell>
</template>
