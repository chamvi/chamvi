<script setup lang="ts">
/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ITranslateT, useTranslateSync, useTranslationsForNamespace  } from '@ilingo/vue';
import { Permission } from '@chamvi/access';
import {
    TranslatorTranslationActionKey,
    TranslatorTranslationCommonKey,
    TranslatorTranslationConnectionKey,
    TranslatorTranslationFieldKey,
    TranslatorTranslationNamespace,
} from '@chamvi/i18n';
import { IFieldValidation } from '@ilingo/validup-vue';
import {
    VCFormGroup,
    VCFormInput,
    VCFormSelect,
    VCFormTextarea,
} from '@vuecs/forms';
import { CONNECTION_FORM_ACCOUNT_KEY } from '@chamvi/core-kit';
import { asApiError, retryDelayOf } from '@chamvi/http-kit';
import type { ConnectionSettingsWire, ConnectionWire } from '@chamvi/http-kit';
import type { FormOption } from '@vuecs/forms';
import {
    computed,
    nextTick,
    onScopeDispose,
    ref,
    shallowRef,
    watch,
} from 'vue';
import { useAppContext } from '../../../core/context/module.ts';
import { documentVisibility } from '../../../core/polling/helpers.ts';
import { createPoller } from '../../../core/polling/module.ts';
import ConnectionRepair from './ConnectionRepair.vue';
import { BOT_START_FOLLOW_MS, CONNECTIONS_POLL_MS } from './constants.ts';
import { useConnectionForm } from './form.ts';
import { connectionProblem } from './helpers.ts';
import type { ConnectionCreated, ConnectionDeleted, ConnectionFormField } from './types.ts';
import { isRequiredField } from './validators.ts';

// mounted once per connection name (the caller keys it by the name)
const props = defineProps<{
    /** The connection to edit; absent adds an account of the type. */
    name?: string;
    type: string;
    /** A section under the connection's `ConnectionPanel`, which has the page's heading. */
    embedded?: boolean;
    /** The section's title, with `embedded`. */
    title?: string;
    /** What a connection without any configuration cannot do; default the generic notice. */
    unconfiguredText?: string;
    /**
     * The connection runs a bot that logs in: a change counts as applied only
     * once the bot is connected, and saving again retries one that gave up
     * (the provider offers `wantsRetry`).
     */
    bot?: boolean;
    /** What else a delete breaks, asked before each confirmation and shown in it; must not reject. */
    describeDelete?: () => Promise<string | undefined>;
}>();

const emit = defineEmits<{
    /** The shown configuration was replaced after the first load: saved, read again or applied. */
    changed: [];
    created: [result: ConnectionCreated];
    deleted: [result: ConnectionDeleted];
}>();

const { client, session } = useAppContext();
const translate = useTranslateSync();
const connectionNamespace = TranslatorTranslationNamespace.CONNECTION;
const t = useTranslationsForNamespace(TranslatorTranslationNamespace.CONNECTION, [
    { key: TranslatorTranslationConnectionKey.SAVED },
    { key: TranslatorTranslationConnectionKey.APPLYING },
    { key: TranslatorTranslationConnectionKey.APPLIED },
    { key: TranslatorTranslationConnectionKey.BOT_FAILED },
    { key: TranslatorTranslationConnectionKey.BOT_RETRY },
    { key: TranslatorTranslationConnectionKey.BOT_STARTING },
    { key: TranslatorTranslationConnectionKey.BOT_UNSEEN },
    { key: TranslatorTranslationConnectionKey.REPAIR_DONE },
    { key: TranslatorTranslationConnectionKey.ACCOUNT_ID_HINT },
    { key: TranslatorTranslationConnectionKey.VALUE_LOCKED },
    { key: TranslatorTranslationConnectionKey.VALUE_SET_IN_CODE },
    { key: TranslatorTranslationConnectionKey.VALUE_SET },
    { key: TranslatorTranslationConnectionKey.VALUE_NOT_SET },
    { key: TranslatorTranslationConnectionKey.CLEAR_SECRET_QUESTION },
    // shown after the clear question, whose component ends without the space between them
    { key: TranslatorTranslationConnectionKey.CLEAR_STOPS_NEXT_START },
    { key: TranslatorTranslationConnectionKey.LIST_HINT },
    { key: TranslatorTranslationConnectionKey.STALE },
    { key: TranslatorTranslationConnectionKey.TEST_TITLE },
    { key: TranslatorTranslationConnectionKey.TEST_OK },
    { key: TranslatorTranslationConnectionKey.TEST_FAILED },
    { key: TranslatorTranslationConnectionKey.DELETE_QUESTION },
]);
const fieldText = useTranslationsForNamespace(TranslatorTranslationNamespace.FIELD, [
    { key: TranslatorTranslationFieldKey.ACCOUNT_ID },
]);
const actions = useTranslationsForNamespace(TranslatorTranslationNamespace.ACTION, [
    { key: TranslatorTranslationActionKey.KEEP_CURRENT },
    { key: TranslatorTranslationActionKey.REPLACE },
    { key: TranslatorTranslationActionKey.CLEAR },
    { key: TranslatorTranslationActionKey.KEEP_SECRET },
    { key: TranslatorTranslationActionKey.CLEAR_SECRET },
    { key: TranslatorTranslationActionKey.RELOAD_VALUES },
    { key: TranslatorTranslationActionKey.SAVE },
    { key: TranslatorTranslationActionKey.TEST },
    { key: TranslatorTranslationActionKey.DELETE },
    { key: TranslatorTranslationActionKey.KEEP_ACCOUNT },
    { key: TranslatorTranslationActionKey.DELETE_ACCOUNT },
]);
const common = useTranslationsForNamespace(TranslatorTranslationNamespace.COMMON, [
    { key: TranslatorTranslationCommonKey.YES },
    { key: TranslatorTranslationCommonKey.NO },
]);
/** What the last save answered: only its view starts the following of a bot, never one that was just read. */
let savedView: ConnectionSettingsWire | undefined;
const form = useConnectionForm(client, {
    ...(props.name === undefined ? {} : { name: props.name }),
    type: props.type,
    onCreated: (result) => emit('created', result),
    onDeleted: (result) => emit('deleted', result),
    onSaved: (answer) => {
        savedView = answer;
    },
    describeDelete: async () => props.describeDelete?.(),
});
const {
    definition,
    view,
    loaded,
    loadError,
    fields,
    v,
    replacing,
    busy,
    formError,
    testResult,
    confirmation,
    confirmError,
    stale,
    wasReset,
    quiet,
    rebindNotice,
} = form;

const adding = computed(() => props.name === undefined);
const problem = computed(() => {
    if (!view.value) {
        return undefined;
    }

    return (view.value.state === 'not_configured' ? props.unconfiguredText : undefined) ?? connectionProblem(view.value, translate);
});

watch(view, (_next, previous) => {
    if (previous) {
        emit('changed');
    }
});

/** The view that ended a wait for the app to apply a change; a later save or reload replaces the view. */
const applied = shallowRef<ConnectionSettingsWire>();
/** With `bot`: its live status as last read; undefined while a change is on its way. */
const botStatus = shallowRef<ConnectionWire['status']>();
/**
 * With `bot`, after a change was applied: `starting` until it connects or gives up, `unseen` once that took
 * longer than BOT_START_FOLLOW_MS or its status could not be read, which ends the following.
 */
const botStart = shallowRef<'starting' | 'unseen'>();
/** When `starting` began, and what ends it then, however long the next poll takes. */
let startedAt = 0;
let startTimer: ReturnType<typeof setTimeout> | undefined;

/** The bot is not connected yet: `starting` begins or goes on, until its time is up. */
function followBotStart(): void {
    if (botStart.value === undefined) {
        startedAt = Date.now();
        clearTimeout(startTimer);
        startTimer = setTimeout(() => {
            // a hidden page reads nothing: the poll made once it is shown again decides
            if (botStart.value === 'starting' && !documentVisibility()?.hidden()) {
                botStart.value = 'unseen';
            }
        }, BOT_START_FOLLOW_MS);
        botStart.value = 'starting';
    } else if (Date.now() - startedAt >= BOT_START_FOLLOW_MS) {
        botStart.value = 'unseen';
    }
}

const isSameVersion = (a: ConnectionSettingsWire, b: ConnectionSettingsWire) => a.revision === b.revision && a.generation === b.generation;

/**
 * The bot's status in the process that answered; undefined where none runs (another replica), which says nothing.
 * A replica that has not loaded the stored change yet still has the previous bot: the new one is yet to start there.
 */
async function readBotStatus(name: string): Promise<ConnectionWire['status'] | undefined> {
    const {
        live,
        pending,
        status,
    } = await client.connection.getOne(name);

    if (live === false) {
        return undefined;
    }

    return pending ? 'connecting' : status;
}

/** `held_elsewhere` is no start: another process runs the bot and applies the change itself, so there is nothing to wait for here. */
const isStarting = (status: ConnectionWire['status'] | undefined) => status === 'connecting' || status === 'disconnected';

const notice = computed(() => {
    if (wasReset.value) {
        return t.repairDone;
    }

    if (view.value?.restartRequired) {
        return t.saved;
    }

    if (view.value?.applying) {
        return t.applying;
    }

    if (botStart.value) {
        return botStart.value === 'starting' ? t.botStarting : t.botUnseen;
    }

    if (botStatus.value === 'failed') {
        return undefined;
    }

    // a change the app refused shows its problem instead
    return view.value && view.value === applied.value && !problem.value ? t.applied : undefined;
});

/**
 * Reads the connection again until its change is applied (and its bot connected, gave up or took too long), also after a fallback
 * to the restart notice, since the app goes on trying; the edits in the form stay.
 */
const applyingPoller = createPoller(async () => {
    const before = view.value;

    if (props.name === undefined || !before || busy.value) {
        return undefined;
    }

    let next: ConnectionSettingsWire;
    let status: ConnectionWire['status'] | undefined;
    let isStatusUnread = false;

    // read before the config: one that still is the followed save then says that no other save's bot was seen
    if (props.bot) {
        try {
            status = await readBotStatus(props.name);
        } catch {
            isStatusUnread = true;
        }
    }

    try {
        next = await client.connection.getConfig(props.name);
    } catch (e) {
        if (botStart.value === 'starting' && view.value === before) {
            followBotStart();
        }

        return retryDelayOf(asApiError(e));
    }

    // a change that is not applied has no bot yet
    if (next.state !== 'configured' || next.applying || next.restartRequired) {
        status = undefined;
        isStatusUnread = false;
    }

    // a save or reload since the request has the newer view
    if (busy.value || view.value !== before) {
        return undefined;
    }

    const same = isSameVersion(next, before);

    // another save landed: the edits must not take on a version they never saw
    if (!same) {
        stale.value = true;
    }

    const applying = next.applying === true;

    botStatus.value = same ? status : undefined;

    if (same && isStarting(status)) {
        followBotStart();
    } else {
        botStart.value = same && isStatusUnread ? 'unseen' : undefined;
    }

    if (
        applying !== (before.applying === true) ||
        next.restartRequired !== before.restartRequired ||
        // a start that failed after the change was applied
        (same && (next.state !== before.state || next.reason !== before.reason))
    ) {
        view.value = same ? next : {
            ...before,
            applying,
            restartRequired: next.restartRequired,
        };
        applied.value = same ? next : undefined;
    }

    return undefined;
}, CONNECTIONS_POLL_MS);

// a bot that gave up shows when the form opens, and one still starting is followed after a save that answers the
// change as applied already; the poller reads the status of a change it follows itself
watch(view, async (next) => {
    if (!props.bot || props.name === undefined || !next || next === applied.value) {
        return;
    }

    botStart.value = undefined;
    botStatus.value = undefined;

    // stale: another save landed, so the bot that runs is not the shown configuration's
    if (stale.value || next.applying || next.restartRequired || next.state !== 'configured') {
        return;
    }

    let status: ConnectionWire['status'] | undefined;
    let isStatusUnread = false;
    let isSuperseded = false;

    try {
        const answer = await readBotStatus(props.name);

        // the outcome of this save only while no other one landed
        isSuperseded = next === savedView && !isSameVersion(await client.connection.getConfig(props.name), next);
        status = answer;
    } catch {
        // only a hint when the form opens: the page shows without it
        isStatusUnread = true;
    }

    if (view.value !== next) {
        return;
    }

    if (isSuperseded) {
        stale.value = true;

        return;
    }

    botStatus.value = status;

    if (next !== savedView) {
        return;
    }

    if (isStarting(status)) {
        applied.value = next;
        followBotStart();
    } else if (isStatusUnread) {
        botStart.value = 'unseen';
    }
});

/** Only a bot that gave up: an `incomplete` connection may be a refusal, which an unchanged save does not try again. */
const retryable = computed(() => canEdit.value && botStatus.value === 'failed');

watch(() => [view.value?.applying === true || botStart.value === 'starting', view.value?.restartRequired === true], ([following, restartRequired]) => {
    if (following) {
        applyingPoller.start();
    } else if (!restartRequired) {
        // a restart notice alone starts nothing: a connection without a reload only ever shows that
        applyingPoller.stop();
    }
});
onScopeDispose(() => {
    applyingPoller.stop();
    clearTimeout(startTimer);
});

// adding: the create verdict was checked before the form opened; editing: an upper bound, a 403 shows inline
const canWrite = computed(() => props.name === undefined || session.allowed(Permission.CONNECTION_WRITE));
const canEdit = computed(() => canWrite.value && (view.value?.editable ?? true));
// an `embedded` form has the session's own reset in the panel above, a bot has no session
const canReset = computed(() => (!props.embedded || props.bot) && view.value?.resettable === true && canWrite.value);
const canTest = computed(() => !adding.value && canWrite.value && definition.value?.testable === true);
const canDelete = computed(() => canWrite.value && view.value?.deletable === true);
const accountId = computed(() => {
    const prefix = `${props.type}-`;

    return props.name?.startsWith(prefix) ? props.name.slice(prefix.length) : props.name;
});
const heading = computed(() => {
    const label = definition.value?.label ?? props.type;
    const heading = (key: TranslatorTranslationConnectionKey) => translate({
        namespace: TranslatorTranslationNamespace.CONNECTION,
        key,
        data: {
            label,
            account: accountId.value,
            name: props.name,
        },
    });

    if (adding.value) {
        return heading(TranslatorTranslationConnectionKey.FORM_HEADING_ADD);
    }

    return heading(definition.value?.multiple ?
        TranslatorTranslationConnectionKey.FORM_HEADING_ACCOUNT :
        TranslatorTranslationConnectionKey.FORM_HEADING);
});

/** A field's validation state; its `$model` writes mark it dirty and drop the server's issue there. */
const fieldOf = (key: string) => v.fields.at<string | undefined>(key);

/** Whether the field shows a control its label can name; a locked or a stored secret's value is plain text. */
const hasControl = (field: ConnectionFormField) => !field.lock &&
    (field.kind !== 'secret' || (canEdit.value && form.showsSecretInput(field)));

const hasHint = (field: ConnectionFormField) => !!field.lock || !!field.description || field.kind === 'list';

/** A select's choices; the select has no empty value, so unset is `null` (an empty draft). */
function choicesOf(field: ConnectionFormField): FormOption[] {
    const choices = field.kind === 'boolean' ?
        [{ value: 'true', label: common.yes }, { value: 'false', label: common.no }] :
        (field.options ?? []).map((option) => ({ value: option, label: option }));

    return [{ value: null, label: t.valueNotSet }, ...choices];
}

function choiceOf(key: string): string | null {
    const draft = fieldOf(key).$model.value;

    return draft === undefined || draft === '' ? null : draft;
}

function choose(key: string, next: unknown): void {
    fieldOf(key).$model.value = next === null || next === undefined ? '' : String(next);
}

// the button that had the focus leaves the DOM: the focus follows into the confirmation and back
const root = ref<globalThis.HTMLElement>();

watch(confirmation, async (open, previous) => {
    await nextTick();

    if (open) {
        root.value?.querySelector<globalThis.HTMLElement>('[data-confirm-keep]')?.focus({ preventScroll: true });
    } else if (previous) {
        const origin = previous.kind === 'clear' ?
            Array.from(root.value?.querySelectorAll<globalThis.HTMLElement>('[data-clear]') ?? [])
                .find((element) => element.dataset.clear === previous.key) :
            root.value?.querySelector<globalThis.HTMLElement>('[data-delete]');

        origin?.focus({ preventScroll: true });
    }
});
</script>

<template>
    <div
        v-if="loadError"
        class="ch-card ch-notice"
        data-testid="connection-form-error"
    >
        <ITranslateT
            v-if="loadError.status === 404"
            tag=""
            :path="`${connectionNamespace}.${TranslatorTranslationConnectionKey.NO_CONFIGURATION}`"
        >
            <template #name>
                <b class="ch-mono">{{ name }}</b>
            </template>
        </ITranslateT>
        <ITranslateT
            v-else-if="loadError.status === 403"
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
            {{ loadError.code }} · {{ loadError.message }}
        </template>
    </div>

    <div
        v-else-if="loaded && !definition"
        class="ch-card ch-notice"
    >
        <ITranslateT
            tag=""
            :path="`${connectionNamespace}.${TranslatorTranslationConnectionKey.TYPE_UNAVAILABLE}`"
        >
            <template #type>
                <b class="ch-mono">{{ type }}</b>
            </template>
        </ITranslateT>
    </div>

    <div
        v-else-if="loaded"
        ref="root"
        :class="['ch-connection-form', { 'ch-connection-form-embedded': embedded }]"
    >
        <h1
            v-if="!embedded"
            class="ch-display"
        >
            {{ heading }}
        </h1>
        <div
            v-else-if="title"
            class="ch-section-head"
        >
            <h2 class="ch-display">
                {{ title }}
            </h2>
        </div>

        <div
            v-if="notice"
            class="ch-banner"
            role="status"
            data-testid="connection-notice"
        >
            {{ notice }}
        </div>

        <div
            v-if="problem"
            class="ch-card ch-notice"
            role="status"
            data-testid="connection-state"
        >
            {{ problem }}
        </div>

        <div
            v-if="botStatus === 'failed'"
            class="ch-card ch-notice"
            role="status"
        >
            <p data-testid="connection-bot-failed">
                {{ t.botFailed }}
            </p>
            <p
                v-if="retryable"
                data-testid="connection-bot-retry"
            >
                {{ t.botRetry }}
            </p>
        </div>

        <ConnectionRepair
            v-if="canReset && name !== undefined && view"
            :name="name"
            :label="accountId ?? name"
            :view="view"
            :busy="busy"
            :exclusive="form.exclusive"
            @reset="form.showReset()"
            @outdated="form.refresh($event)"
        />

        <div
            v-if="!canWrite"
            class="ch-card ch-notice"
            data-testid="connection-form-readonly"
        >
            <ITranslateT
                tag=""
                :path="`${connectionNamespace}.${TranslatorTranslationConnectionKey.WRITE_FORBIDDEN}`"
            >
                <template #permission>
                    <b class="ch-mono">chamvi_connection_write</b>
                </template>
                <template #name>
                    {{ name }}
                </template>
            </ITranslateT>
        </div>

        <!-- what the fields need explained beyond their descriptions; `locked`: env or code sets one of them -->
        <slot
            name="intro"
            :locked="fields.some((field) => field.lock !== undefined)"
        />

        <form
            class="ch-card ch-connection-fields"
            novalidate
            @submit.prevent="form.save()"
        >
            <IFieldValidation
                v-if="adding"
                v-slot="{ value: validation }"
                :field="fieldOf(CONNECTION_FORM_ACCOUNT_KEY)"
            >
                <VCFormGroup
                    data-field="account"
                    :label-content="fieldText.accountId"
                    :hint-content="t.accountIdHint"
                    :validation="validation"
                >
                    <VCFormInput
                        v-model="fieldOf(CONNECTION_FORM_ACCOUNT_KEY).$model.value"
                        class="ch-mono"
                        autocomplete="off"
                        aria-required="true"
                        :disabled="busy"
                    />
                </VCFormGroup>
            </IFieldValidation>

            <IFieldValidation
                v-for="field in fields"
                :key="field.key"
                v-slot="{ value: validation }"
                :field="fieldOf(field.key)"
            >
                <VCFormGroup
                    :data-field="field.key"
                    :label-tag="hasControl(field) ? 'label' : 'span'"
                    :validation="quiet && !fieldOf(field.key).$dirty.value ? undefined : validation"
                >
                    <template #label>
                        {{ field.label }}<span
                            v-if="field.required"
                            aria-hidden="true"
                        > *</span>
                    </template>

                    <div
                        v-if="field.lock"
                        class="ch-field-value ch-field-value-locked"
                    >
                        {{ t.valueLocked }}
                    </div>

                    <template v-else-if="field.kind === 'secret'">
                        <template v-if="hasControl(field)">
                            <!-- a password input strips line breaks: a pasted PEM would be saved corrupted -->
                            <VCFormTextarea
                                v-if="field.multiline"
                                v-model="fieldOf(field.key).$model.value"
                                class="ch-mono"
                                rows="6"
                                autocomplete="off"
                                autocapitalize="off"
                                spellcheck="false"
                                :disabled="busy"
                                :aria-required="isRequiredField(field)"
                            />
                            <VCFormInput
                                v-else
                                v-model="fieldOf(field.key).$model.value"
                                type="password"
                                autocomplete="new-password"
                                :disabled="busy"
                                :aria-required="isRequiredField(field)"
                            />
                        </template>
                        <div
                            v-if="field.secretSet"
                            class="ch-field-value"
                        >
                            <span data-testid="secret-set">{{ t.valueSet }}</span>
                            <span
                                v-if="canEdit"
                                class="ch-field-value-actions"
                            >
                                <button
                                    type="button"
                                    class="ch-btn ch-btn-sm ch-btn-ghost"
                                    :disabled="busy"
                                    @click="form.toggleReplace(field.key)"
                                >
                                    {{ replacing[field.key] ? actions.keepCurrent : actions.replace }}
                                </button>
                                <button
                                    type="button"
                                    class="ch-btn ch-btn-sm ch-btn-ghost ch-btn-danger"
                                    :data-clear="field.key"
                                    :disabled="busy"
                                    @click="form.askClear(field)"
                                >
                                    {{ actions.clear }}
                                </button>
                            </span>
                        </div>
                        <div
                            v-else-if="!canEdit"
                            class="ch-field-value ch-field-value-locked"
                        >
                            {{ t.valueNotSet }}
                        </div>
                        <div
                            v-if="confirmation?.kind === 'clear' && confirmation.key === field.key"
                            class="ch-connection-confirm"
                            role="alertdialog"
                            :aria-label="t.clearSecretQuestion"
                        >
                            <p>
                                <ITranslateT
                                    tag=""
                                    :path="`${connectionNamespace}.${TranslatorTranslationConnectionKey.CLEAR_SECRET_CONFIRM}`"
                                >
                                    <template #label>
                                        <b>{{ confirmation.label }}</b>
                                    </template>
                                </ITranslateT>
                                <template v-if="confirmation.stopsNextStart">
                                    {{ ` ${t.clearStopsNextStart}` }}
                                </template>
                            </p>
                            <div class="ch-connection-action-buttons">
                                <button
                                    type="button"
                                    class="ch-btn"
                                    data-confirm-keep
                                    :disabled="busy"
                                    @click="form.cancelConfirmation()"
                                >
                                    {{ actions.keepSecret }}
                                </button>
                                <button
                                    type="button"
                                    class="ch-btn ch-btn-primary"
                                    :disabled="busy"
                                    @click="form.confirm()"
                                >
                                    {{ actions.clearSecret }}
                                </button>
                            </div>
                            <p
                                v-if="confirmError"
                                class="ch-form-err"
                            >
                                {{ confirmError }}
                            </p>
                        </div>
                    </template>

                    <VCFormSelect
                        v-else-if="field.kind === 'select' || field.kind === 'boolean'"
                        :model-value="choiceOf(field.key)"
                        :options="choicesOf(field)"
                        :placeholder="t.valueNotSet"
                        :disabled="!canEdit || busy"
                        @update:model-value="(next: unknown) => choose(field.key, next)"
                    />

                    <VCFormTextarea
                        v-else-if="field.multiline"
                        v-model="fieldOf(field.key).$model.value"
                        rows="4"
                        :disabled="!canEdit || busy"
                        :aria-required="isRequiredField(field)"
                    />

                    <VCFormInput
                        v-else
                        v-model="fieldOf(field.key).$model.value"
                        :inputmode="field.kind === 'number' ? 'numeric' : undefined"
                        autocomplete="off"
                        :disabled="!canEdit || busy"
                        :aria-required="isRequiredField(field)"
                    />

                    <template
                        v-if="hasHint(field)"
                        #hint
                    >
                        <p v-if="field.lock">
                            <ITranslateT
                                v-if="field.lock.kind === 'env'"
                                tag=""
                                :path="`${connectionNamespace}.${TranslatorTranslationConnectionKey.VALUE_SET_FROM}`"
                            >
                                <template #variable>
                                    <code class="ch-mono">{{ field.lock.variable }}</code>
                                </template>
                            </ITranslateT>
                            <template v-else>
                                {{ t.valueSetInCode }}
                            </template>
                        </p>
                        <p v-if="field.description">
                            {{ field.description }}
                        </p>
                        <p v-if="field.kind === 'list' && !field.lock">
                            {{ t.listHint }}
                        </p>
                    </template>
                </VCFormGroup>
            </IFieldValidation>

            <p
                v-if="rebindNotice && canEdit"
                class="ch-hint"
                role="status"
                data-testid="connection-rebind"
            >
                {{ rebindNotice }}
            </p>

            <p
                v-if="formError"
                class="ch-form-err"
                data-testid="connection-form-failure"
            >
                {{ formError }}
            </p>

            <div
                v-if="stale"
                class="ch-form-err"
                role="status"
                data-testid="connection-stale"
            >
                {{ t.stale }}
                <button
                    type="button"
                    class="ch-btn"
                    :disabled="busy"
                    @click="form.reload()"
                >
                    {{ actions.reloadValues }}
                </button>
            </div>

            <div class="ch-connection-action-buttons">
                <button
                    v-if="canEdit"
                    type="submit"
                    class="ch-btn ch-btn-primary"
                    :disabled="busy || stale"
                >
                    {{ actions.save }}
                </button>
                <button
                    v-if="canTest"
                    type="button"
                    class="ch-btn"
                    :title="t.testTitle"
                    :disabled="busy"
                    @click="form.test()"
                >
                    {{ actions.test }}
                </button>
                <button
                    v-if="canDelete && confirmation?.kind !== 'delete'"
                    type="button"
                    class="ch-btn ch-btn-danger ch-connection-delete"
                    data-delete
                    :disabled="busy"
                    @click="form.askDelete()"
                >
                    {{ actions.delete }}
                </button>
            </div>

            <p
                v-if="testResult"
                :class="testResult.ok ? 'ch-hint' : 'ch-form-err'"
                role="status"
                data-testid="connection-test-result"
            >
                {{ testResult.ok ? t.testOk : testResult.message ?? t.testFailed }}
            </p>

            <div
                v-if="confirmation?.kind === 'delete'"
                class="ch-connection-confirm"
                role="alertdialog"
                :aria-label="t.deleteQuestion"
            >
                <p>
                    <ITranslateT
                        tag=""
                        :path="`${connectionNamespace}.${TranslatorTranslationConnectionKey.DELETE_CONFIRM}`"
                    >
                        <template #account>
                            <b class="ch-mono">{{ accountId }}</b>
                        </template>
                    </ITranslateT>
                </p>
                <p
                    v-if="confirmation.note"
                    data-testid="connection-delete-note"
                >
                    {{ confirmation.note }}
                </p>
                <div class="ch-connection-action-buttons">
                    <button
                        type="button"
                        class="ch-btn"
                        data-confirm-keep
                        :disabled="busy"
                        @click="form.cancelConfirmation()"
                    >
                        {{ actions.keepAccount }}
                    </button>
                    <button
                        type="button"
                        class="ch-btn ch-btn-primary"
                        :disabled="busy"
                        @click="form.confirm()"
                    >
                        {{ actions.deleteAccount }}
                    </button>
                </div>
                <p
                    v-if="confirmError"
                    class="ch-form-err"
                >
                    {{ confirmError }}
                </p>
            </div>
        </form>
    </div>
</template>
