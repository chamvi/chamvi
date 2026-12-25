<script setup lang="ts">
/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ITranslateT, useTranslationsForNamespace } from '@ilingo/vue';
import {
    TranslatorTranslationActionKey,
    TranslatorTranslationConnectionKey,
    TranslatorTranslationNamespace,
} from '@chamvi/i18n';
import { asApiError } from '@chamvi/http-kit';
import type { ApiError, ConnectionSettingsWire } from '@chamvi/http-kit';
import {
    nextTick,
    ref,
    shallowRef,
    watch,
} from 'vue';
import { useAppContext } from '../../../core/context/module.ts';

/** The reset of a connection whose stored secrets cannot be read, asked for in the page. */
const props = defineProps<{
    name: string;
    /** What the question calls it, as the form's heading does. */
    label: string;
    /** The view that lists it as failed: only this stored state is reset. */
    view: ConnectionSettingsWire;
    /** The form has a request on its way: the reset waits for it. */
    busy: boolean;
    /** Runs the reset as the form's one request at a time, so the form can read the result. */
    exclusive: (run: () => Promise<void>) => Promise<void>;
}>();

const emit = defineEmits<{
    /** The stored secrets were discarded: the view is another one now. */
    reset: [];
    /** Refused since the stored state is not the shown one any more (or needs no reset), with the server's sentence. */
    outdated: [message: string];
}>();

const { client } = useAppContext();
const t = useTranslationsForNamespace(TranslatorTranslationNamespace.CONNECTION, [
    { key: TranslatorTranslationConnectionKey.REPAIR_HELD },
    { key: TranslatorTranslationConnectionKey.REPAIR_HINT },
]);
const actions = useTranslationsForNamespace(TranslatorTranslationNamespace.ACTION, [
    { key: TranslatorTranslationActionKey.KEEP_CONNECTION },
    { key: TranslatorTranslationActionKey.RESET_CONNECTION },
]);
const connectionNamespace = TranslatorTranslationNamespace.CONNECTION;

const confirming = shallowRef(false);
const resetting = shallowRef(false);
const error = shallowRef<ApiError>();

function ask(open: boolean): void {
    error.value = undefined;
    confirming.value = open;
}

async function confirmReset(): Promise<void> {
    const { revision, generation } = props.view;
    let report: (() => void) | undefined;

    await props.exclusive(async () => {
        resetting.value = true;
        error.value = undefined;

        try {
            await client.connection.resetConfig(props.name, { revision, ...(generation !== undefined && { generation }) });
            report = () => emit('reset');
        } catch (e) {
            const failure = asApiError(e);

            // held: the shown state still is the stored one, so the question stays
            if (failure.status === 409 && failure.code !== 'connection_held') {
                report = () => emit('outdated', failure.message);
            } else {
                error.value = failure;
            }
        } finally {
            resetting.value = false;
        }
    });

    // after the request, since the form reads the connection again as its next one
    if (!report) {
        return;
    }

    confirming.value = false;
    report();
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
    <section
        class="ch-card ch-connection-actions"
        data-testid="connection-repair"
    >
        <div
            v-if="!confirming"
            class="ch-connection-action"
        >
            <p class="ch-hint">
                {{ t.repairHint }}
            </p>
            <button
                ref="resetButton"
                type="button"
                class="ch-btn ch-btn-danger"
                data-testid="connection-repair-reset"
                @click="ask(true)"
            >
                {{ actions.resetConnection }}
            </button>
        </div>
        <div
            v-else
            class="ch-connection-action"
            role="alertdialog"
            aria-labelledby="repair-question"
            aria-describedby="repair-key"
        >
            <p id="repair-question">
                <ITranslateT
                    tag=""
                    :path="`${connectionNamespace}.${TranslatorTranslationConnectionKey.REPAIR_CONFIRM}`"
                >
                    <template #account>
                        <b class="ch-mono">{{ label }}</b>
                    </template>
                </ITranslateT>
            </p>
            <p id="repair-key">
                <ITranslateT
                    tag=""
                    :path="`${connectionNamespace}.${TranslatorTranslationConnectionKey.REPAIR_KEY}`"
                >
                    <template #variable>
                        <code class="ch-mono">ENCRYPTION_KEYS</code>
                    </template>
                </ITranslateT>
            </p>
            <div class="ch-connection-action-buttons">
                <button
                    ref="keepButton"
                    type="button"
                    class="ch-btn"
                    :disabled="resetting"
                    data-testid="connection-repair-keep"
                    @click="ask(false)"
                >
                    {{ actions.keepConnection }}
                </button>
                <button
                    type="button"
                    class="ch-btn ch-btn-primary"
                    :disabled="busy"
                    data-testid="connection-repair-confirm"
                    @click="confirmReset()"
                >
                    {{ actions.resetConnection }}
                </button>
            </div>
        </div>
        <p
            v-if="error"
            class="ch-form-err"
            role="status"
            data-testid="connection-repair-error"
        >
            {{ error.status === 409 ? `${error.message} ${t.repairHeld}` : `${error.code} · ${error.message}` }}
        </p>
    </section>
</template>
