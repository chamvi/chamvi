/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

// @vitest-environment happy-dom

import { describe, expect, it } from 'vitest';
import { createApp, h } from 'vue';
import { installVuecs } from '@chamvi/ui-kit';
import StepItem from '../../../../app/components/step-item/StepItem.vue';
import { wireStep } from '../../../utils/runs.ts';
import { settle } from '../../../utils/view.ts';

describe('StepItem', () => {
    it('renders an approver kind with braces literally, never as a placeholder', async () => {
        const root = document.createElement('div');
        const app = createApp({
            render: () => h(StepItem, {
                step: wireStep(0, 'wait', {
                    name: 'deploy',
                    input: {},
                    output: {
                        approved: true,
                        reason: 'ship {it}',
                        approver: {
                            id: 'u1',
                            kind: '{name}',
                            name: 'Ada',
                        },
                    },
                }),
            }),
        });

        installVuecs(app);
        app.mount(root);
        root.querySelector<HTMLElement>('.ch-step-sum')!.click();
        await settle(30);

        const decision = Array.from(root.querySelectorAll('.ch-step-text')).map((element) => element.textContent?.replace(/\s+/g, ' ').trim());

        expect(decision).toContain('Approved by Ada ({name}) : “ship {it}”');
        app.unmount();
    });

    it('renders a compaction step with its figures and no input block', async () => {
        const root = document.createElement('div');
        const app = createApp({
            render: () => h(StepItem, {
                step: wireStep(3, 'compaction', {
                    name: 'trim',
                    output: {
                        stage: 'trim',
                        messages: { before: 1200, after: 38 },
                        tokens: { before: 9000, after: 2100 },
                    },
                    error: { code: 'incomplete_response', message: 'The summary was cut.' },
                }),
            }),
        });

        installVuecs(app);
        app.mount(root);
        root.querySelector<HTMLElement>('.ch-step-sum')!.click();
        await settle(30);

        const texts = (selector: string) => Array.from(root.querySelectorAll(selector)).map((element) => element.textContent?.trim());

        expect(texts('.ch-kind.ch-kind-compaction')).toEqual(['compaction']);
        expect(texts('.ch-title')).toEqual(['trimmed old tool results']);
        expect(texts('.ch-field-label')).toEqual(['Compaction', 'Messages', 'Tokens']);
        expect(texts('.ch-step-text')).toEqual(['trimmed old tool results', '1200 → 38', '9k → 2.1k']);
        // not "tool error": no tool failed
        expect(texts('.ch-tag-error')).toEqual(['error']);
        expect(texts('.ch-err-line')).toEqual(['incomplete_response · The summary was cut.']);
        app.unmount();
    });

    it('shows only the error of a compaction that changed nothing', async () => {
        const root = document.createElement('div');
        const app = createApp({
            render: () => h(StepItem, {
                step: wireStep(3, 'compaction', {
                    name: 'trim',
                    output: {
                        stage: 'trim',
                        messages: { before: 5, after: 5 },
                        tokens: { before: 9000, after: 9000 },
                    },
                    error: { code: 'incomplete_response', message: 'The summary was cut.' },
                }),
            }),
        });

        installVuecs(app);
        app.mount(root);
        root.querySelector<HTMLElement>('.ch-step-sum')!.click();
        await settle(30);

        expect(root.querySelectorAll('.ch-field-label, .ch-step-text')).toHaveLength(0);
        expect(root.querySelector('.ch-err-line')?.textContent?.trim()).toBe('incomplete_response · The summary was cut.');
        expect(root.textContent).not.toContain('→');
        app.unmount();
    });
});
