/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { defineTheme } from '@vuecs/core';
import type { Theme } from '@vuecs/core';
import tailwindTheme from '@vuecs/theme-tailwind';

// `ThemeElements` in @vuecs/core is empty until a component package's module
// augmentation loads; these imports pull in the declarations for the element
// keys styled below, so they type-check in every consumer compiling this file.
import type {} from '@vuecs/elements';
import type {} from '@vuecs/forms';
import type {} from '@vuecs/overlays';

/**
 * A class list of the Tailwind theme without the given utilities. The kit's
 * element rules (`h1, h2, h3` and `button, input, select, textarea` in
 * styles/base.css) set the font and colour of these elements; a utility would
 * beat them from its later layer.
 */
function withoutUtilities(theme: Theme, path: string[], drop: string[]): string {
    let value: unknown = theme.elements;

    for (const key of path) {
        value = (value as Record<string, unknown> | undefined)?.[key];
    }

    return String(value ?? '').split(/\s+/).filter((name) => name && !drop.includes(name)).join(' ');
}

/**
 * The kit's theme: `@vuecs/theme-tailwind` with the dashboard's classes on
 * top (`assets/css`). Each value replaces the Tailwind theme's class list of
 * that element.
 *
 *     app.use(vuecs, { themes: [uiKitTheme()] });
 */
export default function uiKitTheme(): Theme {
    const tailwind = tailwindTheme();
    const drop = (path: string[], names: string[]) => withoutUtilities(tailwind, path, names);
    // a heading keeps the theme's size and takes the line height of base.css
    const heading = (path: string[]) => `${drop(path, [])} leading-[1.15]`;

    return defineTheme({
        extends: [tailwind],
        elements: {
            // a VCFormGroup is a `.ch-field` with the mockup's label, hint and message
            // classes, and a control of an invalid field gets `is-invalid`; a pristine
            // required field (severity `warning`) keeps its plain border
            formGroup: {
                classes: {
                    root: 'ch-field',
                    label: 'ch-field-label',
                    hint: 'ch-hint',
                    validationError: 'ch-field-invalid',
                    validationWarning: '',
                },
            },
            validationGroup: {
                classes: { item: 'ch-field-msg' },
                variants: {
                    severity: {
                        error: { item: 'ch-field-msg-error' },
                        warning: { item: 'ch-field-msg-warning' },
                        success: { item: '' },
                    },
                },
            },
            // the controls take their font from base.css, the size from the kit's control rule
            formInput: {
                classes: { root: drop(['formInput', 'classes', 'root'], ['text-sm']) },
                variants: { severity: { error: { root: 'is-invalid' }, warning: { root: '' } } },
            },
            formTextarea: {
                classes: { root: drop(['formTextarea', 'classes', 'root'], ['text-sm', 'text-fg']) },
                variants: { severity: { error: { root: 'is-invalid' }, warning: { root: '' } } },
            },
            formSelect: {
                classes: {
                    trigger: drop(['formSelect', 'classes', 'trigger'], ['text-sm']),
                    // the item's padding and indicator are the vendor CSS's (@vuecs/forms)
                    item: drop(['formSelect', 'classes', 'item'], ['pr-2']),
                    itemIndicator: drop(['formSelect', 'classes', 'itemIndicator'], ['left-2', 'h-3.5', 'w-3.5']),
                },
                variants: { severity: { error: { trigger: 'is-invalid' }, warning: { trigger: '' } } },
            },
            formSelectSearch: {
                classes: { input: drop(['formSelectSearch', 'classes', 'input'], ['text-sm']) },
                variants: { severity: { error: { input: 'is-invalid' }, warning: { input: '' } } },
            },
            // the layout is the vendor CSS's, which `.ch-date-range` (pages.css) lays out as
            // a row; the theme's flex utilities would beat that from their later layer
            formDateRange: {
                classes: {
                    root: '',
                    fields: '',
                    field: '',
                    preset: drop(['formDateRange', 'classes', 'preset'], ['text-xs', 'font-medium', 'text-fg-muted', 'hover:text-fg']),
                },
            },
            // a VCEmptyState sits inside a `.ch-card`, which is its frame, so it drops the
            // theme's dashed border; its built-in button is the dashboard's `.ch-btn`
            // (`.ch-btn-primary` for the `empty` variant)
            emptyState: {
                classes: {
                    root: 'p-8 text-center',
                    title: heading(['emptyState', 'classes', 'title']),
                    action: 'ch-btn ch-btn-sm',
                },
                variants: { variant: { empty: { action: 'ch-btn-primary' }, noResults: { action: '' } } },
            },
            // a segmented VCFormCheckboxGroup is the mockup's filter bar (`.ch-seg`, pages.css);
            // the checked segment is styled by its `data-state`
            formCheckboxGroup: { classes: { segmented: 'ch-seg' } },
            formCheckbox: {
                classes: {
                    segment: 'ch-seg-item',
                    segmentActive: '',
                    segmentIndeterminate: '',
                },
            },
            // a VCStatCard is the dashboard's stat tile (`.ch-stat`, pages.css); a colour
            // class on the root (`ch-stat-run`) tints its label mark
            statCard: {
                classes: {
                    root: 'ch-card ch-stat',
                    label: 'ch-stat-label',
                    value: 'ch-stat-value',
                    subtitle: 'ch-stat-sub',
                    subtitleText: '',
                    timestamp: '',
                },
            },
            // a VCDescriptionList is the facts row of a page head (`.ch-facts`, pages.css)
            descriptionList: {
                classes: {
                    root: 'ch-facts',
                    item: 'ch-fact',
                    term: 'ch-fact-term',
                    description: 'ch-fact-value',
                },
            },
            // in the dashboard's dialogs `.ch-modal h2` sets the size
            modal: { classes: { title: heading(['modal', 'classes', 'title']) } },
            alertDialog: {
                classes: {
                    title: heading(['alertDialog', 'classes', 'title']),
                    cancel: drop(['alertDialog', 'classes', 'cancel'], ['text-sm', 'font-medium', 'text-fg']),
                    action: drop(['alertDialog', 'classes', 'action'], ['text-sm', 'font-medium']),
                },
                variants: { tone: { primary: { action: drop(['alertDialog', 'variants', 'tone', 'primary', 'action'], ['text-on-primary']) } } },
            },
            toast: {
                classes: {
                    close: drop(['toast', 'classes', 'close'], ['text-xs', 'font-medium', 'text-fg-muted', 'hover:text-fg']),
                    closeIcon: drop(['toast', 'classes', 'closeIcon'], ['text-fg-muted', 'hover:text-fg']),
                },
            },
            toastAction: { classes: { root: drop(['toastAction', 'classes', 'root'], ['text-xs', 'font-medium']) } },
        },
    });
}
