/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { formatFireTime } from '../../app/schedules/helpers.ts';

/** The attributes `renderedText()` lists after the text: what a screen reader or a tooltip shows. */
const TEXT_ATTRIBUTES = ['aria-label', 'title', 'placeholder', 'alt'];

const collapse = (value: string) => value.replace(/\s+/g, ' ').trim();

/**
 * The text of every visible text node under `root`, whitespace collapsed, in
 * document order, one line per node; then `[attribute=value]` for every
 * element that carries one of `TEXT_ATTRIBUTES`. The same output as the e2e
 * `renderedText(page)` gives for the document body.
 */
export function renderedText(root: Element): string {
    const lines: string[] = [];
    const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);

    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = collapse(node.textContent ?? '');
        const parent = node.parentElement;

        if (text && parent && !parent.closest('script, style, template') && parent.checkVisibility({ visibilityProperty: true })) {
            lines.push(text);
        }
    }

    const selector = TEXT_ATTRIBUTES.map((name) => `[${name}]`).join(', ');

    for (const element of Array.from(root.querySelectorAll(selector))) {
        for (const name of TEXT_ATTRIBUTES) {
            const value = element.getAttribute(name);

            if (value !== null && collapse(value)) {
                lines.push(`[${name}=${collapse(value)}]`);
            }
        }
    }

    return lines.join('\n');
}

/**
 * `text` with each schedule's fire time (`formatFireTime`, the host's
 * default locale) as `<fire-time>`, so a pin holds on any host locale.
 */
export function withoutFireTimes(text: string, schedules: ReadonlyArray<{ nextAt: string; timezone?: string }>): string {
    return schedules.reduce((result, schedule) => result.split(formatFireTime(schedule.nextAt, schedule.timezone)).join('<fire-time>'), text);
}
