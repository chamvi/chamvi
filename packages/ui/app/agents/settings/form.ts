/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { useTranslateSync } from '@ilingo/vue';
import { useValidup } from '@validup/vue';
import { MODEL_STRING_MAX_LENGTH } from '@chamvi/core-kit';
import type { AgentSettingChangeBody } from '@chamvi/core-kit';
import { TranslatorTranslationModelKey, TranslatorTranslationNamespace } from '@chamvi/i18n';
import { asApiError } from '@chamvi/http-kit';
import type { AgentSettingsWire, ApiError } from '@chamvi/http-kit';
import type { AppContext } from '@chamvi/ui-kit';
import { Container, defineValidator } from 'validup';
import {
    computed,
    reactive,
    ref,
    shallowRef,
    watch,
} from 'vue';
import {
    isSettingConflict,
    modelIssueOf,
    settingDraft,
    trimDraft,
} from './helpers.ts';
import type { SettingWire } from './types.ts';
import { isSameLimit, isSettingDraft } from './validators.ts';

/**
 * The form of an agent's settings: read once, never polled, so nothing
 * replaces an edited field. A save sends the edited fields and the pending
 * resets, each with the revision it was read at. When somebody changed one
 * of them meanwhile, the stored settings are read again under the edits.
 */
export function useAgentSettings({ client, models }: Pick<AppContext, 'client' | 'models'>, agent: string) {
    const translate = useTranslateSync();
    const view = shallowRef<AgentSettingsWire>();
    /** The names of the providers; undefined when this principal may not list them. */
    const providers = computed(() => models.view.value?.providers.map((provider) => provider.name));
    const loadError = shallowRef<ApiError>();
    /** The text of every field, by setting name. */
    const values = reactive<Record<string, string>>({});
    /** The settings the next save resets. */
    const resets = ref<ReadonlySet<string>>(new Set());
    const busy = ref(false);
    /** A refused save without a field to show it at. */
    const error = shallowRef<unknown>();

    const settings = computed(() => view.value?.data ?? []);
    // every setting of an agent that is not registered is ignored
    const isEditable = (setting: SettingWire) => !setting.ignored;
    const isEdited = (setting: SettingWire) => {
        const draft = trimDraft(setting.name, values[setting.name] ?? '');

        return isEditable(setting) &&
            !resets.value.has(setting.name) &&
            draft !== settingDraft(setting) &&
            !isSameLimit(setting.name, draft, setting.value);
    };
    const isDirty = computed(() => settings.value.some((setting) => isEdited(setting) || resets.value.has(setting.name)));

    /** Somebody else changed one of the settings since they were read, and there still is something to save over it. */
    const conflict = ref(false);

    // an edit after that starts from the stored values
    watch(isDirty, (dirty) => {
        if (!dirty) {
            conflict.value = false;
        }
    });

    const container = computed(() => {
        const rules = new Container<Record<string, unknown>>();
        const invalidModel = translate({
            namespace: TranslatorTranslationNamespace.MODEL,
            key: TranslatorTranslationModelKey.INVALID,
            data: { max: MODEL_STRING_MAX_LENGTH },
        });

        for (const setting of settings.value) {
            const validator = isSettingDraft(setting.name, invalidModel);

            // a value nobody edited is not sent, so it is not checked either
            rules.mount(setting.name, defineValidator({ run: (ctx) => (isEdited(setting) ? validator.run(ctx) : undefined) }));
        }

        return rules;
    });
    const v = useValidup(container, values);

    /** Takes over what is stored; `keep` leaves the edits and the resets that still have something to reset. */
    function show(next: AgentSettingsWire, keep: boolean): void {
        const edited = new Set(keep ? settings.value.filter(isEdited).map((setting) => setting.name) : []);
        const pending = keep ? next.data.filter((setting) => setting.revision && resets.value.has(setting.name)) : [];

        for (const setting of next.data) {
            if (!edited.has(setting.name)) {
                values[setting.name] = settingDraft(setting);
            }
        }

        resets.value = new Set(pending.map((setting) => setting.name));
        view.value = next;
    }

    async function load(): Promise<void> {
        try {
            // the providers concern every agent: without them the model is typed as one text
            const [stored] = await Promise.all([client.agent.getSettings(agent), models.refresh()]);

            show(stored, false);
        } catch (e) {
            loadError.value = asApiError(e);
        }
    }

    function reset(name: string, pending: boolean): void {
        const next = new Set(resets.value);

        if (pending) {
            next.add(name);
        } else {
            next.delete(name);
        }

        resets.value = next;
    }

    function changesOf(parsed: Record<string, unknown>): AgentSettingChangeBody[] {
        return settings.value.filter((setting) => isEdited(setting) || resets.value.has(setting.name)).map((setting) => ({
            name: setting.name,
            value: resets.value.has(setting.name) ? null : parsed[setting.name] as AgentSettingChangeBody['value'],
            ...(setting.revision && { revision: setting.revision }),
        }));
    }

    /** Whether everything was saved; a refusal keeps the edits. */
    async function save(): Promise<boolean> {
        if (busy.value || !isDirty.value) {
            return false;
        }

        busy.value = true;
        error.value = undefined;
        v.setExternalIssues([]);

        try {
            const checked = await v.$validate();

            if (!checked.success) {
                return false;
            }

            show(await client.agent.saveSettings(agent, { changes: changesOf(checked.data) }), false);
            v.$reset();

            return true;
        } catch (e) {
            await refuse(e);

            return false;
        } finally {
            busy.value = false;
        }
    }

    async function refuse(cause: unknown): Promise<void> {
        const issue = modelIssueOf(cause);

        if (issue) {
            v.setExternalIssues([issue]);
        } else if (isSettingConflict(cause)) {
            try {
                show(await client.agent.getSettings(agent), true);
                conflict.value = isDirty.value;
            } catch (e) {
                error.value = e;
            }
        } else {
            error.value = cause;
        }
    }

    void load();

    return {
        view,
        settings,
        providers,
        loadError,
        resets,
        busy,
        conflict,
        error,
        isDirty,
        isEditable,
        isEdited,
        v,
        reset,
        save,
    };
}
