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
import type { RunWire } from '@chamvi/http-kit';
import { RouteName } from '../../../../app/router/constants.ts';
import ApprovalsView from '../../../../app/views/ApprovalsView.vue';
import { fakeClient } from '../../../utils/client.ts';
import { ALL } from '../../../utils/permissions.ts';
import { wireRun } from '../../../utils/runs.ts';
import { mountView, settle } from '../../../utils/view.ts';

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
        ...wait,
    },
} as Partial<RunWire>);

let unmount: (() => void) | undefined;

afterEach(() => {
    unmount?.();
    unmount = undefined;
    vi.useRealTimers();
});

async function open(run: RunWire, path: string) {
    const view = await mountView(ApprovalsView, {
        path,
        pattern: '/approvals',
        name: RouteName.APPROVALS,
        client: fakeClient({
            run: {
                getMany: async () => ({
                    data: [run],
                    meta: {
                        total: 1,
                        limit: 50,
                        offset: 0,
                    },
                }),
                getOne: async () => ({ ...run, steps: [] }),
            },
        }),
        names: ALL,
    });

    unmount = view.unmount;
    await settle();

    return { ...view };
}

describe('a linked approval', () => {
    it('reads expired once its time passed, without another answer of the API', async () => {
        const now = Date.parse('2026-12-15T10:00:00.000Z');

        // the pollers run on real timeouts and stay out of this test
        vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'], now });

        const view = await open(waitingRun({ expiresAt: new Date(now + 45_000).toISOString() }), '/approvals?run=r1&approval=a1');

        expect(view.testId('link-notice')).toBeNull();
        expect(view.testId('approval')?.dataset.linked).toBe('true');

        vi.advanceTimersByTime(60_000);
        await settle();

        expect(view.testId('link-notice')?.textContent).toContain('This approval expired');
        expect(view.testId('link-notice')?.dataset.kind).toBe('moved-on');
        // the inbox still lists the run as waiting: no card to answer it with
        expect(view.testId('approval')).toBeNull();
    });
});
