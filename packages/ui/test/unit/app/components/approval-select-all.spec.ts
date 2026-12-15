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
} from 'vitest';
import { defineComponent, h, shallowRef } from 'vue';
import type { RunWire } from '@chamvi/http-kit';
import ApprovalCallout from '../../../../app/components/approval-callout/ApprovalCallout.vue';
import { RouteName } from '../../../../app/router/constants.ts';
import { fakeClient } from '../../../utils/client.ts';
import { ALL } from '../../../utils/permissions.ts';
import { wireRun } from '../../../utils/runs.ts';
import { mountView, settle } from '../../../utils/view.ts';

const OPTIONS = [
    { id: 'ops', label: 'Ops' },
    { id: 'dev', label: 'Dev' },
    { id: 'qa', label: 'QA' },
];

const waitingRun = (wait: Record<string, unknown> = {}): RunWire => wireRun({
    status: 'waiting',
    waiting: {
        kind: 'approval',
        id: 'a1',
        approvalId: 'a1',
        toolName: 'notify',
        toolCallId: 'call-1',
        title: 'Notify which teams?',
        expiresAt: '2099-01-01T00:00:00.000Z',
        options: OPTIONS,
        multiple: true,
        ...wait,
    },
} as Partial<RunWire>);

let unmount: (() => void) | undefined;

afterEach(() => {
    unmount?.();
    unmount = undefined;
});

async function open(initial: RunWire, canAnswer = true) {
    const run = shallowRef(initial);
    const answers: unknown[][] = [];
    const view = await mountView(defineComponent({
        render: () => h(ApprovalCallout, {
            run: run.value,
            canAnswer,
            onAnswer: (...args: unknown[]) => {
                answers.push(args);
            },
        }),
    }), {
        path: '/approvals',
        pattern: '/approvals',
        name: RouteName.APPROVALS,
        client: fakeClient(),
        names: ALL,
    });

    unmount = view.unmount;

    return {
        ...view,
        run,
        answers,
        all: () => view.root.querySelector<HTMLButtonElement>('[data-testid="approval-select-all"] button'),
        states: () => Array.from(
            view.root.querySelectorAll('[data-testid="approval-option"] button[role="checkbox"]'),
            (box) => box.getAttribute('data-state'),
        ),
        option: (id: string) => view.root.querySelector<HTMLButtonElement>(`[data-option="${CSS.escape(id)}"] button`)!,
        approve: () => view.testId('approve') as HTMLButtonElement,
    };
}

describe('select all of a multi-choice approval', () => {
    it('selects and clears every option, and answers with their ids', async () => {
        const view = await open(waitingRun());

        expect(view.root.querySelector(`label[for="${CSS.escape(view.all()!.id)}"]`)?.textContent?.trim()).toBe('Select all');
        expect(view.all()!.getAttribute('aria-checked')).toBe('false');
        expect(view.approve().disabled).toBe(true);

        view.all()!.click();
        await settle();

        expect(view.states()).toEqual(['checked', 'checked', 'checked']);
        expect(view.all()!.getAttribute('aria-checked')).toBe('true');

        view.all()!.click();
        await settle();

        expect(view.states()).toEqual(['unchecked', 'unchecked', 'unchecked']);
        expect(view.approve().disabled).toBe(true);

        view.all()!.click();
        await settle();
        view.approve().click();
        await settle();

        expect(view.answers).toEqual([[true, '', ['ops', 'dev', 'qa']]]);
    });

    it('reads mixed while some options are selected and then selects the rest', async () => {
        const view = await open(waitingRun());

        view.option('dev').click();
        await settle();

        expect(view.all()!.getAttribute('aria-checked')).toBe('mixed');

        view.all()!.click();
        await settle();

        expect(view.states()).toEqual(['checked', 'checked', 'checked']);
    });

    it('starts over, with the new options, on another approval of the run', async () => {
        const view = await open(waitingRun());

        view.all()!.click();
        await settle();
        view.run.value = waitingRun({ approvalId: 'a2', options: OPTIONS.slice(0, 2) });
        await settle();

        expect(view.states()).toEqual(['unchecked', 'unchecked']);
        expect(view.all()!.getAttribute('aria-checked')).toBe('false');

        view.all()!.click();
        await settle();
        view.approve().click();
        await settle();

        expect(view.answers).toEqual([[true, '', ['ops', 'dev']]]);
    });

    it('is absent from a single choice', async () => {
        const view = await open(waitingRun({ multiple: undefined }));

        expect(view.all()).toBeNull();
    });

    it('is off for a reader who may not answer', async () => {
        const view = await open(waitingRun(), false);

        expect(view.all()!.disabled).toBe(true);
    });
});
