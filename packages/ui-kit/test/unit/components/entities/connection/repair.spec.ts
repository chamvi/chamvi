/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

// @vitest-environment happy-dom

import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import {
    createApp,
    defineComponent,
    h,
    ref,
} from 'vue';
import type { App } from 'vue';
import { ApiError } from '@chamvi/http-kit';
import type { ConnectionSettingsWire } from '@chamvi/http-kit';
import ConnectionRepair from '../../../../../src/components/entities/connection/ConnectionRepair.vue';
import { APP_CONTEXT } from '../../../../../src/core/context/constants.ts';
import type { AppContext } from '../../../../../src/core/context/types.ts';
import { fakeClient } from '../../../../utils/client.ts';
import { installFormKit } from '../../../../utils/forms.ts';
import { flush } from '../../../../utils/timers.ts';

const VIEW: ConnectionSettingsWire = {
    type: 'mail',
    state: 'failed',
    reason: 'The stored secrets cannot be read (decryption_failed): Decryption failed: the keyring holds no key "old".',
    settings: {},
    fields: [],
    revision: 3,
    generation: 'gen-1',
    resettable: true,
    restartRequired: false,
    editable: true,
    deletable: false,
};

let mounted: App | undefined;

afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    document.body.innerHTML = '';
    vi.unstubAllGlobals();
});

async function mount(resetConfig: () => Promise<ConnectionSettingsWire> = async () => VIEW) {
    const request = vi.fn(resetConfig);
    const emitted: unknown[][] = [];
    const root = document.createElement('div');

    document.body.append(root);

    // the form's: one request at a time
    const busy = ref(false);
    const exclusive = async (run: () => Promise<void>) => {
        if (busy.value) {
            return;
        }

        busy.value = true;
        await run();
        busy.value = false;
    };
    const app = createApp(defineComponent(() => () => h(ConnectionRepair, {
        name: 'mail-work',
        label: 'work',
        view: VIEW,
        busy: busy.value,
        exclusive,
        onReset: () => {
            emitted.push(['reset']);
        },
        onOutdated: (message: string) => {
            emitted.push(['outdated', message]);
        },
    })));

    installFormKit(app);
    app.provide(APP_CONTEXT, { client: fakeClient({ connection: { resetConfig: request } }) } as unknown as AppContext);
    app.mount(root);
    mounted = app;
    await flush();

    const find = (id: string) => root.querySelector<HTMLElement>(`[data-testid="${CSS.escape(id)}"]`);

    return {
        root,
        request,
        emitted,
        find,
        click: async (id: string) => {
            find(id)!.click();
            await flush();
        },
    };
}

describe('ConnectionRepair', () => {
    it('shows the hint and the reset action for a failed, editable connection', async () => {
        const repair = await mount();

        expect(repair.find('connection-repair')?.textContent).toContain('can no longer be read');
        expect(repair.find('connection-repair-reset')?.textContent?.trim()).toBe('Reset connection');
        expect(repair.root.querySelector('[role="alertdialog"]')).toBeNull();
    });

    it('asks in the page before it calls resetConfig, and moves the focus into the question and back', async () => {
        const confirm = vi.fn(() => true);

        vi.stubGlobal('confirm', confirm);

        const repair = await mount();

        await repair.click('connection-repair-reset');

        const dialog = repair.root.querySelector('[role="alertdialog"]');

        expect(dialog?.querySelector('b')?.textContent).toBe('work');
        expect(document.activeElement).toBe(repair.find('connection-repair-keep'));
        expect(repair.find('connection-repair-keep')?.textContent?.trim()).toBe('Keep connection');
        expect(repair.request).not.toHaveBeenCalled();

        await repair.click('connection-repair-keep');

        expect(repair.root.querySelector('[role="alertdialog"]')).toBeNull();
        expect(document.activeElement).toBe(repair.find('connection-repair-reset'));
        expect(repair.request).not.toHaveBeenCalled();
        expect(confirm).not.toHaveBeenCalled();
    });

    it('says what is lost, what stays and that the old key restores the connection', async () => {
        const repair = await mount();

        await repair.click('connection-repair-reset');

        const text = repair.root.querySelector('[role="alertdialog"]')!.textContent!.replace(/\s+/g, ' ');

        expect(text).toContain('secrets that cannot be read are permanently deleted and must be entered again');
        expect(text).toContain('A session stored under a key that no longer opens is deleted too and must be paired again.');
        expect(text).toContain('The saved settings stay.');
        expect(text).toContain('add it back to ENCRYPTION_KEYS as a later entry and restart the app instead');
    });

    it('calls resetConfig once with { revision, generation } of the view and emits reset', async () => {
        const answer = Promise.withResolvers<ConnectionSettingsWire>();
        const repair = await mount(() => answer.promise);

        await repair.click('connection-repair-reset');
        repair.find('connection-repair-confirm')!.click();
        await repair.click('connection-repair-confirm');

        expect(repair.request.mock.calls).toEqual([['mail-work', { revision: 3, generation: 'gen-1' }]]);
        expect(repair.emitted).toEqual([]);

        answer.resolve(VIEW);
        await flush();

        expect(repair.emitted).toEqual([['reset']]);
    });

    it('a reset refused as held keeps the question open and says what may hold it', async () => {
        const repair = await mount(() => Promise.reject(new ApiError(409, 'connection_held', 'The connection "mail-work" is held elsewhere.')));

        await repair.click('connection-repair-reset');
        await repair.click('connection-repair-confirm');

        expect(repair.find('connection-repair-error')?.textContent).toContain('The connection "mail-work" is held elsewhere.');
        expect(repair.find('connection-repair-error')?.textContent).toContain('by a running session or by another change in progress: stop the session if there is one, or try again in a minute.');
        expect(repair.root.querySelector('[role="alertdialog"]')).not.toBeNull();
        expect(repair.emitted).toEqual([]);
    });

    it('shows the code and message of a reset refused with 403', async () => {
        const repair = await mount(() => Promise.reject(new ApiError(403, 'forbidden', 'Not allowed.')));

        await repair.click('connection-repair-reset');
        await repair.click('connection-repair-confirm');

        expect(repair.find('connection-repair-error')?.textContent?.trim()).toBe('forbidden · Not allowed.');
        expect(repair.emitted).toEqual([]);
    });

    it.each(['conflict', 'connection_changed'])('hands a 409 %s to the form, whose view is out of date', async (code) => {
        const repair = await mount(() => Promise.reject(new ApiError(409, code, 'Nothing to reset.')));

        await repair.click('connection-repair-reset');
        await repair.click('connection-repair-confirm');

        expect(repair.emitted).toEqual([['outdated', 'Nothing to reset.']]);
        expect(repair.root.querySelector('[role="alertdialog"]')).toBeNull();
    });
});
