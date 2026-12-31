/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

// @vitest-environment happy-dom

import { Permission } from '@chamvi/access';
import { ApiError } from '@chamvi/http-kit';
import type { ModelsWire } from '@chamvi/http-kit';
import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { RouteName } from '../../../../app/router/constants.ts';
import { MODELS_POLL_MS } from '../../../../app/models/constants.ts';
import ModelsView from '../../../../app/views/ModelsView.vue';
import { apiError, fakeClient } from '../../../utils/client.ts';
import type { FakeClientOverrides } from '../../../utils/client.ts';
import {
    MODELS,
    SCRIBE,
    SETTINGS,
    TRIAGER,
    modelAgent,
} from '../../../utils/models.ts';
import { ALL } from '../../../utils/permissions.ts';
import { mountView, settle } from '../../../utils/view.ts';

let unmount: (() => void) | undefined;

afterEach(() => {
    unmount?.();
    unmount = undefined;
});

async function mount(overrides: FakeClientOverrides = {}, names: readonly string[] = ALL) {
    const view = await mountView(ModelsView, {
        path: '/models',
        pattern: '/models',
        name: RouteName.MODELS,
        client: fakeClient({
            agent: { getMany: async () => ({ data: [TRIAGER, SCRIBE], issues: [] }), getSettings: async () => SETTINGS },
            model: { getMany: async () => MODELS },
        }, overrides),
        names,
    });

    ({ unmount } = view);

    return view;
}

const text = (element: Element | null | undefined) => (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
const row = (name: string) => document.querySelector(`[data-agent="${CSS.escape(name)}"]`);
const button = (root: Element | null | undefined, label: string) => Array.from(root?.querySelectorAll('button') ?? [])
    .find((element) => text(element) === label);
const dialog = () => document.querySelector<HTMLElement>('[data-testid="model-dialog"]');
const idInput = () => dialog()!.querySelector<HTMLInputElement>('input[name="model"]')!;

function type(input: HTMLInputElement, value: string): void {
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
}

async function openDialog(agent: string): Promise<void> {
    button(row(agent), 'Change')!.click();
    await settle();
}

async function save(): Promise<void> {
    dialog()!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await settle();
}

describe('the models page', () => {
    it('lists the default, the agents with where their model comes from, and the providers', async () => {
        const { testId } = await mount();

        expect(text(testId('model-default'))).toContain('anthropic/claude');
        expect(text(row('triager'))).toContain('team/large');
        expect(text(row('triager'))).toContain('assigned');
        expect(text(row('scribe'))).toContain('default');
        expect(text(row('retired'))).toContain('not registered');
        expect(button(row('retired'), 'Change')).toBeUndefined();
        expect(text(testId('providers'))).toContain('team');
        expect(testId('providers')!.querySelector('tbody a')?.getAttribute('href')).toBe('/models/providers/model-provider-team');
    });

    it('shows what the stored default model replaces', async () => {
        const { testId } = await mount({
            model: {
                getMany: async () => ({
                    ...MODELS,
                    default: {
                        model: 'team/small',
                        source: 'store',
                        overridden: 'anthropic/claude',
                        revision: 'd1',
                    },
                }),
            },
        });

        expect(text(testId('model-default'))).toContain('team/small');
        expect(text(testId('model-default'))).toContain('instead of anthropic/claude');
    });

    it('says in the row that a provider is missing or cannot be used', async () => {
        const providers: ModelsWire['providers'] = [{
            name: 'team',
            source: 'store',
            problem: 'The API key is missing',
        }];
        const { testId } = await mount({ model: { getMany: async () => ({ ...MODELS, providers }) } });

        expect(text(row('triager'))).toContain('Provider team: The API key is missing');
        expect(text(row('scribe'))).toContain('There is no provider anthropic.');
        expect(text(testId('model-default'))).toContain('There is no provider anthropic.');
    });

    it('says what a stored model replaces, and that a string of the code names no provider', async () => {
        const data = [
            modelAgent('triager', {
                ref: 'team/large',
                source: 'setting',
                overridden: 'anthropic/claude',
            }),
            modelAgent('coded', { ref: 'gone/m', source: 'code' }),
            modelAgent('object', {
                ref: 'gone/m',
                object: true,
                source: 'code',
            }),
        ];

        await mount({ agent: { getMany: async () => ({ data, issues: [] }) } });

        expect(text(row('triager'))).toContain('instead of anthropic/claude');
        expect(text(row('coded'))).toContain('There is no provider gone.');
        expect(text(row('object'))).not.toContain('There is no provider');
    });

    it('lists no agent of a kind without a model', async () => {
        const simple = { ...modelAgent('ping'), kind: 'simple' as const };

        await mount({ agent: { getMany: async () => ({ data: [TRIAGER, simple], issues: [] }) } });

        expect(row('triager')).not.toBeNull();
        expect(row('ping')).toBeNull();
    });

    it('does not ask again for models that were refused', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

        try {
            const getMany = vi.fn(async () => {
                throw apiError(403, 'forbidden');
            });
            const mounted = mount({ model: { getMany } });

            await vi.advanceTimersByTimeAsync(3 * MODELS_POLL_MS);
            await mounted;
            await vi.advanceTimersByTimeAsync(3 * MODELS_POLL_MS);
            expect(getMany).toHaveBeenCalledTimes(1);
        } finally {
            vi.useRealTimers();
        }
    });

    it('names the permission on a 403 and shows any other error', async () => {
        const forbidden = await mount({
            model: {
                getMany: async () => {
                    throw new ApiError(403, 'forbidden', `Missing permission "${Permission.AGENT_WRITE}".`);
                },
            },
        });

        expect(text(forbidden.testId('models-error'))).toBe('This page needs chamvi_agent_write for every agent.');
        forbidden.unmount();

        const failed = await mount({
            model: {
                getMany: async () => {
                    throw apiError(503, 'database_unavailable');
                },
            },
        });

        expect(text(failed.testId('models-error'))).toContain('database_unavailable');
    });

    it('shows the default and the providers to who may not list the agents', async () => {
        const view = await mount({
            agent: {
                getMany: async () => {
                    throw apiError(403, 'forbidden');
                },
            },
        });

        expect(text(view.testId('models-error'))).toBe('The agents are not listed: that needs chamvi_run_read.');
        expect(text(view.testId('model-default'))).toContain('anthropic/claude');
        expect(text(view.testId('providers'))).toContain('team');
        expect(row('triager')).toBeNull();
        expect(button(row('retired'), 'Reset')).toBeDefined();
        expect(text(view.root)).not.toContain('No agent of this app uses a model.');
    });

    it('is empty without agents and providers', async () => {
        const { root } = await mount({
            agent: { getMany: async () => ({ data: [], issues: [] }) },
            model: {
                getMany: async () => ({
                    providers: [],
                    default: {},
                    agents: [],
                }),
            },
        });

        expect(text(root)).toContain('No agent of this app uses a model.');
        expect(text(root)).toContain('No providers yet.');
        expect(text(root)).toContain('no model');
    });

    it('offers a new provider only with chamvi_connection_create', async () => {
        const all = await mount();

        expect(all.testId('provider-add')).not.toBeNull();
        all.unmount();
        expect((await mount({}, [Permission.AGENT_WRITE])).testId('provider-add')).toBeNull();
    });
});

describe('the model dialog', () => {
    it('stores nothing for the model it opened with', async () => {
        const saveSettings = vi.fn(async () => SETTINGS);

        await mount({ agent: { saveSettings } });
        await openDialog('triager');
        expect(button(dialog(), 'Save')!.disabled).toBe(true);
        await save();
        type(idInput(), ' large ');
        await save();
        expect(saveSettings).not.toHaveBeenCalled();
    });

    it('sends one request when it is submitted twice', async () => {
        const saveSettings = vi.fn(async () => SETTINGS);

        await mount({ agent: { saveSettings } });
        await openDialog('triager');
        type(idInput(), 'small');
        void save();
        await save();
        expect(saveSettings).toHaveBeenCalledTimes(1);
    });

    it('shows the saved model in the list', async () => {
        const list = vi.fn(async () => ({ data: [TRIAGER], issues: [] }));

        await mount({ agent: { getMany: list, saveSettings: async () => SETTINGS } });
        await openDialog('triager');
        list.mockResolvedValue({ data: [modelAgent('triager', { ref: 'team/small', source: 'setting' })], issues: [] });
        type(idInput(), 'small');
        await save();
        expect(text(row('triager'))).toContain('team/small');
    });

    it('saves the model of an agent with the revision it read', async () => {
        const saveSettings = vi.fn(async () => SETTINGS);

        await mount({ agent: { saveSettings } });
        await openDialog('triager');
        expect(idInput().value).toBe('large');
        type(idInput(), 'small');
        await save();

        expect(saveSettings).toHaveBeenCalledWith('triager', {
            changes: [{
                name: 'model',
                value: 'team/small',
                revision: 'r1',
            }],
        });
        expect(dialog()).toBeNull();
    });

    it('goes back to the model under the stored one', async () => {
        const saveSettings = vi.fn(async () => SETTINGS);

        await mount({ agent: { saveSettings } });
        await openDialog('triager');
        button(dialog(), 'Use anthropic/claude again')!.click();
        await settle();

        expect(saveSettings).toHaveBeenCalledWith('triager', {
            changes: [{
                name: 'model',
                value: null,
                revision: 'r1',
            }],
        });
    });

    it('saves and removes the default model', async () => {
        const saveDefault = vi.fn(async () => MODELS.default);
        const deleteDefault = vi.fn(async () => MODELS.default);
        const view = await mount({ model: { saveDefault, deleteDefault } });

        button(view.testId('model-default'), 'Change')!.click();
        await settle();
        type(idInput(), 'opus');
        await save();
        expect(saveDefault).toHaveBeenCalledWith({ model: 'anthropic/opus' });
        view.unmount();

        const stored = await mount({
            model: {
                getMany: async () => ({
                    ...MODELS,
                    default: {
                        model: 'team/small',
                        source: 'store',
                        revision: 'd1',
                    },
                }),
                deleteDefault,
            },
        });

        button(stored.testId('model-default'), 'Change')!.click();
        await settle();
        button(dialog(), 'Remove this model')!.click();
        await settle();
        expect(deleteDefault).toHaveBeenCalledWith('d1');
    });

    it('shows the message of a refused model at the field and sends nothing for an empty one', async () => {
        const saveSettings = vi.fn(async () => {
            throw new ApiError(400, 'bad_request', 'The provider "team" has no package installed.');
        });

        await mount({ agent: { saveSettings } });
        await openDialog('triager');
        type(idInput(), '');
        await save();
        expect(saveSettings).not.toHaveBeenCalled();
        type(idInput(), 'small');
        await save();
        expect(text(dialog()!.querySelector('.ch-field-msg-error'))).toBe('The provider "team" has no package installed.');
    });

    it('keeps the typed model on a conflict, names the stored one and saves again over it', async () => {
        const answers = [SETTINGS, {
            ...SETTINGS,
            data: [{
                ...SETTINGS.data[0]!,
                value: 'team/other',
                revision: 'r2',
            }],
        }];
        const saveSettings = vi.fn(async () => SETTINGS);

        saveSettings.mockRejectedValueOnce(apiError(409, 'agent_setting_changed'));
        await mount({ agent: { saveSettings, getSettings: async () => answers.shift()! } });
        await openDialog('triager');
        type(idInput(), 'small');
        await save();
        expect(text(dialog())).toContain('It is team/other now');
        expect(idInput().value).toBe('small');
        await save();
        expect(saveSettings).toHaveBeenLastCalledWith('triager', {
            changes: [{
                name: 'model',
                value: 'team/small',
                revision: 'r2',
            }],
        });
    });

    it('resets nothing on a conflict, shows the stored model and resets it on the second try', async () => {
        const answers = [SETTINGS, {
            ...SETTINGS,
            data: [{
                ...SETTINGS.data[0]!,
                value: 'team/other',
                revision: 'r2',
            }],
        }];
        const saveSettings = vi.fn(async () => SETTINGS);

        saveSettings.mockRejectedValueOnce(apiError(409, 'agent_setting_changed'));
        await mount({ agent: { saveSettings, getSettings: async () => answers.shift()! } });
        await openDialog('triager');
        button(dialog(), 'Use anthropic/claude again')!.click();
        await settle();
        expect(text(dialog())).toContain('It is team/other now; nothing was reset.');
        expect(idInput().value).toBe('other');
        expect(button(dialog(), 'Save')!.disabled).toBe(true);
        button(dialog(), 'Use anthropic/claude again')!.click();
        await settle();
        expect(saveSettings).toHaveBeenLastCalledWith('triager', {
            changes: [{
                name: 'model',
                value: null,
                revision: 'r2',
            }],
        });
    });

    it('names the model the server answers after a reset, not the one it was opened with', async () => {
        const view = await mount({
            agent: {
                saveSettings: async () => ({
                    ...SETTINGS,
                    data: [{
                        name: 'model',
                        value: 'team/new-default',
                        source: 'default',
                    }],
                }),
            },
        });

        await openDialog('triager');
        button(dialog(), 'Use anthropic/claude again')!.click();
        await settle();
        expect(view.toasts()).toEqual(['The model of triager is team/new-default']);
    });

    it('takes the model as one text when the app lists no provider', async () => {
        const saveSettings = vi.fn(async () => SETTINGS);

        await mount({ agent: { saveSettings }, model: { getMany: async () => ({ ...MODELS, providers: [] }) } });
        await openDialog('triager');
        expect(idInput().value).toBe('team/large');
        type(idInput(), 'other/small');
        await save();
        expect(saveSettings).toHaveBeenCalledWith('triager', {
            changes: [{
                name: 'model',
                value: 'other/small',
                revision: 'r1',
            }],
        });
    });

    it('starts empty for a model object, whose label is no string to save', async () => {
        await mount({
            agent: {
                getSettings: async () => ({
                    ...SETTINGS,
                    data: [{
                        name: 'model',
                        value: 'anthropic.messages/claude',
                        object: true,
                        source: 'code',
                    }],
                }),
            },
        });
        await openDialog('triager');

        expect(idInput().value).toBe('');
        expect(text(dialog())).toContain('Set in code as an object: anthropic.messages/claude');
    });
});

describe('an agent the app does not register', () => {
    it('is reset after a question, every stored setting at its revision', async () => {
        const saveSettings = vi.fn(async () => ({
            agent: 'retired',
            registered: false,
            data: [],
        }));
        const { confirm } = await mount({
            agent: {
                saveSettings,
                getSettings: async () => ({
                    agent: 'retired',
                    registered: false,
                    data: [
                        {
                            name: 'model',
                            value: 'team/x',
                            source: 'setting',
                            ignored: true,
                            revision: 'm1',
                        },
                        {
                            name: 'maxSteps',
                            value: 4,
                            source: 'setting',
                            ignored: true,
                            revision: 's1',
                        },
                    ],
                }),
            },
        });

        button(row('retired'), 'Reset')!.click();
        await settle();
        expect(saveSettings).not.toHaveBeenCalled();
        confirm(true);
        await settle();

        expect(saveSettings).toHaveBeenCalledWith('retired', {
            changes: [
                {
                    name: 'model',
                    value: null,
                    revision: 'm1',
                },
                {
                    name: 'maxSteps',
                    value: null,
                    revision: 's1',
                },
            ],
        });
    });

    it('keeps its settings when the app registers it again while the question is open', async () => {
        const saveSettings = vi.fn(async () => SETTINGS);
        const { confirm } = await mount({ agent: { saveSettings } });

        button(row('retired'), 'Reset')!.click();
        await settle();
        confirm(true);
        await settle();
        expect(saveSettings).not.toHaveBeenCalled();
    });
});
