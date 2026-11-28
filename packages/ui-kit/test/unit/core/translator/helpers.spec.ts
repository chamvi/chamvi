/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

// @vitest-environment happy-dom

import { install as installIlingoVue } from '@ilingo/vue';
import {
    MemoryStore,
    defineCatalog,
    defineLocale,
    defineNamespace,
    definePlural,
    defineTranslations,
} from 'ilingo';
import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';
import type { App } from 'vue';
import {
    createApp,
    defineComponent,
    h,
    nextTick,
    ref,
} from 'vue';
import { useTranslations, useTranslationsForNamespace } from '../../../../src/core/translator/helpers.ts';
import { withoutIteratorHelpers } from '../../../utils/iterator.ts';

const store = () => new MemoryStore({
    data: defineCatalog([
        defineLocale('en', [
            defineNamespace('chamviTest', [defineTranslations({
                greeting: 'Hello',
                runs: definePlural({ one: '{{count}} run', other: '{{count}} runs' }),
            })]),
            defineNamespace('chamviOther', [defineTranslations({ named: 'Hello {{name}}' })]),
        ]),
    ]),
});

let app: App | undefined;

afterEach(() => {
    app?.unmount();
    app = undefined;
    document.body.innerHTML = '';
});

async function flush(): Promise<void> {
    for (let i = 0; i < 3; i++) {
        await new Promise((resolve) => {
            setTimeout(resolve, 0);
        });
        await nextTick();
    }
}

describe('the batch translation helpers', () => {
    it('return a reactive map, keyed by key, that follows its refs', async () => {
        const count = ref(1);
        const name = ref('deploy');
        const root = document.createElement('div');

        document.body.append(root);

        const component = defineComponent({
            setup() {
                const t = useTranslationsForNamespace('chamviTest', [
                    { key: 'greeting' },
                    { key: 'runs', count },
                ]);
                const other = useTranslations([
                    {
                        namespace: 'chamviOther',
                        key: 'named',
                        data: { name },
                    },
                ]);

                return () => h('p', [t.greeting, ' ', t.runs, ' ', other.named]);
            },
        });

        app = createApp(component);
        installIlingoVue(app, { store: store(), locale: 'en' });
        withoutIteratorHelpers(() => app!.mount(root));

        expect(root.textContent).toBe('Hello 1 run Hello deploy');

        count.value = 3;
        name.value = 'digest';
        await flush();

        expect(root.textContent).toBe('Hello 3 runs Hello digest');
    });
});
