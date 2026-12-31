/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

// @vitest-environment happy-dom

import installButton, { VCButton } from '@vuecs/button';
import vuecs from '@vuecs/core';
import installElements, {
    VCDescriptionList,
    VCEmptyState,
    VCStatCard,
} from '@vuecs/elements';
import installForms, {
    VCFormCheckbox,
    VCFormCheckboxGroup,
    VCFormGroup,
    VCFormInput,
    VCFormSelect,
    VCFormTextarea,
} from '@vuecs/forms';
import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';
import type { App, VNode } from 'vue';
import { createApp, h, nextTick } from 'vue';
import uiKitTheme from '@chamvi/ui-kit-theme';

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
    app.use(vuecs, { themes: [uiKitTheme()] });

    for (const plugin of [installButton, installElements, installForms]) {
        app.use(plugin);
    }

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

describe('uiKitTheme', () => {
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

    it('renders a stat card as the dashboard tile', async () => {
        expect(await render(() => h(VCStatCard, {
            class: 'ch-stat-run',
            label: 'Running',
            value: 3,
            subtitle: 'right now',
        }))).toMatchInlineSnapshot(`
          "div  ch-stat-run vc-stat-card ch-card ch-stat
            div  vc-stat-card-label ch-stat-label
            div  vc-stat-card-value ch-stat-value
            div  vc-stat-card-subtitle ch-stat-sub
              span  vc-stat-card-subtitle-text"
        `);
    });

    it('renders a description list as the facts row', async () => {
        expect(await render(() => h(VCDescriptionList, {
            items: [{
                key: 'agent', 
                label: 'Agent', 
                value: 'deploy', 
            }], 
        }))).toMatchInlineSnapshot(`
          "dl  vc-description-list ch-facts
            div  vc-description-list-item ch-fact
              dt  vc-description-list-term ch-fact-term
              dd  vc-description-list-description ch-fact-value"
        `);
    });

    it('renders a segmented checkbox group as the filter bar', async () => {
        expect(await render(() => h(VCFormCheckboxGroup, { segmented: true, modelValue: ['failed'] }, () => [
            h(VCFormCheckbox, { value: 'running', labelContent: 'running' }),
            h(VCFormCheckbox, { value: 'failed', labelContent: 'failed' }),
        ]))).toMatchInlineSnapshot(`
          "div  vc-form-checkbox-group ch-seg
            button  vc-form-checkbox-segment ch-seg-item
            button  vc-form-checkbox-segment ch-seg-item vc-form-checkbox-segment-active"
        `);
    });

    it('renders a button', async () => {
        expect(await render(() => h(VCButton, { class: 'btn btn-primary' }, () => 'Save'))).toMatchInlineSnapshot(`
          "button  vc-button inline-flex items-center justify-center gap-2 rounded-md font-medium shadow-sm transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-60 aria-disabled:cursor-not-allowed aria-disabled:opacity-60 px-3 py-1.5 text-sm bg-primary-600 text-on-primary hover:bg-primary-700 focus:ring-primary-500 btn btn-primary
            span  vc-button-label"
        `);
    });

    it('leaves the font, colour and metrics of the overlays, date range and select items to the kit', () => {
        const { elements } = uiKitTheme();

        expect({
            formDateRange: elements.formDateRange?.classes,
            formSelectItem: elements.formSelect?.classes?.item,
            formSelectItemIndicator: elements.formSelect?.classes?.itemIndicator,
            modal: elements.modal?.classes,
            alertDialog: elements.alertDialog?.classes,
            alertDialogPrimary: elements.alertDialog?.variants?.tone?.primary,
            toast: elements.toast?.classes,
            toastAction: elements.toastAction?.classes,
        }).toMatchInlineSnapshot(`
          {
            "alertDialog": {
              "action": "cursor-pointer inline-flex h-9 items-center justify-center rounded-md px-4 focus:outline-none focus:ring-2 focus:ring-ring",
              "body": "flex flex-col gap-2 text-sm text-fg",
              "cancel": "cursor-pointer inline-flex h-9 items-center justify-center rounded-md border border-border bg-bg px-4 hover:bg-bg-muted focus:outline-none focus:ring-2 focus:ring-ring",
              "content": "fixed left-1/2 top-1/2 z-50 grid w-full max-w-md -translate-x-1/2 -translate-y-1/2 gap-4 rounded-lg border border-border bg-bg p-6 text-fg shadow-lg outline-none focus:outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95",
              "description": "text-sm text-fg-muted",
              "footer": "mt-2 flex flex-row items-center justify-end gap-2",
              "header": "flex flex-col gap-1.5",
              "overlay": "fixed inset-0 z-50 bg-neutral-950/60 backdrop-blur-sm data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
              "title": "text-lg font-semibold text-fg leading-[1.15]",
              "trigger": "",
            },
            "alertDialogPrimary": {
              "action": "bg-primary-600 text-on-primary hover:bg-primary-700",
            },
            "formDateRange": {
              "field": "",
              "fields": "",
              "label": "text-sm font-medium text-fg",
              "preset": "inline-flex cursor-pointer items-center rounded-md px-2.5 py-1 transition-colors hover:bg-bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50",
              "presetActive": "bg-primary-600! text-on-primary! hover:bg-primary-700!",
              "presets": "flex flex-wrap gap-1.5",
              "root": "",
            },
            "formSelectItem": "relative flex cursor-pointer select-none items-center gap-2 rounded-sm py-1.5 pl-7 outline-none data-[highlighted]:bg-bg-muted data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
            "formSelectItemIndicator": "absolute inline-flex items-center justify-center text-primary-600",
            "modal": {
              "back": "cursor-pointer inline-flex h-7 w-7 items-center justify-center rounded-md text-fg-muted hover:bg-bg-muted hover:text-fg focus:outline-none focus:ring-2 focus:ring-ring",
              "body": "flex flex-col gap-2 text-sm text-fg",
              "close": "cursor-pointer focus:outline-none focus:ring-2 focus:ring-ring",
              "closeIcon": "cursor-pointer absolute right-3 top-3 inline-flex h-7 w-7 items-center justify-center rounded-md text-fg-muted hover:bg-bg-muted hover:text-fg focus:outline-none focus:ring-2 focus:ring-ring",
              "content": "fixed left-1/2 top-1/2 z-50 grid w-full max-w-lg -translate-x-1/2 -translate-y-1/2 gap-4 rounded-lg border border-border bg-bg p-6 text-fg shadow-lg outline-none focus:outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95",
              "description": "text-sm text-fg-muted",
              "footer": "flex flex-row items-center justify-end gap-2",
              "header": "flex flex-col gap-1.5",
              "overlay": "fixed inset-0 z-50 bg-neutral-950/60 backdrop-blur-sm data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
              "title": "text-lg font-semibold text-fg leading-[1.15]",
              "trigger": "",
            },
            "toast": {
              "body": "flex flex-col gap-1 flex-1 min-w-0",
              "close": "cursor-pointer inline-flex items-center justify-center rounded-md px-2 py-1 focus:outline-none focus:ring-2 focus:ring-ring",
              "closeIcon": "cursor-pointer absolute right-2 top-2 inline-flex h-6 w-6 items-center justify-center rounded-md hover:bg-bg-muted focus:outline-none focus:ring-2 focus:ring-ring",
              "root": "relative pointer-events-auto flex w-full items-start gap-3 overflow-hidden rounded-md border border-border bg-bg p-4 pr-8 text-sm text-fg shadow-lg data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:fade-in-0 data-[state=closed]:fade-out-0 data-[state=open]:slide-in-from-right-full data-[state=closed]:slide-out-to-right-full data-[swipe=move]:translate-x-[var(--reka-toast-swipe-move-x)] data-[swipe=cancel]:translate-x-0 data-[swipe=end]:translate-x-[var(--reka-toast-swipe-end-x)] data-[swipe=end]:animate-out data-[swipe=end]:fade-out-80",
            },
            "toastAction": {
              "root": "inline-flex items-center justify-center rounded-md border border-current px-2 py-1 hover:bg-bg-muted focus:outline-none focus:ring-2 focus:ring-ring shrink-0",
            },
          }
        `);
    });
});
