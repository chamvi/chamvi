<script setup lang="ts">
/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { useTranslateSync, useTranslationsForNamespace } from '@ilingo/vue';
import { IFieldValidation } from '@ilingo/validup-vue';
import { useToast } from '@vuecs/overlays';
import { Permission } from '@chamvi/access';
import { AgentSettingName } from '@chamvi/core-kit';
import {
    TranslatorTranslationActionKey,
    TranslatorTranslationAgentSettingKey,
    TranslatorTranslationModelKey,
    TranslatorTranslationNamespace,
} from '@chamvi/i18n';
import { useAppContext } from '@chamvi/ui-kit';
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import { SETTING_TEXTS, UNLIMITED_SETTINGS } from '../../agents/settings/constants.ts';
import { useAgentSettings } from '../../agents/settings/form.ts';
import { settingLabel, settingText } from '../../agents/settings/helpers.ts';
import type { SettingWire } from '../../agents/settings/types.ts';
import { refusalText } from '../../errors/helpers.ts';
import { RouteName } from '../../router/constants.ts';
import ModelInput from '../model-input/ModelInput.vue';
import SourceTag from '../source-tag/SourceTag.vue';

// mounted once per agent (the caller keys it by the name)
const props = defineProps<{ agent: string }>();

const { client } = useAppContext();
const toast = useToast();
const form = useAgentSettings(client, props.agent);
const {
    view,
    settings,
    providers,
    loadError,
    resets,
    busy,
    conflict,
    error,
    isDirty,
    v,
} = form;

const translate = useTranslateSync();
const name = computed(() => props.agent);
const t = useTranslationsForNamespace(TranslatorTranslationNamespace.AGENT_SETTING, [
    { key: TranslatorTranslationAgentSettingKey.APPLIES },
    { key: TranslatorTranslationAgentSettingKey.CHANGE_ACTION },
    { key: TranslatorTranslationAgentSettingKey.CONFLICT },
    { key: TranslatorTranslationAgentSettingKey.EMPTY, data: { name } },
    { key: TranslatorTranslationAgentSettingKey.IGNORED },
    { key: TranslatorTranslationAgentSettingKey.MINUTES },
    { key: TranslatorTranslationAgentSettingKey.NOT_FOUND, data: { name } },
    { key: TranslatorTranslationAgentSettingKey.NO_LIMIT },
    { key: TranslatorTranslationAgentSettingKey.RESET_PENDING },
    { key: TranslatorTranslationAgentSettingKey.SAVED, data: { name } },
    { key: TranslatorTranslationAgentSettingKey.UNREGISTERED, data: { name } },
]);
const actions = useTranslationsForNamespace(TranslatorTranslationNamespace.ACTION, [
    { key: TranslatorTranslationActionKey.CANCEL },
    { key: TranslatorTranslationActionKey.RESET },
    { key: TranslatorTranslationActionKey.SAVE },
    { key: TranslatorTranslationActionKey.UNDO },
]);

const refusal = (e: unknown) => refusalText(e, t.changeAction, Permission.AGENT_WRITE, props.agent, translate);
const loadErrorText = computed(() => {
    if (!loadError.value) {
        return undefined;
    }

    return loadError.value.status === 404 ? t.notFound : refusal(loadError.value);
});

const labelOf = (setting: SettingWire) => settingLabel(setting.name, translate);
const hintOf = (setting: SettingWire) => {
    const hint = SETTING_TEXTS[setting.name as AgentSettingName]?.hint;

    return hint && translate(hint);
};
const valueText = (key: TranslatorTranslationAgentSettingKey, setting: SettingWire, value: SettingWire['value']) => translate({
    namespace: TranslatorTranslationNamespace.AGENT_SETTING,
    key,
    data: { value: settingText(setting.name, value, translate) },
});
const objectText = (setting: SettingWire) => translate({
    namespace: TranslatorTranslationNamespace.MODEL,
    key: TranslatorTranslationModelKey.OBJECT,
    data: { model: setting.value },
});
const fieldOf = (setting: SettingWire) => v.fields.at<string>(setting.name);
const isUndecided = (setting: SettingWire) => form.isEdited(setting) || resets.value.has(setting.name);

async function submit(): Promise<void> {
    if (await form.save()) {
        toast.add({ title: t.saved, color: 'success' });
    }
}
</script>

<template>
    <div
        v-if="loadErrorText"
        class="ch-card ch-notice"
        data-testid="settings-error"
    >
        {{ loadErrorText }}
    </div>
    <div
        v-else-if="view && settings.length === 0"
        class="ch-card ch-notice"
    >
        {{ t.empty }}
    </div>
    <form
        v-else-if="view"
        class="ch-settings"
        novalidate
        data-testid="agent-settings"
        @submit.prevent="submit"
    >
        <p
            v-if="conflict"
            class="ch-banner"
            role="alert"
        >
            {{ t.conflict }}
        </p>
        <p
            v-if="!view.registered"
            class="ch-banner"
        >
            {{ t.unregistered }}
        </p>

        <div class="ch-card">
            <div
                v-for="setting in settings"
                :key="setting.name"
                class="ch-setting"
                role="group"
                :aria-label="labelOf(setting)"
                :data-setting="setting.name"
            >
                <div class="ch-setting-name">
                    <b>{{ labelOf(setting) }}</b>
                    <span class="ch-hint">{{ hintOf(setting) }}</span>
                </div>

                <span
                    v-if="!form.isEditable(setting)"
                    class="ch-mono"
                >{{ settingText(setting.name, setting.value, translate) }}</span>
                <IFieldValidation
                    v-else
                    v-slot="{ value: validation }"
                    :field="fieldOf(setting)"
                >
                    <div v-if="setting.name === AgentSettingName.MODEL">
                        <ModelInput
                            v-model="fieldOf(setting).$model.value"
                            :providers="providers"
                            :validation="validation"
                            :disabled="busy || resets.has(setting.name)"
                        />
                        <p
                            v-if="setting.object"
                            class="ch-hint"
                        >
                            {{ objectText(setting) }}
                        </p>
                    </div>
                    <VCFormGroup
                        v-else
                        :validation="validation"
                    >
                        <div class="ch-setting-control">
                            <VCFormInput
                                v-model="fieldOf(setting).$model.value"
                                class="ch-mono"
                                inputmode="decimal"
                                autocomplete="off"
                                :name="setting.name"
                                :aria-label="labelOf(setting)"
                                :placeholder="UNLIMITED_SETTINGS.includes(setting.name) ? t.noLimit : undefined"
                                :disabled="busy || resets.has(setting.name)"
                            />
                            <span
                                v-if="setting.name === AgentSettingName.TIMEOUT_MS"
                                class="ch-hint"
                            >{{ t.minutes }}</span>
                        </div>
                    </VCFormGroup>
                </IFieldValidation>

                <div class="ch-setting-source">
                    <span
                        v-if="setting.ignored"
                        class="ch-tag"
                    >{{ t.ignored }}</span>
                    <SourceTag
                        v-else
                        :source="setting.source"
                        overridden
                    />
                    <template v-if="setting.revision">
                        <span
                            v-if="resets.has(setting.name)"
                            class="ch-hint"
                        >{{ t.resetPending }}</span>
                        <button
                            type="button"
                            class="ch-btn ch-btn-sm ch-btn-ghost"
                            :aria-label="`${resets.has(setting.name) ? actions.undo : actions.reset} ${labelOf(setting)}`"
                            :disabled="busy"
                            @click="form.reset(setting.name, !resets.has(setting.name))"
                        >
                            {{ resets.has(setting.name) ? actions.undo : actions.reset }}
                        </button>
                    </template>
                    <span
                        v-if="setting.overridden !== undefined"
                        class="ch-hint ch-setting-note"
                    >{{ valueText(TranslatorTranslationAgentSettingKey.INSTEAD_OF, setting, setting.overridden) }}</span>
                    <b
                        v-if="conflict && isUndecided(setting)"
                        class="ch-hint ch-setting-note ch-setting-now"
                    >{{ valueText(TranslatorTranslationAgentSettingKey.NOW, setting, setting.value) }}</b>
                </div>
            </div>
        </div>

        <p
            v-if="error"
            class="ch-form-err"
            role="alert"
        >
            {{ refusal(error) }}
        </p>
        <div class="ch-settings-foot">
            <p class="ch-hint">
                {{ t.applies }}
            </p>
            <RouterLink
                class="ch-btn"
                :to="{ name: RouteName.AGENT, params: { name: agent } }"
            >
                {{ actions.cancel }}
            </RouterLink>
            <VCButton
                type="submit"
                class="ch-btn ch-btn-primary"
                :disabled="!isDirty"
                :loading="busy"
            >
                {{ actions.save }}
            </VCButton>
        </div>
    </form>
</template>
