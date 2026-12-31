<script setup lang="ts">
/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { useTranslateSync, useTranslationsForNamespace } from '@ilingo/vue';
import { Permission } from '@chamvi/access';
import { AgentSettingName, MODEL_STRING_MAX_LENGTH } from '@chamvi/core-kit';
import {
    TranslatorTranslationActionKey,
    TranslatorTranslationModelKey,
    TranslatorTranslationNamespace,
} from '@chamvi/i18n';
import { IFieldValidation } from '@ilingo/validup-vue';
import { useValidup } from '@validup/vue';
import { Container } from 'validup';
import {
    computed,
    reactive,
    ref,
    shallowRef,
} from 'vue';
import { useAppContext } from '@chamvi/ui-kit';
import { isSettingConflict, modelIssueOf } from '../../agents/settings/helpers.ts';
import { refusalText } from '../../errors/helpers.ts';
import { isModel } from '../../forms/validators.ts';
import { trimModel } from '../../models/helpers.ts';
import ModelInput from '../model-input/ModelInput.vue';

// mounted when it opens, so it always starts from what is stored then
const props = defineProps<{
    /** The agent whose model it sets; absent for the default model. */
    agent?: string;
    providers: readonly string[];
}>();

const emit = defineEmits<{ close: []; saved: [model: string | undefined] }>();

const { client } = useAppContext();
const translate = useTranslateSync();
const t = useTranslationsForNamespace(TranslatorTranslationNamespace.MODEL, [
    { key: TranslatorTranslationModelKey.APPLIES_AGENT },
    { key: TranslatorTranslationModelKey.APPLIES_DEFAULT },
    { key: TranslatorTranslationModelKey.CHANGE_ACTION },
    { key: TranslatorTranslationModelKey.DEFAULT },
    { key: TranslatorTranslationModelKey.DEFAULT_TARGET },
    { key: TranslatorTranslationModelKey.NONE },
    { key: TranslatorTranslationModelKey.USE_NONE },
]);
const actions = useTranslationsForNamespace(TranslatorTranslationNamespace.ACTION, [
    { key: TranslatorTranslationActionKey.CANCEL },
    { key: TranslatorTranslationActionKey.SAVE },
]);
const text = (key: TranslatorTranslationModelKey, data: Record<string, unknown>) => translate({
    namespace: TranslatorTranslationNamespace.MODEL,
    key,
    data,
});

/** The model in effect when it was last read; `revision` only of a stored one. */
type Current = {
    model?: string;
    object?: true;
    overridden?: string;
    revision?: string;
};

const current = shallowRef<Current>();
const form = reactive({ model: '' });
/** The text of the model in effect; a model object has none. */
const draft = computed(() => (current.value?.object ? '' : current.value?.model ?? ''));
// an unchanged model is not stored: the agent would stop following its code or the default
const isEdited = computed(() => current.value !== undefined && trimModel(form.model) !== draft.value);
const rules = new Container<{ model: string }>();

rules.mount('model', isModel(text(TranslatorTranslationModelKey.INVALID, { max: MODEL_STRING_MAX_LENGTH })));

const v = useValidup(rules, form, { lazy: true });
const error = ref<string>();
const conflict = ref(false);
const busy = ref(false);

const title = computed(() => (props.agent ? text(TranslatorTranslationModelKey.DIALOG_TITLE, { name: props.agent }) : t.default));
const resetLabel = computed(() => (current.value?.overridden ?
    text(TranslatorTranslationModelKey.USE_AGAIN, { model: current.value.overridden }) :
    t.useNone));

async function read(): Promise<Current> {
    if (props.agent === undefined) {
        return (await client.model.getMany()).default;
    }

    const { data } = await client.agent.getSettings(props.agent);
    const setting = data.find((entry) => entry.name === AgentSettingName.MODEL);

    return {
        ...(typeof setting?.value === 'string' && { model: setting.value }),
        ...(setting?.object && { object: true }),
        ...(typeof setting?.overridden === 'string' && { overridden: setting.overridden }),
        ...(setting?.revision && { revision: setting.revision }),
    };
}

/** One request at a time; a refusal shows in the dialog and keeps what was typed. */
async function attempt(run: () => Promise<void>): Promise<void> {
    if (busy.value) {
        return;
    }

    busy.value = true;
    error.value = undefined;
    conflict.value = false;
    v.setExternalIssues([]);

    try {
        await run();
    } catch (e) {
        const issue = modelIssueOf(e);

        if (issue) {
            v.setExternalIssues([issue]);
        } else {
            error.value = refusalText(e, t.changeAction, Permission.AGENT_WRITE, props.agent ?? t.defaultTarget, translate);
        }
    } finally {
        busy.value = false;
    }
}

/** Stores `model`, or removes the stored one (`null`), unless somebody changed it since it was read. */
async function write(model: string | null): Promise<void> {
    const revision = current.value?.revision;
    const seen = revision === undefined ? {} : { revision };

    try {
        if (props.agent !== undefined) {
            await client.agent.saveSettings(props.agent, {
                changes: [{
                    name: AgentSettingName.MODEL,
                    value: model,
                    ...seen,
                }],
            });
        } else if (model === null) {
            await client.model.deleteDefault(revision);
        } else {
            await client.model.saveDefault({ model, ...seen });
        }
    } catch (e) {
        if (!isSettingConflict(e)) {
            throw e;
        }

        current.value = await read();
        conflict.value = true;

        return;
    }

    emit('saved', model ?? current.value?.overridden);
    emit('close');
}

async function submit(): Promise<void> {
    if (!isEdited.value) {
        return;
    }

    await attempt(async () => {
        const checked = await v.$validate();

        if (checked.success) {
            await write(checked.data.model);
        }
    });
}

void attempt(async () => {
    current.value = await read();
    form.model = draft.value;
});
</script>

<template>
    <VCModal
        :open="true"
        @update:open="!$event && emit('close')"
    >
        <VCModalContent class="ch-modal ch-card">
            <form
                class="ch-model-dialog"
                novalidate
                data-testid="model-dialog"
                @submit.prevent="submit"
            >
                <VCModalTitle class="ch-display">
                    {{ title }}
                </VCModalTitle>
                <VCModalDescription>
                    {{ agent ? t.appliesAgent : t.appliesDefault }}
                </VCModalDescription>
                <IFieldValidation
                    v-slot="{ value: validation }"
                    :field="v.fields.model"
                >
                    <ModelInput
                        v-model="v.fields.model.$model.value"
                        :providers="providers"
                        :validation="validation"
                        :disabled="!current || busy"
                    />
                </IFieldValidation>
                <p
                    v-if="current?.object"
                    class="ch-hint"
                >
                    {{ text(TranslatorTranslationModelKey.OBJECT, { model: current.model }) }}
                </p>
                <VCButton
                    v-if="current?.revision"
                    type="button"
                    class="ch-btn ch-btn-sm ch-model-reset"
                    :disabled="busy"
                    @click="attempt(() => write(null))"
                >
                    {{ resetLabel }}
                </VCButton>
                <p
                    v-if="conflict && isEdited"
                    class="ch-banner"
                    role="alert"
                >
                    {{ text(TranslatorTranslationModelKey.CONFLICT, { model: current?.model ?? t.none }) }}
                </p>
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
                        @click="emit('close')"
                    >
                        {{ actions.cancel }}
                    </VCButton>
                    <VCButton
                        type="submit"
                        class="ch-btn ch-btn-primary"
                        :disabled="!isEdited"
                        :loading="busy"
                    >
                        {{ actions.save }}
                    </VCButton>
                </div>
            </form>
        </VCModalContent>
    </VCModal>
</template>
