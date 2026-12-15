/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

// @vitest-environment happy-dom

import { injectIlingo, injectLocale } from '@ilingo/vue';
import { useLocale } from '@vuecs/core';
import { installLocale, useLocaleManager } from '@vuecs/locale';
import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import type { App } from 'vue';
import { createApp, nextTick } from 'vue';
import { installVuecs } from '../../../../src/core/vuecs/module.ts';

/*
 * Review Focus 5: the browser language must not reach vuecs' locale (month
 * names, number formats) nor the catalogs, and installing must not rewrite
 * <html lang> or write the vc-locale entry, which signOut does not clear.
 */

let app: App | undefined;

function createKitApp(): App {
    app = createApp({ render: () => null });

    return app;
}

async function mountKit(): Promise<App> {
    const kit = createKitApp();

    installVuecs(kit);
    kit.mount(document.createElement('div'));
    await nextTick();

    return kit;
}

beforeEach(() => {
    vi.spyOn(window.navigator, 'language', 'get').mockReturnValue('de-DE');
    vi.spyOn(window.navigator, 'languages', 'get').mockReturnValue(['de-DE', 'de']);
    document.documentElement.lang = 'en';
    localStorage.clear();
});

afterEach(() => {
    app?.unmount();
    app = undefined;
    vi.restoreAllMocks();
    localStorage.clear();
    document.documentElement.lang = '';
});

describe('installVuecs with a de-DE browser', () => {
    it('reaches @vuecs/locale when nothing pins it (the stub works)', () => {
        const handles = installLocale(createKitApp(), {
            persist: false,
            syncLang: false,
        });

        expect(handles.resolved.value).toBe('de-DE');
    });

    it('pins the vuecs locale to en-US and the catalogs to en', async () => {
        const kit = await mountKit();
        const read = kit.runWithContext(() => ({
            vuecs: useLocale().value,
            manager: useLocaleManager().resolved.value,
            ilingo: injectLocale().value,
        }));

        expect(read).toEqual({
            vuecs: 'en-US',
            manager: 'en-US',
            ilingo: 'en',
        });
    });

    it('keeps en-US after an override or a reset at runtime', async () => {
        const kit = await mountKit();
        const {
            manager, 
            vuecs, 
            ilingo, 
        } = kit.runWithContext(() => ({
            manager: useLocaleManager(),
            vuecs: useLocale(),
            ilingo: injectLocale(),
        }));
        const read = () => ({
            vuecs: vuecs.value,
            manager: manager.resolved.value,
            ilingo: ilingo.value,
        });
        const pinned = {
            vuecs: 'en-US',
            manager: 'en-US',
            ilingo: 'en',
        };

        manager.set('de-DE');
        await nextTick();

        expect(read()).toEqual(pinned);

        manager.reset();
        await nextTick();

        expect(read()).toEqual(pinned);
        expect(document.documentElement.lang).toBe('en');
        expect(localStorage.length).toBe(0);
    });

    it('leaves <html lang> and localStorage alone', async () => {
        await mountKit();

        expect(document.documentElement.lang).toBe('en');
        expect(localStorage.length).toBe(0);
    });

    it('registers the chamvi catalogs and keeps the English validation messages', async () => {
        const kit = await mountKit();
        const ilingo = kit.runWithContext(() => injectIlingo());

        expect(ilingo.getSync({
            locale: 'en',
            namespace: 'validup',
            key: 'required',
        })).toBe('The value is required');
        expect(ilingo.stores.size).toBe(2);
    });
});
