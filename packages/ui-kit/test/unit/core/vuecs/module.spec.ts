/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

// @vitest-environment happy-dom

import { TranslatorTranslationCommonKey, TranslatorTranslationNamespace } from '@chamvi/i18n';
import { injectIlingo, injectLocale } from '@ilingo/vue';
import { VCButton } from '@vuecs/button';
import { VCDescriptionList, VCEmptyState, VCStatCard } from '@vuecs/elements';
import {
    VCFormGroup,
    VCFormInput,
    VCFormSelect,
    VCFormTextarea,
} from '@vuecs/forms';
import {
    MemoryStore,
    defineCatalog,
    defineLocale,
    defineNamespace,
    defineTranslations,
} from 'ilingo';
import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';
import type { App, VNode } from 'vue';
import { createApp, h, nextTick } from 'vue';
import { installVuecs } from '../../../../src/core/vuecs/module.ts';

let app: App | undefined;

afterEach(() => {
    app?.unmount();
    app = undefined;
    document.body.innerHTML = '';
});

/** Every element under the mount point as `tag  class`, indented by depth: the class lists the themes resolve. */
function classTree(element: Element, depth = 0): string {
    const own = `${'  '.repeat(depth)}${element.tagName.toLowerCase()}  ${element.getAttribute('class') ?? ''}`.trimEnd();

    return [own, ...Array.from(element.children, (child) => classTree(child, depth + 1))].join('\n');
}

async function render(node: () => VNode): Promise<string> {
    const root = document.createElement('div');

    document.body.append(root);
    app = createApp({ render: node });
    installVuecs(app);
    app.mount(root);
    await nextTick();

    return Array.from(root.children, (child) => classTree(child)).join('\n');
}

function group(severity: 'error' | 'warning', control: () => VNode): () => VNode {
    return () => h(VCFormGroup, {
        labelContent: 'Name',
        hintContent: 'The display name',
        validation: { severity, messages: [{ key: 'required', value: 'Enter a name.' }] },
    }, { default: control });
}

describe('the vuecs themes of installVuecs', () => {
    it('renders a form group with an error and its input', async () => {
        expect(await render(group('error', () => h(VCFormInput, { modelValue: '' })))).toMatchInlineSnapshot(`
          "div  ch-field ch-field-invalid
            label  ch-field-label
            input  vc-form-input block w-full rounded-md border border-border bg-bg px-3 py-2 text-fg shadow-sm focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-ring disabled:cursor-not-allowed disabled:bg-bg-muted is-invalid
            div
              div  form-group-hint group-required ch-field-msg ch-field-msg-error
            div  ch-hint"
        `);
    });

    it('renders a form group with a warning and its textarea', async () => {
        expect(await render(group('warning', () => h(VCFormTextarea, { modelValue: '' })))).toMatchInlineSnapshot(`
          "div  ch-field
            label  ch-field-label
            textarea  block w-full rounded-md border border-border bg-bg px-3 py-2 shadow-sm focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-ring disabled:cursor-not-allowed disabled:bg-bg-muted
            div
              div  form-group-hint group-required ch-field-msg ch-field-msg-warning
            div  ch-hint"
        `);
    });

    it('renders a select with an error', async () => {
        expect(await render(() => h(VCFormSelect, {
            modelValue: null,
            options: [{ value: 'a', label: 'A' }],
            themeVariant: { severity: 'error' },
        }))).toMatchInlineSnapshot(`
          "button  vc-form-select-trigger flex w-full items-center justify-between gap-2 rounded-md border border-border bg-bg px-3 py-2 text-fg shadow-sm focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-ring data-[disabled]:cursor-not-allowed data-[disabled]:bg-bg-muted data-[placeholder]:text-fg-muted is-invalid
            span  vc-form-select-value truncate
            span  vc-form-select-icon inline-flex h-4 w-4 shrink-0 items-center justify-center text-fg-muted"
        `);
    });

    it('renders a select with a warning', async () => {
        expect(await render(() => h(VCFormSelect, {
            modelValue: null,
            options: [{ value: 'a', label: 'A' }],
            themeVariant: { severity: 'warning' },
        }))).toMatchInlineSnapshot(`
          "button  vc-form-select-trigger flex w-full items-center justify-between gap-2 rounded-md border border-border bg-bg px-3 py-2 text-fg shadow-sm focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-ring data-[disabled]:cursor-not-allowed data-[disabled]:bg-bg-muted data-[placeholder]:text-fg-muted
            span  vc-form-select-value truncate
            span  vc-form-select-icon inline-flex h-4 w-4 shrink-0 items-center justify-center text-fg-muted"
        `);
    });

    it('renders the empty variant of an empty state with its action', async () => {
        expect(await render(() => h(VCEmptyState, {
            variant: 'empty',
            title: 'No runs',
            description: 'Start one.',
            actionLabel: 'Start',
        }))).toMatchInlineSnapshot(`
          "div  vc-empty-state p-8 text-center
            h3  vc-empty-state-title text-base font-semibold text-fg leading-[1.15]
            p  vc-empty-state-description mx-auto max-w-prose text-sm text-fg-muted
            button  vc-empty-state-action ch-btn ch-btn-sm ch-btn-primary"
        `);
    });

    it('renders the noResults variant of an empty state with its action', async () => {
        expect(await render(() => h(VCEmptyState, {
            variant: 'noResults',
            title: 'Nothing matches',
            actionLabel: 'Clear filters',
        }))).toMatchInlineSnapshot(`
          "div  vc-empty-state p-8 text-center
            h3  vc-empty-state-title text-base font-semibold text-fg leading-[1.15]
            p  vc-empty-state-description mx-auto max-w-prose text-sm text-fg-muted
            button  vc-empty-state-action ch-btn ch-btn-sm"
        `);
    });

    it('renders a button', async () => {
        expect(await render(() => h(VCButton, { class: 'btn btn-primary' }, () => 'Save'))).toMatchInlineSnapshot(`
          "button  vc-button inline-flex items-center justify-center gap-2 rounded-md font-medium shadow-sm transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-60 aria-disabled:cursor-not-allowed aria-disabled:opacity-60 px-3 py-1.5 text-sm bg-primary-600 text-on-primary hover:bg-primary-700 focus:ring-primary-500 btn btn-primary
            span  vc-button-label"
        `);
    });

    it('announces a loading button in the catalog\'s words', async () => {
        await render(() => h(VCButton, { loading: true }, () => 'Save'));

        const announced = () => document.querySelector('button .vc-sr-only')?.textContent;

        expect(announced()).toBe('Loading');

        // another language's catalog reaches the button once the locale changes
        const namespace = TranslatorTranslationNamespace.COMMON;
        const key = TranslatorTranslationCommonKey.LOADING;

        app!.runWithContext(() => {
            injectIlingo().registerStore(new MemoryStore({ data: defineCatalog([defineLocale('xx', [defineNamespace(namespace, [defineTranslations({ [key]: 'Wird geladen' })])])]) }));
            injectLocale().value = 'xx';
        });
        await nextTick();

        expect(announced()).toBe('Wird geladen');
    });

    it('shows an absent stat figure and fact as the dashboard\'s em dash', async () => {
        await render(() => h('div', [
            h(VCStatCard, { label: 'Running' }),
            h(VCDescriptionList, { items: [{ key: 'key', label: 'Key' }] }),
        ]));

        expect(document.querySelector('.vc-stat-card-value')?.textContent).toBe('—');
        expect(document.querySelector('.vc-description-list-description')?.textContent).toBe('—');
    });
});
