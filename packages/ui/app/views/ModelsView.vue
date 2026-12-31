<script setup lang="ts">
/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { useTranslateSync, useTranslationsForNamespace } from '@ilingo/vue';
import { useAlertDialog, useToast } from '@vuecs/overlays';
import { Permission } from '@chamvi/access';
import {
    TranslatorTranslationActionKey,
    TranslatorTranslationEntityKey,
    TranslatorTranslationFieldKey,
    TranslatorTranslationModelKey,
    TranslatorTranslationNamespace,
} from '@chamvi/i18n';
import { useAppContext } from '@chamvi/ui-kit';
import { computed, shallowRef } from 'vue';
import { RouterLink } from 'vue-router';
import EmptyState from '../components/empty-state/EmptyState.vue';
import ModelDialog from '../components/model-dialog/ModelDialog.vue';
import PageHead from '../components/page-head/PageHead.vue';
import SourceTag from '../components/source-tag/SourceTag.vue';
import { refusalText } from '../errors/helpers.ts';
import { useModels } from '../models/composables.ts';
import { MODEL_PROVIDER_TYPE, MODEL_SOURCE_LABELS } from '../models/constants.ts';
import { providerIssue } from '../models/helpers.ts';
import { RouteName } from '../router/constants.ts';

const context = useAppContext();
const { client, session } = context;
const confirm = useAlertDialog();
const toast = useToast();
const {
    models,
    agents,
    error,
    refresh,
} = useModels(context);

const translate = useTranslateSync();
const t = useTranslationsForNamespace(TranslatorTranslationNamespace.MODEL, [
    { key: TranslatorTranslationModelKey.ADD_PROVIDER },
    { key: TranslatorTranslationModelKey.AGENTS_EMPTY },
    { key: TranslatorTranslationModelKey.CHANGE_ACTION },
    { key: TranslatorTranslationModelKey.DEFAULT },
    { key: TranslatorTranslationModelKey.DEFAULT_TARGET },
    { key: TranslatorTranslationModelKey.LEDE },
    { key: TranslatorTranslationModelKey.MODEL_FOR_NEW_RUNS },
    { key: TranslatorTranslationModelKey.NAME },
    { key: TranslatorTranslationModelKey.NONE },
    { key: TranslatorTranslationModelKey.NOT_REGISTERED },
    { key: TranslatorTranslationModelKey.PROVIDERS },
    { key: TranslatorTranslationModelKey.PROVIDERS_EMPTY },
    { key: TranslatorTranslationModelKey.READ_ACTION },
    { key: TranslatorTranslationModelKey.SET_BY },
    { key: TranslatorTranslationModelKey.STATUS_CONFIGURED },
    { key: TranslatorTranslationModelKey.STATUS_PROBLEM },
]);
const entities = useTranslationsForNamespace(TranslatorTranslationNamespace.ENTITY, [
    { key: TranslatorTranslationEntityKey.MODEL },
    { key: TranslatorTranslationEntityKey.AGENT },
]);
const agentColumn = useTranslationsForNamespace(TranslatorTranslationNamespace.ENTITY, [{ key: TranslatorTranslationEntityKey.AGENT, count: 1 }]);
const fields = useTranslationsForNamespace(TranslatorTranslationNamespace.FIELD, [
    { key: TranslatorTranslationFieldKey.STATUS },
    { key: TranslatorTranslationFieldKey.TYPE },
]);
const actions = useTranslationsForNamespace(TranslatorTranslationNamespace.ACTION, [
    { key: TranslatorTranslationActionKey.CHANGE },
    { key: TranslatorTranslationActionKey.KEEP },
    { key: TranslatorTranslationActionKey.RESET },
]);
const text = (key: TranslatorTranslationModelKey, data: Record<string, unknown>) => translate({
    namespace: TranslatorTranslationNamespace.MODEL,
    key,
    data,
});

// an upper bound: the create route decides
const canAdd = computed(() => session.allowed(Permission.CONNECTION_CREATE));
const errorText = computed(() => {
    if (!error.value) {
        return undefined;
    }

    // a refusal next to the models is of the agents, whose permission may be for some of them only
    return models.value && error.value.status === 403 ?
        text(TranslatorTranslationModelKey.AGENTS_FORBIDDEN, { permission: Permission.RUN_READ }) :
        refusalText(error.value, t.readAction, Permission.AGENT_WRITE, t.defaultTarget, translate);
});
// once both answered; without the agents (another permission) the rest still works
const shown = computed(() => (agents.value || error.value ? models.value : undefined));
const providerNames = computed(() => (models.value?.providers ?? []).map((provider) => provider.name));

function issueText(model: string | undefined, object: boolean | undefined): string | undefined {
    const issue = providerIssue(model, models.value?.providers ?? [], object);

    if (!issue) {
        return undefined;
    }

    return issue.problem === undefined ?
        text(TranslatorTranslationModelKey.PROVIDER_MISSING, { name: issue.name }) :
        text(TranslatorTranslationModelKey.PROVIDER_PROBLEM, { name: issue.name, problem: issue.problem });
}

const defaultIssue = computed(() => issueText(models.value?.default.model, models.value?.default.object));
const rows = computed(() => (agents.value ?? []).map(({ name, model }) => ({
    name,
    model,
    issue: issueText(model?.ref, model?.object),
})));
const retired = computed(() => (models.value?.agents ?? []).filter((agent) => !agent.registered));

/** What the open dialog sets the model of: an agent, or without one the default. */
const editing = shallowRef<{ agent?: string }>();

function onSaved(model: string | undefined): void {
    const agent = editing.value?.agent;
    const data = { name: agent, model: model ?? t.none };

    toast.add({
        title: text(agent === undefined ? TranslatorTranslationModelKey.SAVED_DEFAULT : TranslatorTranslationModelKey.SAVED, data),
        color: 'success',
    });
    void refresh();
}

/** Drops everything stored of an agent the app does not register. */
async function reset(name: string): Promise<void> {
    const ok = await confirm({
        title: text(TranslatorTranslationModelKey.REMOVE_QUESTION, { name }),
        description: text(TranslatorTranslationModelKey.REMOVE_DESCRIPTION, { name }),
        confirmLabel: actions.reset,
        cancelLabel: actions.keep,
        tone: 'primary',
    });

    if (!ok) {
        return;
    }

    try {
        const { data, registered } = await client.agent.getSettings(name);

        // registered since the question was asked: its settings apply again, so the list shows it instead
        if (!registered) {
            await client.agent.saveSettings(name, {
                changes: data.filter((setting) => setting.revision !== undefined).map((setting) => ({
                    name: setting.name,
                    value: null,
                    revision: setting.revision,
                })),
            });
        }
    } catch (e) {
        toast.add({ title: refusalText(e, t.changeAction, Permission.AGENT_WRITE, name, translate), color: 'error' });
    }

    await refresh();
}
</script>

<template>
    <PageHead
        :title="entities.model"
        :lede="t.lede"
    />

    <div
        v-if="errorText"
        class="ch-card ch-notice ch-load-issues"
        data-testid="models-error"
    >
        {{ errorText }}
    </div>

    <template v-if="shown">
        <section
            class="ch-card ch-model-default"
            data-testid="model-default"
        >
            <div class="ch-model-default-text">
                <span class="ch-field-label">{{ t.default }}</span>
                <span class="ch-model-name">{{ shown.default.model ?? t.none }}</span>
                <span
                    v-if="shown.default.overridden"
                    class="ch-hint"
                >{{ text(TranslatorTranslationModelKey.INSTEAD_OF, { model: shown.default.overridden }) }}</span>
                <span
                    v-if="defaultIssue"
                    class="ch-err-line"
                >{{ defaultIssue }}</span>
            </div>
            <VCButton
                class="ch-btn"
                @click="editing = {}"
            >
                {{ actions.change }}
            </VCButton>
        </section>

        <section
            v-if="agents || retired.length > 0"
            class="ch-card ch-panel ch-model-table"
        >
            <div class="ch-panel-head">
                <h3>{{ entities.agent }}</h3>
                <span>{{ rows.length + retired.length }}</span>
            </div>
            <EmptyState
                v-if="rows.length + retired.length === 0"
                icon="agents"
                :title="t.agentsEmpty"
            />
            <div
                v-else
                class="ch-table-wrap"
            >
                <table class="ch-t ch-stack">
                    <thead>
                        <tr>
                            <th>{{ agentColumn.agent }}</th>
                            <th>{{ t.modelForNewRuns }}</th>
                            <th>{{ t.setBy }}</th>
                            <th />
                        </tr>
                    </thead>
                    <tbody>
                        <tr
                            v-for="{ name, model, issue } in rows"
                            :key="name"
                            :data-agent="name"
                        >
                            <td :data-label="agentColumn.agent">
                                <RouterLink :to="{ name: RouteName.AGENT, params: { name } }">
                                    {{ name }}
                                </RouterLink>
                            </td>
                            <td :data-label="t.modelForNewRuns">
                                <span class="ch-model-name">{{ model?.ref ?? t.none }}</span>
                                <div
                                    v-if="model?.overridden"
                                    class="ch-hint"
                                >
                                    {{ text(TranslatorTranslationModelKey.INSTEAD_OF, { model: model.overridden }) }}
                                </div>
                                <div
                                    v-if="issue"
                                    class="ch-err-line"
                                >
                                    {{ issue }}
                                </div>
                            </td>
                            <td :data-label="t.setBy">
                                <SourceTag
                                    v-if="model"
                                    :source="model.source"
                                />
                            </td>
                            <td class="ch-t-action">
                                <VCButton
                                    class="ch-btn ch-btn-sm"
                                    :aria-label="`${actions.change} ${name}`"
                                    @click="editing = { agent: name }"
                                >
                                    {{ actions.change }}
                                </VCButton>
                            </td>
                        </tr>
                        <tr
                            v-for="{ agent, model } in retired"
                            :key="`retired:${agent}`"
                            :data-agent="agent"
                        >
                            <td :data-label="agentColumn.agent">
                                <RouterLink :to="{ name: RouteName.AGENT_SETTINGS, params: { name: agent } }">
                                    {{ agent }}
                                </RouterLink>
                            </td>
                            <td :data-label="t.modelForNewRuns">
                                <span class="ch-mono ch-muted">{{ model ?? '—' }}</span>
                            </td>
                            <td :data-label="t.setBy">
                                <span class="ch-tag">{{ t.notRegistered }}</span>
                            </td>
                            <td class="ch-t-action">
                                <VCButton
                                    class="ch-btn ch-btn-sm"
                                    :aria-label="`${actions.reset} ${agent}`"
                                    @click="reset(agent)"
                                >
                                    {{ actions.reset }}
                                </VCButton>
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>
        </section>

        <section
            class="ch-card ch-panel"
            data-testid="providers"
        >
            <div class="ch-panel-head">
                <h3>{{ t.providers }}</h3>
                <RouterLink
                    v-if="canAdd"
                    class="ch-btn ch-btn-sm"
                    data-testid="provider-add"
                    :to="{ name: RouteName.PROVIDER }"
                >
                    {{ t.addProvider }}
                </RouterLink>
            </div>
            <EmptyState
                v-if="shown.providers.length === 0"
                icon="models"
                :title="t.providersEmpty"
            />
            <div
                v-else
                class="ch-table-wrap"
            >
                <table class="ch-t ch-stack">
                    <thead>
                        <tr>
                            <th>{{ t.name }}</th>
                            <th>{{ fields.type }}</th>
                            <th>{{ t.setBy }}</th>
                            <th>{{ fields.status }}</th>
                        </tr>
                    </thead>
                    <tbody>
                        <!-- a stored provider is listed next to a declared one of its name -->
                        <tr
                            v-for="provider in shown.providers"
                            :key="`${provider.name}:${provider.source}`"
                        >
                            <td :data-label="t.name">
                                <RouterLink
                                    v-if="provider.source === 'store'"
                                    class="ch-mono"
                                    :to="{ name: RouteName.PROVIDER, params: { name: `${MODEL_PROVIDER_TYPE}-${provider.name}` } }"
                                >
                                    {{ provider.name }}
                                </RouterLink>
                                <span
                                    v-else
                                    class="ch-model-name"
                                >{{ provider.name }}</span>
                            </td>
                            <td :data-label="fields.type">
                                <span class="ch-mono">{{ provider.type ?? '—' }}</span>
                            </td>
                            <td :data-label="t.setBy">
                                {{ translate(MODEL_SOURCE_LABELS[provider.source]) }}
                            </td>
                            <td :data-label="fields.status">
                                <span :class="['ch-tag', provider.problem ? 'ch-tag-approve' : 'ch-tag-effect']">
                                    {{ provider.problem ? t.statusProblem : t.statusConfigured }}
                                </span>
                                <div
                                    v-if="provider.problem"
                                    class="ch-sub"
                                >
                                    {{ provider.problem }}
                                </div>
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>
        </section>

        <ModelDialog
            v-if="editing"
            :agent="editing.agent"
            :providers="providerNames"
            @saved="onSaved"
            @close="editing = undefined"
        />
    </template>
</template>
