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
import type { AgentWire } from '@chamvi/http-kit';
import { RouteName } from '../../../../app/router/constants.ts';
import AgentView from '../../../../app/views/AgentView.vue';
import { fakeClient } from '../../../utils/client.ts';
import { ALL } from '../../../utils/permissions.ts';
import { mountView } from '../../../utils/view.ts';

const AGENT: AgentWire = {
    name: 'deploy',
    kind: 'model',
    channels: [],
    budget: { maxSteps: 20 },
    state: [],
    private: false,
};

let unmount: (() => void) | undefined;

afterEach(() => {
    unmount?.();
    unmount = undefined;
});

async function openTab(query: string): Promise<string | null | undefined> {
    const view = await mountView(AgentView, {
        path: `/agents/deploy${query}`,
        pattern: '/agents/:name',
        name: RouteName.AGENT,
        client: fakeClient({
            agent: { getMany: async () => ({ data: [AGENT], issues: [] }) },
            schedule: { getMany: async () => [] },
            run: {
                getMany: async () => ({
                    data: [],
                    meta: {
                        total: 0,
                        limit: 25,
                        offset: 0,
                    },
                }),
            },
        }),
        names: ALL,
    });

    unmount = view.unmount;

    return view.root.querySelector('[role="tab"][aria-selected="true"]')?.textContent?.trim().split(' ')[0];
}

describe('the agent page', () => {
    it.each([
        ['', 'Overview'],
        ['?tab=runs', 'Runs'],
        ['?tab=schedules', 'Schedules'],
        ['?tab=nope', 'Overview'],
        ['?tab', 'Overview'],
        ['?tab=runs&tab=runs', 'Overview'],
        ['?tab=runs&tab=state', 'Overview'],
    ])('opens "%s" on the tab %s', async (query, tab) => {
        expect(await openTab(query)).toBe(tab);
    });
});
