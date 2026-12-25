<script setup lang="ts">
/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ITranslateT, useTranslateSync, useTranslationsForNamespace  } from '@ilingo/vue';
import {
    TranslatorTranslationActionKey,
    TranslatorTranslationConnectionKey,
    TranslatorTranslationFieldKey,
    TranslatorTranslationNamespace,
} from '@chamvi/i18n';
import { nextTick, ref, watch } from 'vue';
import { useConnection } from './composables.ts';
import { connectionProblem } from './helpers.ts';
import StatusBadge from './StatusBadge.vue';
import type { IConnectionAPI } from '@chamvi/http-kit';

// mounted once per connection name (the caller keys it by the name)
const props = defineProps<{
    api: IConnectionAPI;
    name: string;
    /** The session is allowed chamvi_connection_write by name (an upper bound): the loaded view decides. */
    write: boolean;
    /** An embedded `ConnectionForm` below names what the configuration lacks: the chip shows the session's status alone. */
    sessionOnly?: boolean;
    /** The connection runs a bot: nothing to pair and no session to reset, so a reader misses nothing here. */
    bot?: boolean;
}>();

const state = useConnection(props.api, props.name, { write: props.write });
const {
    connection,
    widgets,
    writable,
    error,
    confirming,
    resetting,
    resetError,
} = state;

const translate = useTranslateSync();
const t = useTranslationsForNamespace(TranslatorTranslationNamespace.CONNECTION, [
    { key: TranslatorTranslationConnectionKey.RESET_HELD },
    { key: TranslatorTranslationConnectionKey.RESET_HINT },
]);
const fields = useTranslationsForNamespace(TranslatorTranslationNamespace.FIELD, [
    { key: TranslatorTranslationFieldKey.TYPE },
]);
const actions = useTranslationsForNamespace(TranslatorTranslationNamespace.ACTION, [
    { key: TranslatorTranslationActionKey.RESET_SESSION },
    { key: TranslatorTranslationActionKey.KEEP_SESSION },
    { key: TranslatorTranslationActionKey.RESET },
]);
const connectionNamespace = TranslatorTranslationNamespace.CONNECTION;

/** A notice with the error's code and message. */
function errorText(key: TranslatorTranslationConnectionKey, failure: { code: string; message: string }): string {
    return translate({
        namespace: TranslatorTranslationNamespace.CONNECTION,
        key,
        data: { code: failure.code, message: failure.message },
    });
}

// the button that had the focus leaves the DOM: the focus follows into the confirmation and back
const resetButton = ref<globalThis.HTMLElement>();
const keepButton = ref<globalThis.HTMLElement>();

watch(confirming, async (open) => {
    await nextTick();
    (open ? keepButton : resetButton).value?.focus({ preventScroll: true });
});
</script>

<template>
    <div
        v-if="error && !connection"
        class="ch-card ch-notice"
    >
        <ITranslateT
            v-if="error.status === 404"
            tag=""
            :path="`${connectionNamespace}.${TranslatorTranslationConnectionKey.NOT_FOUND}`"
        >
            <template #name>
                <b class="ch-mono">{{ name }}</b>
            </template>
        </ITranslateT>
        <ITranslateT
            v-else-if="error.status === 403"
            tag=""
            :path="`${connectionNamespace}.${TranslatorTranslationConnectionKey.READ_FORBIDDEN}`"
        >
            <template #permission>
                <b class="ch-mono">chamvi_connection_read</b>
            </template>
            <template #name>
                {{ name }}
            </template>
        </ITranslateT>
        <template v-else>
            {{ error.code }} · {{ error.message }}
        </template>
    </div>

    <template v-if="connection">
        <div
            v-if="!sessionOnly && connectionProblem(connection, translate)"
            class="ch-card ch-notice"
            data-testid="connection-state"
        >
            {{ connectionProblem(connection, translate) }}
        </div>
        <section class="ch-card ch-run-head">
            <div class="ch-run-head-top">
                <div class="ch-run-title">
                    <h1 class="ch-display">
                        {{ connection.name }}
                    </h1>
                    <StatusBadge
                        :status="connection.status"
                        :state="sessionOnly ? undefined : connection.state"
                        :live="connection.live"
                    />
                </div>
                <VCDescriptionList :items="[{ key: 'type', label: fields.type, value: connection.type }]">
                    <template #value-type="{ value }">
                        <span class="ch-fact-mono">{{ value }}</span>
                    </template>
                </VCDescriptionList>
            </div>
        </section>

        <div
            v-if="error && !writable"
            class="ch-card ch-notice"
            data-testid="connection-stale"
        >
            {{ errorText(TranslatorTranslationConnectionKey.STATUS_STALE, error) }}
        </div>
        <!-- what the live status means, for a reader too -->
        <slot
            name="status"
            :connection="connection"
        />
        <div
            v-if="!writable && !bot"
            class="ch-card ch-notice"
            data-testid="connection-readonly"
        >
            <ITranslateT
                tag=""
                :path="`${connectionNamespace}.${TranslatorTranslationConnectionKey.RESET_WRITE_FORBIDDEN}`"
            >
                <template #permission>
                    <b class="ch-mono">chamvi_connection_write</b>
                </template>
                <template #name>
                    {{ name }}
                </template>
            </ITranslateT>
        </div>
        <template v-else-if="writable">
            <div
                v-if="error"
                class="ch-card ch-notice"
            >
                {{ errorText(TranslatorTranslationConnectionKey.LIVE_STOPPED, error) }}
            </div>
            <slot
                name="widgets"
                :widgets="widgets"
            />

            <section
                v-if="connection.canReset"
                class="ch-card ch-connection-actions"
            >
                <div
                    v-if="!confirming"
                    class="ch-connection-action"
                >
                    <p
                        v-if="connection.status === 'held_elsewhere'"
                        class="ch-hint"
                        data-testid="connection-reset-held"
                    >
                        {{ t.resetHeld }}
                    </p>
                    <p
                        v-else
                        class="ch-hint"
                    >
                        {{ t.resetHint }}
                    </p>
                    <button
                        ref="resetButton"
                        type="button"
                        class="ch-btn ch-btn-danger"
                        data-testid="connection-reset"
                        @click="state.askReset()"
                    >
                        {{ actions.resetSession }}
                    </button>
                </div>
                <div
                    v-else
                    class="ch-connection-action"
                    role="alertdialog"
                    aria-labelledby="reset-question"
                    data-testid="connection-reset-confirm"
                >
                    <p id="reset-question">
                        <ITranslateT
                            tag=""
                            :path="`${connectionNamespace}.${TranslatorTranslationConnectionKey.RESET_CONFIRM}`"
                        >
                            <template #name>
                                <b class="ch-mono">{{ name }}</b>
                            </template>
                        </ITranslateT>
                    </p>
                    <div class="ch-connection-action-buttons">
                        <button
                            ref="keepButton"
                            type="button"
                            class="ch-btn"
                            :disabled="resetting"
                            data-testid="connection-reset-keep"
                            @click="state.cancelReset()"
                        >
                            {{ actions.keepSession }}
                        </button>
                        <button
                            type="button"
                            class="ch-btn ch-btn-primary"
                            :disabled="resetting"
                            data-testid="connection-reset-yes"
                            @click="state.confirmReset()"
                        >
                            {{ actions.reset }}
                        </button>
                    </div>
                </div>
                <p
                    v-if="resetError"
                    class="ch-form-err"
                    data-testid="connection-reset-error"
                >
                    {{ resetError.status === 409 ? resetError.message : `${resetError.code} · ${resetError.message}` }}
                </p>
            </section>
        </template>
    </template>
</template>
