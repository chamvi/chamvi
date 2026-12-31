/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

// @vitest-environment happy-dom

import { Permission } from '@chamvi/access';
import { ApiError } from '@chamvi/http-kit';
import type { AgentSettingsWire, IAgentAPI } from '@chamvi/http-kit';
import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { RouteName } from '../../../../app/router/constants.ts';
import AgentSettingsView from '../../../../app/views/AgentSettingsView.vue';
import { apiError, fakeClient } from '../../../utils/client.ts';
import type { FakeClientOverrides } from '../../../utils/client.ts';
import { MODELS, SETTINGS } from '../../../utils/models.ts';
import { mountView, settle } from '../../../utils/view.ts';

let unmount: (() => void) | undefined;

afterEach(() => {
    unmount?.();
    unmount = undefined;
});

/** SETTINGS with some of its settings replaced. */
function settings(...changed: AgentSettingsWire['data']): AgentSettingsWire {
    return { ...SETTINGS, data: SETTINGS.data.map((entry) => changed.find((other) => other.name === entry.name) ?? entry) };
}

async function mount(agent: Partial<IAgentAPI> = {}, overrides: FakeClientOverrides = {}) {
    const view = await mountView(AgentSettingsView, {
        path: '/agents/triager/settings',
        pattern: '/agents/:name/settings',
        name: RouteName.AGENT_SETTINGS,
        client: fakeClient({ agent: { getSettings: async () => SETTINGS }, model: { getMany: async () => MODELS } }, { agent }, overrides),
        names: [Permission.AGENT_WRITE],
    });

    ({ unmount } = view);

    return view;
}

const text = (element: Element | null | undefined) => (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
const row = (name: string) => document.querySelector<HTMLElement>(`[data-setting="${CSS.escape(name)}"]`)!;
const input = (name: string) => row(name).querySelector('input')!;
const button = (root: Element, label: string) => Array.from(root.querySelectorAll('button')).find((element) => text(element) === label)!;

async function type(name: string, value: string): Promise<void> {
    input(name).value = value;
    input(name).dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
}

async function save(root: Element): Promise<void> {
    root.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await settle();
}

describe('the settings page of an agent', () => {
    it('shows each setting with where it comes from and what a reset brings back', async () => {
        const { root } = await mount();

        expect(text(row('model'))).toContain('overridden');
        expect(text(row('model'))).toContain('instead of anthropic/claude');
        expect(text(row('maxSteps'))).toContain('from code');
        expect(button(row('maxSteps'), 'Reset')).toBeUndefined();
        expect(input('maxTokens').placeholder).toBe('no limit');
        expect(input('timeoutMs').value).toBe('1.667');
        expect(button(root, 'Save').disabled).toBe(true);
    });

    it('saves only what changed, with the revision it read', async () => {
        const saveSettings = vi.fn(async () => settings({
            name: 'maxSteps',
            value: 40,
            source: 'setting',
            overridden: 20,
            revision: 's1',
        }));
        const { root } = await mount({ saveSettings });

        await type('maxSteps', '40');
        await type('timeoutMs', '1.5');
        await type('timeoutMs', '1.667');
        await type('model', 'small');
        await save(root);

        expect(saveSettings).toHaveBeenCalledWith('triager', {
            changes: [
                {
                    name: 'model',
                    value: 'team/small',
                    revision: 'r1',
                },
                { name: 'maxSteps', value: 40 },
            ],
        });
        expect(text(row('maxSteps'))).toContain('instead of 20');
        expect(button(root, 'Save').disabled).toBe(true);
    });

    it('does not store a value written differently, which is the one in effect', async () => {
        const { root } = await mount();

        await type('maxSteps', '020');
        expect(button(root, 'Save').disabled).toBe(true);
        await type('maxSteps', '20x');
        expect(button(root, 'Save').disabled).toBe(false);
        await type('maxSteps', '21');
        expect(button(root, 'Save').disabled).toBe(false);
    });

    it('takes an empty field as no limit where there may be none, and refuses it elsewhere', async () => {
        const saveSettings = vi.fn(async () => SETTINGS);
        const { root } = await mount({
            saveSettings,
            getSettings: async () => settings({
                name: 'maxTokens',
                value: 500,
                source: 'code',
            }),
        });

        await type('maxTokens', '');
        await type('maxSteps', '');
        await save(root);
        expect(saveSettings).not.toHaveBeenCalled();
        expect(row('maxSteps').querySelector('.ch-field-msg-error')).not.toBeNull();
        expect(row('maxTokens').querySelector('.ch-field-msg-error')).toBeNull();

        await type('maxSteps', '20');
        await save(root);
        expect(saveSettings).toHaveBeenCalledWith('triager', { changes: [{ name: 'maxTokens', value: false }] });
    });

    it('resets on save, and can take the reset back', async () => {
        const saveSettings = vi.fn(async () => settings({
            name: 'model',
            value: 'anthropic/claude',
            source: 'default',
        }));
        const { root } = await mount({ saveSettings });

        button(row('model'), 'Reset').click();
        await settle();
        expect(text(row('model'))).toContain('reset on save');
        button(row('model'), 'Undo').click();
        await settle();
        expect(button(root, 'Save').disabled).toBe(true);
        button(row('model'), 'Reset').click();
        await settle();
        await save(root);
        expect(saveSettings).toHaveBeenCalledWith('triager', {
            changes: [{
                name: 'model',
                value: null,
                revision: 'r1',
            }],
        });
        expect(input('model').value).toBe('claude');
    });

    it('keeps what was typed on a conflict, shows the stored value and saves over it', async () => {
        const stored = settings(
            {
                name: 'maxSteps',
                value: 30,
                source: 'setting',
                overridden: 20,
                revision: 's9',
            },
            {
                name: 'maxTokens',
                value: 700,
                source: 'setting',
                overridden: false,
                revision: 't9',
            },
        );
        const answers = [SETTINGS, stored];
        const saveSettings = vi.fn(async () => stored);

        saveSettings.mockRejectedValueOnce(apiError(409, 'agent_setting_changed'));

        const { root } = await mount({ saveSettings, getSettings: async () => answers.shift()! });

        await type('maxSteps', '40');
        await save(root);
        expect(root.querySelector('[role="alert"]')).not.toBeNull();
        expect(input('maxSteps').value).toBe('40');
        expect(text(row('maxSteps'))).toContain('now 30');
        expect(input('maxTokens').value).toBe('700');

        await save(root);
        expect(saveSettings).toHaveBeenLastCalledWith('triager', {
            changes: [{
                name: 'maxSteps',
                value: 40,
                revision: 's9',
            }],
        });
        expect(root.querySelector('[role="alert"]')).toBeNull();
    });

    it('shows the conflict only while something is left to save over it', async () => {
        const stored = settings({
            name: 'maxSteps',
            value: 30,
            source: 'setting',
            overridden: 20,
            revision: 's9',
        });
        const answers = [SETTINGS, stored];
        const { root } = await mount({
            saveSettings: async () => {
                throw apiError(409, 'agent_setting_changed');
            },
            getSettings: async () => answers.shift()!,
        });

        await type('maxSteps', '40');
        await save(root);
        expect(root.querySelector('[role="alert"]')).not.toBeNull();
        await type('maxSteps', '30');
        expect(root.querySelector('[role="alert"]')).toBeNull();
        expect(button(root, 'Save').disabled).toBe(true);

        // a new edit starts from the stored value, so nobody is overwritten
        await type('maxSteps', '35');
        expect(root.querySelector('[role="alert"]')).toBeNull();
    });

    it('sends one request for a form submitted twice', async () => {
        const saveSettings = vi.fn(async () => SETTINGS);
        const { root } = await mount({ saveSettings });

        await type('maxSteps', '40');

        const form = root.querySelector('form')!;

        form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        await settle();
        expect(saveSettings).toHaveBeenCalledTimes(1);
    });

    it('saves a model without the blanks around its parts, and nothing when only blanks were added', async () => {
        const saveSettings = vi.fn(async () => SETTINGS);
        const { root } = await mount({ saveSettings });

        await type('model', ' large ');
        expect(button(root, 'Save').disabled).toBe(true);
        await save(root);
        expect(saveSettings).not.toHaveBeenCalled();
        await type('model', ' small ');
        await save(root);
        expect(saveSettings).toHaveBeenCalledWith('triager', {
            changes: [{
                name: 'model',
                value: 'team/small',
                revision: 'r1',
            }],
        });
    });

    it('asks for the models once, also when they are refused', async () => {
        const getMany = vi.fn(async () => {
            throw apiError(403, 'forbidden');
        });

        await mount({}, { model: { getMany } });
        expect(getMany).toHaveBeenCalledTimes(1);
    });

    it('shows a refused model at its field, any other refusal under the form', async () => {
        const saveSettings = vi.fn(async (): Promise<AgentSettingsWire> => {
            throw new ApiError(400, 'bad_request', 'There is no provider "team".');
        });
        const { root } = await mount({ saveSettings });

        await type('model', 'small');
        await save(root);
        expect(text(row('model').querySelector('.ch-field-msg-error'))).toBe('There is no provider "team".');
        saveSettings.mockRejectedValueOnce(new ApiError(403, 'forbidden', 'no'));
        await save(root);
        expect(text(root)).toContain('Changing the settings needs chamvi_agent_write for triager.');
    });

    it('takes the model as one text from a principal who may not list the providers', async () => {
        const { root } = await mount({}, {
            model: {
                getMany: async () => {
                    throw apiError(403, 'forbidden');
                },
            },
        });

        expect(input('model').value).toBe('team/large');
        expect(row('model').querySelector('[role="combobox"]')).toBeNull();
        expect(root.querySelector('form')).not.toBeNull();
    });

    it('leaves a model object alone until a string is typed, also when another setting is saved', async () => {
        const saveSettings = vi.fn(async () => SETTINGS);
        const { root } = await mount({
            saveSettings,
            getSettings: async () => settings({
                name: 'model',
                value: 'anthropic.messages/claude',
                object: true,
                source: 'code',
            }),
        });

        expect(input('model').value).toBe('');
        expect(text(row('model'))).toContain('Set in code as an object: anthropic.messages/claude');
        await type('maxSteps', '40');
        await save(root);
        expect(saveSettings).toHaveBeenCalledWith('triager', { changes: [{ name: 'maxSteps', value: 40 }] });
    });

    it('only resets what an agent the app does not register left behind', async () => {
        const saveSettings = vi.fn(async () => ({
            agent: 'triager',
            registered: false,
            data: [],
        }));
        const { root } = await mount({
            saveSettings,
            getSettings: async () => ({
                agent: 'triager',
                registered: false,
                data: [
                    {
                        name: 'maxSteps',
                        value: 4,
                        source: 'setting',
                        ignored: true,
                        revision: 's1',
                    },
                    {
                        name: 'temperature',
                        value: 1,
                        source: 'setting',
                        ignored: true,
                        revision: 'x1',
                    },
                ],
            }),
        });

        expect(root.querySelector('input')).toBeNull();
        expect(text(root)).toContain('This app does not register triager.');
        button(row('temperature'), 'Reset').click();
        await settle();
        await save(root);
        expect(saveSettings).toHaveBeenCalledWith('triager', {
            changes: [{
                name: 'temperature',
                value: null,
                revision: 'x1',
            }],
        });
        expect(text(root)).toContain('No setting of triager is stored.');
    });

    it.each([
        [403, 'forbidden', 'Changing the settings needs chamvi_agent_write for triager.'],
        [404, 'agent_not_found', 'This app registers no agent triager, and no setting of it is stored.'],
        [503, 'database_unavailable', 'database_unavailable'],
    ])('answers a %i with a notice', async (status, code, message) => {
        const { root, testId } = await mount({
            getSettings: async () => {
                throw apiError(status, code);
            },
        });

        expect(text(testId('settings-error'))).toContain(message);
        expect(root.querySelector('form')).toBeNull();
    });
});
