<script setup lang="ts">
/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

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
        <template v-if="error.status === 404">
            Connection <b class="ch-mono">{{ name }}</b> does not exist.
        </template>
        <template v-else-if="error.status === 403">
            Reading this connection needs <b class="ch-mono">chamvi_connection_read</b> for {{ name }}.
        </template>
        <template v-else>
            {{ error.code }} · {{ error.message }}
        </template>
    </div>

    <template v-if="connection">
        <div
            v-if="connectionProblem(connection)"
            class="ch-card ch-notice"
            data-testid="connection-state"
        >
            {{ connectionProblem(connection) }}
        </div>
        <section class="ch-card ch-run-head">
            <div class="ch-run-head-top">
                <div class="ch-run-title">
                    <h1 class="ch-display">
                        {{ connection.name }}
                    </h1>
                    <StatusBadge
                        :status="connection.status"
                        :state="connection.state"
                        :live="connection.live"
                    />
                </div>
                <dl class="ch-facts">
                    <div>
                        <dt>type</dt>
                        <dd class="ch-mono">
                            {{ connection.type }}
                        </dd>
                    </div>
                </dl>
            </div>
        </section>

        <div
            v-if="error && !writable"
            class="ch-card ch-notice"
            data-testid="connection-stale"
        >
            The status may be out of date: {{ error.code }} · {{ error.message }}
        </div>
        <div
            v-if="!writable"
            class="ch-card ch-notice"
            data-testid="connection-readonly"
        >
            Pairing and reset need <b class="ch-mono">chamvi_connection_write</b> for {{ name }}.
        </div>
        <template v-else>
            <div
                v-if="error"
                class="ch-card ch-notice"
            >
                The live view stopped: {{ error.code }} · {{ error.message }}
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
                        Another process holds this session, so a reset is refused here:
                        reset it where it is held, or once it is no longer held elsewhere.
                    </p>
                    <p
                        v-else
                        class="ch-hint"
                    >
                        Reset clears the stored session and connects again, so a new pairing starts.
                    </p>
                    <button
                        ref="resetButton"
                        type="button"
                        class="ch-btn ch-btn-danger"
                        data-testid="connection-reset"
                        @click="state.askReset()"
                    >
                        Reset session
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
                        Reset <b class="ch-mono">{{ name }}</b>? The linked session is deleted and the account must be paired again.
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
                            Keep session
                        </button>
                        <button
                            type="button"
                            class="ch-btn ch-btn-primary"
                            :disabled="resetting"
                            data-testid="connection-reset-yes"
                            @click="state.confirmReset()"
                        >
                            Reset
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
