<script setup lang="ts">
/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    TranslatorTranslationActionKey,
    TranslatorTranslationAgentKey,
    TranslatorTranslationNamespace,
} from '@chamvi/i18n';
import { IFieldValidation } from '@ilingo/validup-vue';
import { ITranslateT } from '@ilingo/vue';
import { useValidup } from '@validup/vue';
import { Container } from 'validup';
import {
    computed,
    reactive,
    ref,
    watch,
} from 'vue';
import { Permission } from '@chamvi/access';
import { useTranslate, useTranslationsForNamespace } from '@chamvi/ui-kit';
import { createStartKeys } from '../../agents/helpers/index.ts';
import { refusalText } from '../../errors/helpers.ts';
import { isPayload } from '../../forms/validators.ts';
import type { StartRunResult } from '@chamvi/http-kit';

const props = defineProps<{
    agent: string;
    /** Who the run is started as, for the lede. */
    invoker?: string;
    start: (payload: unknown, idempotencyKey: string) => Promise<StartRunResult>;
}>();

const emit = defineEmits<{ started: [result: StartRunResult] }>();
const open = defineModel<boolean>('open', { required: true });

const form = reactive({ payload: '{}' });
const payloadForm = new Container<{ payload: string }>();

payloadForm.mount('payload', isPayload());

const v = useValidup(payloadForm, form);
/** A start the API refused (a 403 names the permission); invalid JSON is the field's issue. */
const error = ref<string>();
const busy = ref(false);
const keys = createStartKeys();

const translate = useTranslate();
const t = useTranslationsForNamespace(TranslatorTranslationNamespace.AGENT, [
    { key: TranslatorTranslationAgentKey.START_TITLE, data: { name: computed(() => props.agent) } },
    { key: TranslatorTranslationAgentKey.START_AS, data: { invoker: computed(() => props.invoker) } },
    { key: TranslatorTranslationAgentKey.START_DESCRIPTION },
    { key: TranslatorTranslationAgentKey.PAYLOAD_LABEL },
    { key: TranslatorTranslationAgentKey.PAYLOAD_HINT },
]);
const actions = useTranslationsForNamespace(TranslatorTranslationNamespace.ACTION, [
    { key: TranslatorTranslationActionKey.CANCEL },
    { key: TranslatorTranslationActionKey.START_RUN },
]);
// the invoker goes into START_DESCRIPTION_AS as slot content, so a name with braces never reads as a placeholder
const agentNamespace = TranslatorTranslationNamespace.AGENT;

watch(open, (value) => {
    if (!value) {
        return;
    }

    error.value = undefined;
});

async function submit(): Promise<void> {
    error.value = undefined;

    const checked = await v.$validate();

    if (!checked.success) {
        return;
    }

    busy.value = true;

    try {
        // the validator returns the parsed payload; the key follows the text, so a retry of the same text dedupes
        const result = await props.start(checked.data.payload, keys.keyFor(form.payload));

        keys.succeeded();
        open.value = false;
        emit('started', result);
    } catch (e) {
        const action = translate({ namespace: TranslatorTranslationNamespace.AGENT, key: TranslatorTranslationAgentKey.START_ACTION });

        error.value = refusalText(e, action, Permission.AGENT_RUN, props.agent, translate);
    } finally {
        busy.value = false;
    }
}
</script>

<template>
    <VCModal v-model:open="open">
        <VCModalContent class="ch-modal ch-card">
            <form
                style="display: grid; gap: 12px"
                novalidate
                data-testid="start-run"
                @submit.prevent="submit"
            >
                <VCModalTitle class="ch-display">
                    {{ t.startTitle }}
                </VCModalTitle>
                <VCModalDescription>
                    <ITranslateT
                        v-if="invoker"
                        tag=""
                        :path="`${agentNamespace}.${TranslatorTranslationAgentKey.START_DESCRIPTION_AS}`"
                    >
                        <template #as>
                            {{ t.startAs }}
                        </template>
                    </ITranslateT>
                    <template v-else>
                        {{ t.startDescription }}
                    </template>
                </VCModalDescription>
                <IFieldValidation
                    v-slot="{ value: validation }"
                    :field="v.fields.payload"
                >
                    <VCFormGroup
                        label-tag="span"
                        :validation="validation"
                    >
                        <template #label>
                            <label :for="`payload-${agent}`">{{ t.payloadLabel }}</label>
                        </template>
                        <VCFormTextarea
                            :id="`payload-${agent}`"
                            v-model="v.fields.payload.$model.value"
                            class="ch-textarea ch-mono"
                            rows="7"
                            spellcheck="false"
                            name="payload"
                        />
                        <template #hint>
                            {{ t.payloadHint }}
                        </template>
                    </VCFormGroup>
                </IFieldValidation>
                <p
                    v-if="error"
                    class="ch-form-err"
                    role="alert"
                >
                    {{ error }}
                </p>
                <div class="ch-modal-actions">
                    <VCButton
                        type="button"
                        class="ch-btn"
                        @click="open = false"
                    >
                        {{ actions.cancel }}
                    </VCButton>
                    <VCButton
                        type="submit"
                        class="ch-btn ch-btn-primary"
                        :loading="busy"
                    >
                        {{ actions.startRun }}
                    </VCButton>
                </div>
            </form>
        </VCModalContent>
    </VCModal>
</template>
