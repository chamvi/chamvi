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
    TranslatorTranslationCommonKey,
    TranslatorTranslationConnectionKey,
    TranslatorTranslationNamespace,
} from '@chamvi/i18n';
import { computed, shallowRef, watch } from 'vue';
import { useAppContext } from '../../../core/context/module.ts';
import AccountsColumn from '../../utility/AccountsColumn.vue';
import AppShell from '../../utility/AppShell.vue';
import { useUiPages } from '../../../composables/index.ts';
import ConnectionForm from './ConnectionForm.vue';
import ConnectionsNotice from './ConnectionsNotice.vue';
import type { ConnectionCreated, ConnectionDeleted } from './types.ts';

/** A `*-ui` page's whole content: the shell, its accounts column and the form of the open account. */
const props = defineProps<{
    /** The page's sidebar item. */
    slug: string;
    /** The connection type it configures. */
    type: string;
    /** Its connections run a bot that logs in (see `ConnectionForm`). */
    bot?: boolean;
}>();

const { session } = useAppContext();
const translate = useTranslateSync();
const t = useTranslationsForNamespace(TranslatorTranslationNamespace.CONNECTION, [
    { key: TranslatorTranslationConnectionKey.DELETED },
    { key: TranslatorTranslationConnectionKey.DELETED_NO_RESTART },
    { key: TranslatorTranslationConnectionKey.CREATED_APPLYING },
    { key: TranslatorTranslationConnectionKey.CREATED_UNREADABLE },
    { key: TranslatorTranslationConnectionKey.ACCOUNTS_EMPTY },
]);
const common = useTranslationsForNamespace(TranslatorTranslationNamespace.COMMON, [
    { key: TranslatorTranslationCommonKey.RESTART_TO_APPLY },
]);
const {
    types,
    typesLoaded,
    connections,
    connectionsError,
    loaded,
    refresh,
} = useUiPages();

const query = new URLSearchParams(globalThis.location.search);
const chosen = shallowRef(query.get('connection') ?? undefined);
const addRequested = shallowRef(query.has('add'));
const deletedNotice = shallowRef<ConnectionDeleted>();
// an account the principal added but may not read (chamvi_connection_create alone): confirmed here, never opened
const createdNotice = shallowRef<ConnectionCreated>();
// deleted here while the list may still hold them; a name leaves once a list arrives without it
const removed = shallowRef<ReadonlySet<string>>(new Set());

const createdText = computed(() => translate({
    namespace: TranslatorTranslationNamespace.CONNECTION,
    key: TranslatorTranslationConnectionKey.CREATED,
    data: { name: createdNotice.value?.name },
}));

const definition = computed(() => types.value.find((entry) => entry.type === props.type));
const listed = computed(() => connections.value.filter((connection) => !removed.value.has(connection.name)));
const accounts = computed(() => listed.value.filter((connection) => connection.type === props.type));

watch(connections, (list) => {
    const names = new Set(list.map((connection) => connection.name));
    const still = [...removed.value].filter((name) => names.has(name));

    if (still.length < removed.value.size) {
        removed.value = new Set(still);
    }
});

function forget(name: string, gone: boolean): void {
    const next = new Set(removed.value);

    if (gone) {
        next.add(name);
    } else {
        next.delete(name);
    }

    removed.value = next;
}

// an upper bound: the create route decides per type
const canCreate = computed(() => session.allowed(Permission.CONNECTION_CREATE));
// the query is only a request: honoured once the list and the type can say whether it may be
const adding = computed(() => addRequested.value && definition.value !== undefined &&
    definition.value.multiple && definition.value.creatable && canCreate.value);
// the page waits for the types instead of opening the first account; a type the app never serves stays absent: only the answer ends the wait
const pending = computed(() => !loaded.value || (addRequested.value && !typesLoaded.value));
const current = computed(() => {
    if (pending.value || adding.value) {
        return undefined;
    }

    // another type's connection never opens here; a name not listed yet (just created) does
    const foreign = listed.value.some((connection) => connection.name === chosen.value && connection.type !== props.type);

    return (foreign ? undefined : chosen.value) ?? accounts.value[0]?.name;
});

/** The open account lives in the query, so a reload (after a restart, say) comes back to it. */
function remember(): void {
    const url = new URL(globalThis.location.href);

    url.searchParams.delete('connection');
    url.searchParams.delete('add');

    if (addRequested.value) {
        url.searchParams.set('add', '1');
    } else if (chosen.value) {
        url.searchParams.set('connection', chosen.value);
    }

    globalThis.history.replaceState(globalThis.history.state, '', url);
}

function open(name: string | undefined, add = false): void {
    chosen.value = name;
    addRequested.value = add;
    deletedNotice.value = undefined;
    createdNotice.value = undefined;
    remember();
}

function onCreated(result: ConnectionCreated): void {
    // the same name created again is a new account
    forget(result.name, false);

    // write implies read; the form of an unreadable account would only show its 403
    if (session.allowed(Permission.CONNECTION_READ) || session.allowed(Permission.CONNECTION_WRITE)) {
        open(result.name);
    } else {
        open(undefined);
        createdNotice.value = result;
    }

    refresh();
}

function onDeleted(result: ConnectionDeleted): void {
    forget(result.name, true);
    open(undefined);
    deletedNotice.value = result;
    refresh();
}
</script>

<template>
    <AppShell
        :principal="session.principal.value"
        :current="slug"
    >
        <template #accounts>
            <AccountsColumn
                v-if="definition"
                :type="definition"
                :connections="listed"
                :can-create="canCreate"
                :current="current"
                :failed="connectionsError !== undefined"
                @select="open($event)"
                @add="open(undefined, true)"
            />
        </template>

        <div
            v-if="deletedNotice"
            class="ch-banner"
            role="status"
            data-testid="connection-deleted"
        >
            {{ deletedNotice.restartRequired ? t.deleted : t.deletedNoRestart }}
        </div>
        <div
            v-if="createdNotice"
            class="ch-banner"
            role="status"
            data-testid="connection-created"
        >
            {{ createdText }}
            <template v-if="createdNotice.restartRequired">
                {{ common.restartToApply }}
            </template>
            <!-- a new row is never loaded yet: without a restart it is on its way -->
            <template v-else>
                {{ t.createdApplying }}
            </template>
            {{ t.createdUnreadable }}
        </div>

        <ConnectionForm
            v-if="adding"
            key="add"
            :type="type"
            @created="onCreated"
        />
        <ConnectionForm
            v-else-if="current"
            :key="current"
            :name="current"
            :type="type"
            :bot="bot"
            @changed="refresh()"
            @deleted="onDeleted"
        />
        <ConnectionsNotice
            v-else-if="!pending && !createdNotice"
            :error="connectionsError"
            :empty-text="t.accountsEmpty"
        />
    </AppShell>
</template>
