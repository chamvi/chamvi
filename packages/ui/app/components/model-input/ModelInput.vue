<script setup lang="ts">
/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { FieldValidation, FormOption } from '@vuecs/forms';
import { useTranslationsForNamespace } from '@ilingo/vue';
import { TranslatorTranslationEntityKey, TranslatorTranslationModelKey, TranslatorTranslationNamespace } from '@chamvi/i18n';
import { computed } from 'vue';
import { joinModel, splitModel } from '../../models/helpers.ts';

/** A model string as a provider and a model id, or as one text without the list of providers. */
const props = defineProps<{
    /** Their names; absent when this principal may not list them, empty when the app lists none. */
    providers?: readonly string[];
    validation?: FieldValidation;
    disabled?: boolean;
}>();

const model = defineModel<string>({ required: true });

const t = useTranslationsForNamespace(TranslatorTranslationNamespace.MODEL, [
    { key: TranslatorTranslationModelKey.PROVIDER },
    { key: TranslatorTranslationModelKey.ID },
]);
const entities = useTranslationsForNamespace(TranslatorTranslationNamespace.ENTITY, [{ key: TranslatorTranslationEntityKey.MODEL, count: 1 }]);

const provider = computed({
    get: () => splitModel(model.value).provider,
    set: (value) => {
        model.value = joinModel(value, id.value);
    },
});
const id = computed({
    get: () => splitModel(model.value).id,
    set: (value) => {
        model.value = joinModel(provider.value, value);
    },
});
// a provider the app does not have stays selectable while the model names it
const options = computed((): FormOption[] => Array.from(new Set([...(props.providers ?? []), provider.value]))
    .filter((name) => name !== '')
    .map((name) => ({ value: name, label: name })));
</script>

<template>
    <VCFormGroup
        v-if="!providers?.length"
        :label-content="entities.model"
        :validation="validation"
    >
        <VCFormInput
            v-model="model"
            class="ch-mono"
            name="model"
            placeholder="provider/model"
            autocomplete="off"
            autocapitalize="off"
            spellcheck="false"
            :disabled="disabled"
        />
    </VCFormGroup>
    <div
        v-else
        class="ch-model-input"
    >
        <VCFormGroup :label-content="t.provider">
            <VCFormSelect
                :model-value="provider || undefined"
                :options="options"
                :disabled="disabled"
                @update:model-value="provider = String($event ?? '')"
            />
        </VCFormGroup>
        <VCFormGroup
            :label-content="t.id"
            :validation="validation"
        >
            <VCFormInput
                v-model="id"
                class="ch-mono"
                name="model"
                autocomplete="off"
                autocapitalize="off"
                spellcheck="false"
                :disabled="disabled"
            />
        </VCFormGroup>
    </div>
</template>
