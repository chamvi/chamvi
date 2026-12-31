/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

// @vitest-environment happy-dom

import { Permission } from '@chamvi/access';
import type { ConnectionSettingsWire, ConnectionTypeWire } from '@chamvi/http-kit';
import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { RouteName } from '../../../../app/router/constants.ts';
import ProviderView from '../../../../app/views/ProviderView.vue';
import { apiError, fakeClient } from '../../../utils/client.ts';
import type { FakeClientOverrides } from '../../../utils/client.ts';
import {
    MODELS,
    SCRIBE,
    TRIAGER,
    modelAgent,
} from '../../../utils/models.ts';
import { ALL } from '../../../utils/permissions.ts';
import { mountView, settle } from '../../../utils/view.ts';

const TYPE: ConnectionTypeWire = {
    type: 'model-provider',
    label: 'Model provider',
    multiple: true,
    creatable: true,
    testable: false,
    fields: [{
        key: 'baseUrl',
        kind: 'string',
        label: 'Base URL',
    }],
};

const CONFIG = {
    name: 'model-provider-team',
    type: 'model-provider',
    state: 'configured',
    settings: { baseUrl: 'https://models.example.com/v1' },
    fields: [],
    editable: true,
    deletable: true,
    resettable: false,
    revision: 1,
} as unknown as ConnectionSettingsWire;

let unmount: (() => void) | undefined;

afterEach(() => {
    unmount?.();
    unmount = undefined;
});

async function mount(path: string, names: readonly string[] = ALL, getMany = async () => MODELS, overrides: FakeClientOverrides = {}) {
    const view = await mountView(ProviderView, {
        path,
        pattern: '/models/providers/:name?',
        name: RouteName.PROVIDER,
        client: fakeClient({
            agent: { getMany: async () => ({ data: [TRIAGER, SCRIBE], issues: [] }) },
            model: { getMany },
            connectionType: { getMany: async () => [TYPE] },
            connection: {
                getConfig: async () => CONFIG,
                create: async () => ({ name: 'model-provider-new', restartRequired: false }) as never,
                delete: async () => ({ restartRequired: false }) as never,
            },
        }, overrides),
        names,
    });

    ({ unmount } = view);

    return view;
}

const click = async (root: Element, label: string) => {
    Array.from(root.querySelectorAll('button')).find((element) => element.textContent?.trim() === label)!.click();
    await settle();
};

describe('the provider page', () => {
    it('names who uses a provider before it is deleted, then goes back to the models', async () => {
        const {
            root,
            router,
            testId,
        } = await mount('/models/providers/model-provider-team');

        expect(testId('connection-delete-note')).toBeNull();
        root.querySelector<HTMLElement>('[data-delete]')!.click();
        await settle();
        expect(testId('connection-delete-note')?.textContent?.trim()).toBe('Used by triager: new runs fail until another model is set.');
        await click(root.querySelector('[role="alertdialog"]')!, 'Delete account');
        expect(router.currentRoute.value.name).toBe(RouteName.MODELS);
    });

    it('asks who uses it at the delete, not when the page opened', async () => {
        const listed = vi.fn(async () => ({ data: [SCRIBE], issues: [] }));
        // no stored model: only the list of agents names it
        const { root, testId } = await mount('/models/providers/model-provider-team', ALL, async () => ({ ...MODELS, agents: [] }), { agent: { getMany: listed } });

        listed.mockResolvedValue({ data: [SCRIBE, TRIAGER], issues: [] });
        root.querySelector<HTMLElement>('[data-delete]')!.click();
        await settle();
        expect(testId('connection-delete-note')?.textContent).toContain('Used by triager');
    });

    it.each([
        ['agents', {
            agent: {
                getMany: async () => {
                    throw apiError(403, 'forbidden');
                },
            },
        }],
        ['models', {
            model: {
                getMany: async () => {
                    throw apiError(500, 'internal');
                },
            },
        }],
    ])('says when the %s could not be read, which is not the same as unused', async (_, overrides) => {
        const { root, testId } = await mount('/models/providers/model-provider-team', ALL, undefined, overrides);

        root.querySelector<HTMLElement>('[data-delete]')!.click();
        await settle();
        expect(testId('connection-delete-note')?.textContent).toContain('Could not check who uses this provider');
    });

    it('names an agent with a stored model that the list of agents leaves out', async () => {
        const { root, testId } = await mount('/models/providers/model-provider-team', ALL, undefined, { agent: { getMany: async () => ({ data: [SCRIBE], issues: [] }) } });

        root.querySelector<HTMLElement>('[data-delete]')!.click();
        await settle();
        expect(testId('connection-delete-note')?.textContent).toContain('Used by triager');
    });

    it('leaves out an agent that is listed without a model, whatever is stored of it', async () => {
        const simple = { ...modelAgent('triager'), kind: 'simple' as const };
        const { root, testId } = await mount('/models/providers/model-provider-team', ALL, undefined, { agent: { getMany: async () => ({ data: [SCRIBE, simple], issues: [] }) } });

        root.querySelector<HTMLElement>('[data-delete]')!.click();
        await settle();
        expect(root.querySelector('[role="alertdialog"]')).not.toBeNull();
        expect(testId('connection-delete-note')).toBeNull();
    });

    it('does not open a connection of another type', async () => {
        const { root, testId } = await mount('/models/providers/mail-work', ALL, undefined, {
            connection: {
                getConfig: async () => ({
                    ...CONFIG,
                    name: 'mail-work',
                    type: 'mail',
                }),
            },
        });

        expect(testId('connection-form-error')).not.toBeNull();
        expect(root.querySelector('[data-delete]')).toBeNull();
    });

    it.each([
        [ALL, RouteName.PROVIDER],
        [[Permission.CONNECTION_CREATE], RouteName.MODELS],
    ])('opens an added provider only for who may read it', async (names, target) => {
        const { root, router } = await mount('/models/providers', names);
        const input = root.querySelector<HTMLInputElement>('[data-field="account"] input')!;

        input.value = 'new';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        await settle();
        root.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        await settle();
        expect(router.currentRoute.value.name).toBe(target);
        expect(router.currentRoute.value.params.name ?? '').toBe(target === RouteName.PROVIDER ? 'model-provider-new' : '');
    });
});
