/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { useTranslateSync } from '@ilingo/vue';
import { flattenIssueItems } from '@ebec/core';
import { useValidup } from '@validup/vue';
import {
    computed,
    reactive,
    ref,
    shallowRef,
    watch,
} from 'vue';
import { CONNECTION_FORM_ACCOUNT_KEY } from '@chamvi/core-kit';
import { TranslatorTranslationConnectionKey, TranslatorTranslationNamespace } from '@chamvi/i18n';
import { ApiError, asApiError } from '@chamvi/http-kit';
import type {
    ConnectionSettingsWire,
    ConnectionTestWire,
    ConnectionTypeWire,
    IClient,
} from '@chamvi/http-kit';
import {
    secretDestinationOf,
    toDraft,
    toFormField,
    toSetting,
} from './drafts.ts';
import type {
    ConnectionFormConfirmation,
    ConnectionFormField,
    ConnectionFormValues,
    UseConnectionFormOptions,
} from './types.ts';
import { buildConnectionContainer } from './validators.ts';

/** The code of a refused save made from a view another save, a reset or a delete and create replaced. */
const CONNECTION_CHANGED = 'connection_changed';

/** The code of a server issue shown at its field: untranslated, so its own message shows. */
const SERVER_ISSUE_CODE = 'connection_config';

function without<T>(record: Record<string, T>, key: string): Record<string, T> {
    return Object.fromEntries(Object.entries(record).filter(([entry]) => entry !== key));
}

function statusOf(error: ApiError): string {
    return error.status === 409 ? error.message : `${error.code} · ${error.message}`;
}

/**
 * The state of one connection's form. `name` is fixed for its lifetime (the
 * page keys the component by it). A secret leaves only through `save`, and
 * no response carries one back; the typed text is dropped once saved.
 */
export function useConnectionForm(client: Pick<IClient, 'connection' | 'connectionType'>, options: UseConnectionFormOptions) {
    const { name } = options;
    const translate = useTranslateSync();
    const definition = shallowRef<ConnectionTypeWire>();
    const view = shallowRef<ConnectionSettingsWire>();
    const loadError = shallowRef<ApiError>();
    const loaded = shallowRef(false);
    /** The text of every control, checked by the container; a typed secret lives here until saved. */
    const values = reactive<ConnectionFormValues>({});
    const replacing = ref<Record<string, boolean>>({});
    const busy = shallowRef(false);
    /** A refused save with no issue at a field. */
    const formError = shallowRef<string>();
    const testResult = shallowRef<ConnectionTestWire>();
    const confirmation = shallowRef<ConnectionFormConfirmation>();
    const confirmError = shallowRef<string>();
    /** A save was refused as made from an older state: the edits stay, Save waits for a reload. */
    const stale = shallowRef(false);
    /** The stored secrets were reset and nothing was saved since. */
    const wasReset = shallowRef(false);
    /** After a reset: a field nobody touched keeps its issue to itself until a save is tried. */
    const quiet = shallowRef(false);

    const fields = computed<ConnectionFormField[]>(() => (definition.value?.fields ?? []).map((field) => toFormField(field, view.value, values)));
    const plainFields = () => fields.value.filter((field) => field.kind !== 'secret' && !field.lock);
    const adding = name === undefined;
    const container = computed(() => buildConnectionContainer(fields.value, adding));
    const v = useValidup(container, values);
    /** Edited fields that decide where the secrets go; the server refuses them without the secrets again. */
    const movedFields = computed(() => (adding ? [] : plainFields().filter((field) => field.bindsSecrets &&
        (values[field.key] ?? '') !== toDraft(view.value?.settings[field.key]))));

    function mustReenter(field: ConnectionFormField): boolean {
        return movedFields.value.length > 0 && field.kind === 'secret' && field.secretSet && !field.lock;
    }

    /**
     * Whether a secret's input is open: never set, Replace, or asked for again.
     * The template shows it by this rule and a save sends only these drafts.
     */
    function showsSecretInput(field: ConnectionFormField): boolean {
        return field.kind === 'secret' && !field.lock && (!field.secretSet || replacing.value[field.key] === true || mustReenter(field));
    }

    // a closed input drops its text, so it neither leaves with a save nor shows up when the input opens again
    watch(() => fields.value.filter((field) => field.kind === 'secret' && !showsSecretInput(field)).map((field) => field.key), (closed) => {
        for (const key of closed) {
            if ((values[key] ?? '') !== '') {
                values[key] = '';
            }
        }
    });

    /** What a save of the edited destination needs; only names, never a value. */
    const rebindNotice = computed(() => {
        const moved = movedFields.value.map((field) => field.label).join(', ');
        const secretFields = fields.value.filter((field) => field.kind === 'secret');
        const locked = secretFields.filter((field) => field.lock);

        if (moved === '') {
            return undefined;
        }

        if (locked.length > 0) {
            return translate({
                namespace: TranslatorTranslationNamespace.CONNECTION,
                key: TranslatorTranslationConnectionKey.REBIND_LOCKED,
                data: { fields: moved, locked: locked.map((field) => field.label).join(', ') },
            });
        }

        const secretList = secretFields.filter((field) => field.secretSet).map((field) => field.label).join(', ');

        return secretList === '' ? undefined : translate({
            namespace: TranslatorTranslationNamespace.CONNECTION,
            key: TranslatorTranslationConnectionKey.REBIND_REENTER,
            data: { fields: moved, secrets: secretList },
        });
    });

    /** Every control from the stored settings, secrets empty; the account id while adding stays. */
    function seedValues(): void {
        const account = values[CONNECTION_FORM_ACCOUNT_KEY] ?? '';

        for (const key of Object.keys(values)) {
            delete values[key];
        }

        if (adding) {
            values[CONNECTION_FORM_ACCOUNT_KEY] = account;
        }

        for (const field of fields.value) {
            if (!field.lock) {
                values[field.key] = field.kind === 'secret' ? '' : toDraft(view.value?.settings[field.key]);
            }
        }
    }

    function buildSettings(): Record<string, unknown> {
        return Object.fromEntries(plainFields().map((field) => [field.key, toSetting(field, values[field.key] ?? '')]));
    }

    function typedSecrets(): Record<string, string> {
        return Object.fromEntries(fields.value
            .filter((field) => showsSecretInput(field) && (values[field.key] ?? '') !== '')
            .map((field) => [field.key, values[field.key]!]));
    }

    function dropSecret(key: string): void {
        values[key] = '';
        replacing.value = without(replacing.value, key);
    }

    /** Replace opens an empty input for a set secret, Keep current closes it; neither shows the stored value. */
    function toggleReplace(key: string): void {
        replacing.value = { ...replacing.value, [key]: !replacing.value[key] };
        values[key] = '';
    }

    /** The version of the view the form shows, which a save sends back (revision 0 and no generation without a row). */
    function versionOf(): { revision: number; generation?: string } {
        const current = view.value;

        return {
            revision: current?.revision ?? 0,
            ...(current?.generation !== undefined && { generation: current.generation }),
        };
    }

    /** Whether a save was refused as made from an older state; marks the form stale. */
    function markStale(error: ApiError): boolean {
        // an add has no view to reload: its refusal shows as a message, and a retry is a new add
        if (adding || error.status !== 409 || error.code !== CONNECTION_CHANGED) {
            return false;
        }

        stale.value = true;

        return true;
    }

    /** The server's issues at their fields (its paths end in the field key), anything else at the form. */
    function showSaveError(cause: unknown): void {
        const error = asApiError(cause);

        if (markStale(error)) {
            formError.value = undefined;

            return;
        }

        const known = new Set([...(adding ? [CONNECTION_FORM_ACCOUNT_KEY] : []), ...fields.value.map((field) => field.key)]);
        const issues = flattenIssueItems(error.issues ?? [])
            .filter((issue) => known.has(String(issue.path?.at(-1) ?? '')))
            // the server says what is wrong in the message (every issue is value_invalid): a code the
            // catalog does not know keeps that wording instead of the catalog's generic one
            .map((issue) => ({
                ...issue,
                code: SERVER_ISSUE_CODE,
                path: [String(issue.path.at(-1))],
            }));

        v.setExternalIssues(issues);
        formError.value = issues.length > 0 ? undefined : statusOf(error);
    }

    /** The failure of a confirmed action, which has no field to show an issue at. */
    function confirmFailure(cause: unknown): string {
        const error = asApiError(cause);
        const issues = flattenIssueItems(error.issues ?? []);

        if (issues.length === 0) {
            return statusOf(error);
        }

        return issues.map((issue) => {
            const key = String(issue.path?.at(-1) ?? '');
            const label = fields.value.find((field) => field.key === key)?.label;

            return label ? `${label} ${issue.message}` : issue.message;
        }).join('; ');
    }

    async function load(): Promise<void> {
        try {
            const types = await client.connectionType.getMany();

            definition.value = types.find((type) => type.type === options.type);

            if (definition.value && name !== undefined) {
                const stored = await client.connection.getConfig(name);

                // the name comes from the address: these are the fields of another type
                if (stored.type !== options.type) {
                    throw new ApiError(404, 'not_found', `No ${options.type} connection has this name.`);
                }

                view.value = stored;
            }

            seedValues();
        } catch (e) {
            loadError.value = asApiError(e);
        } finally {
            loaded.value = true;
        }
    }

    /** Runs one request at a time: a double click sends once. */
    async function exclusive(run: () => Promise<void>): Promise<void> {
        if (busy.value) {
            return;
        }

        busy.value = true;

        try {
            await run();
        } finally {
            busy.value = false;
        }
    }

    function showSaved(answer: ConnectionSettingsWire): void {
        options.onSaved?.(answer);
        view.value = answer;
        wasReset.value = false;
    }

    async function save(): Promise<void> {
        if (stale.value) {
            return;
        }

        await exclusive(async () => {
            formError.value = undefined;
            quiet.value = false;
            v.setExternalIssues([]);
            testResult.value = undefined;

            // every field shows its issue; nothing is sent while one has any
            const checked = await v.$validate();

            if (!checked.success) {
                return;
            }

            try {
                const set = typedSecrets();

                if (name === undefined) {
                    const created = await client.connection.create(options.type, {
                        account: values[CONNECTION_FORM_ACCOUNT_KEY] ?? '',
                        settings: buildSettings(),
                        ...(Object.keys(set).length > 0 && { secrets: set }),
                    });

                    for (const key of Object.keys(set)) {
                        values[key] = '';
                    }

                    options.onCreated({ name: created.name, restartRequired: created.restartRequired });

                    return;
                }

                showSaved(await client.connection.save(name, {
                    settings: buildSettings(),
                    ...(Object.keys(set).length > 0 && { secrets: { set } }),
                    ...versionOf(),
                }));
                replacing.value = {};
                seedValues();
                v.$reset();
            } catch (e) {
                showSaveError(e);
            }
        });
    }

    async function test(): Promise<void> {
        if (name === undefined) {
            return;
        }

        await exclusive(async () => {
            testResult.value = undefined;

            try {
                testResult.value = await client.connection.test(name);
            } catch (e) {
                testResult.value = { ok: false, message: statusOf(asApiError(e)) };
            }
        });
    }

    function askClear(field: ConnectionFormField): void {
        const current = view.value;
        // a declared account without its required secret refuses to start, and so does any partly-env connection
        const stopsNextStart = field.required === true &&
            current !== undefined &&
            ((definition.value?.multiple === true && !current.deletable) || current.fields.some((entry) => entry.source.kind === 'env'));

        confirmError.value = undefined;
        confirmation.value = {
            kind: 'clear',
            key: field.key,
            label: field.label,
            stopsNextStart,
        };
    }

    async function askDelete(): Promise<void> {
        confirmError.value = undefined;

        await exclusive(async () => {
            const note = await options.describeDelete?.();

            confirmation.value = { kind: 'delete', ...(note !== undefined && { note }) };
        });
    }

    function cancelConfirmation(): void {
        confirmation.value = undefined;
    }

    async function confirm(): Promise<void> {
        const open = confirmation.value;

        if (!open || name === undefined) {
            return;
        }

        await exclusive(async () => {
            try {
                if (open.kind === 'delete') {
                    const { restartRequired } = await client.connection.delete(name);

                    confirmation.value = undefined;
                    options.onDeleted({ name, restartRequired });

                    return;
                }

                // only the secret: edits still in the form stay unsaved and in the form
                const sent = versionOf();
                const answer = await client.connection.save(name, { secrets: { clear: [open.key] }, ...sent });

                // the answer is read after the commit: unless it is exactly this write (one revision on, the same
                // row), another save landed too, and the kept edits must not take on a version they never saw
                const ownWrite = answer.generation === view.value?.generation && answer.revision === sent.revision + 1;

                showSaved(answer);
                stale.value = !ownWrite;
                // the result was of the values before
                testResult.value = undefined;
                dropSecret(open.key);
                confirmation.value = undefined;
            } catch (e) {
                if (markStale(asApiError(e))) {
                    confirmation.value = undefined;

                    return;
                }

                confirmError.value = confirmFailure(e);
            }
        });
    }

    /** What was typed: every edited control's text, by field key. */
    function typedDrafts(): [string, string][] {
        return fields.value
            .filter((field) => (values[field.key] ?? '') !== (field.kind === 'secret' ? '' : toDraft(view.value?.settings[field.key])))
            .map((field) => [field.key, values[field.key] ?? '']);
    }

    /** Puts `typed` back; a secret only where it still goes to `destination`, the one it was typed for. */
    function restoreDrafts(typed: [string, string][], destination: string): void {
        const secrets = new Set(fields.value.filter((field) => field.kind === 'secret').map((field) => field.key));
        // a field env or code sets by now has no control
        const drafts = typed.filter(([key]) => Object.hasOwn(values, key));

        for (const [key, draft] of drafts) {
            values[key] = draft;
        }

        const isMoved = secretDestinationOf(fields.value, values, view.value) !== destination;

        for (const [key] of drafts.filter(([entry]) => secrets.has(entry))) {
            if (isMoved) {
                dropSecret(key);
            } else {
                // its input may have been open only for an edit the stored settings hold by now
                replacing.value = { ...replacing.value, [key]: true };
            }
        }
    }

    /** Shows the stored config as it is now; `keepTyped` puts the edits back over it. */
    async function readAgain(keepTyped: boolean, onRead?: () => void): Promise<void> {
        if (name === undefined) {
            return;
        }

        await exclusive(async () => {
            try {
                const next = await client.connection.getConfig(name);
                const typed = keepTyped ? typedDrafts() : [];
                const destination = secretDestinationOf(fields.value, values, view.value);

                view.value = next;
                replacing.value = keepTyped ? replacing.value : {};
                testResult.value = undefined;
                formError.value = undefined;
                v.setExternalIssues([]);
                seedValues();
                restoreDrafts(typed, destination);
                v.$reset();
                stale.value = false;
                wasReset.value = false;
                quiet.value = false;
                onRead?.();
            } catch (e) {
                formError.value = statusOf(asApiError(e));
            }
        });
    }

    /** Drops every edit: the way out of a stale form. */
    const reload = () => readAgain(false);

    /** After a refused reset, which `message` explains: the view was out of date. */
    const refresh = (message: string) => readAgain(true, () => {
        formError.value = message;
    });

    /** After the stored secrets were reset. */
    const showReset = () => readAgain(true, () => {
        wasReset.value = true;
        quiet.value = true;
    });

    void load();

    return {
        definition,
        view,
        loaded,
        loadError,
        fields,
        values,
        v,
        replacing,
        busy,
        exclusive,
        formError,
        testResult,
        confirmation,
        confirmError,
        stale,
        wasReset,
        quiet,
        rebindNotice,
        showsSecretInput,
        save,
        test,
        toggleReplace,
        askClear,
        askDelete,
        cancelConfirmation,
        confirm,
        refresh,
        reload,
        showReset,
    };
}
