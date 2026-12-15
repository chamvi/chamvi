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
import type {
    AgentList,
    AgentWire,
    RunListQuery,
    RunPage,
} from '@chamvi/http-kit';
import { fromDateInput, toDateInput } from '@vuecs/forms';
import { RouteName } from '../../../../app/router/constants.ts';
import { RUN_LIST_PAGE_SIZE } from '../../../../app/runs/constants.ts';
import RunsView from '../../../../app/views/RunsView.vue';
import { fakeClient } from '../../../utils/client.ts';
import { filterOf, wireRun } from '../../../utils/runs.ts';
import { ALL } from '../../../utils/permissions.ts';
import { mountView, settle } from '../../../utils/view.ts';

const EMPTY: RunPage = {
    data: [],
    meta: {
        total: 0, 
        limit: 25, 
        offset: 0, 
    }, 
};

let unmount: (() => void) | undefined;

afterEach(() => {
    unmount?.();
    unmount = undefined;
});

const agentOf = (name: string): AgentWire => ({
    name,
    kind: 'model',
    channels: [],
    budget: { maxSteps: 20 },
    state: [],
    private: false,
});

/** The page `GET /runs` answers when `total` runs match. */
function pageOf(total: number, query?: RunListQuery): RunPage {
    const { limit = 25, offset = 0 } = filterOf(query);

    return {
        data: Array.from({ length: Math.max(0, Math.min(limit, total - offset)) }, (_, i) => wireRun({ id: `r${offset + i}` })),
        meta: {
            total,
            limit,
            offset,
        },
    };
}

async function open(path: string, answer: (query?: RunListQuery) => RunPage = () => EMPTY) {
    const queries: RunListQuery[] = [];
    const view = await mountView(RunsView, {
        path,
        pattern: '/runs',
        name: RouteName.RUNS,
        client: fakeClient({
            agent: { getMany: async (): Promise<AgentList> => ({ data: [agentOf('deploy'), agentOf('digest')], issues: [] }) },
            schedule: { getMany: async () => [] },
            run: {
                getMany: async (query?: RunListQuery) => {
                    queries.push(query ?? {});

                    return answer(query);
                },
            },
        }),
        names: ALL,
    });

    unmount = view.unmount;

    // the list's own requests: the counters and the activity cards ask for other pages
    const listed = () => filterOf(queries.filter((query) => filterOf(query).limit === RUN_LIST_PAGE_SIZE).at(-1));

    return { ...view, listed };
}

const buttonOf = (root: ParentNode, text: string) => Array.from(root.querySelectorAll<HTMLButtonElement>('button'))
    .find((element) => element.textContent?.trim() === text);

describe('the runs view', () => {
    it('shows an empty collection without an action', async () => {
        const view = await open('/runs');
        const empty = view.testId('empty');

        expect(empty?.textContent).toContain('No runs yet');
        expect(empty?.querySelector('button')).toBeNull();
    });

    it('clears the filters from the no-results state', async () => {
        const view = await open('/runs?filter[status]=cancelled');
        const empty = view.testId('empty');

        expect(empty?.textContent).toContain('No runs match these filters');

        const reset = empty?.querySelector('button');

        expect(reset?.textContent?.trim()).toBe('Clear filters');

        reset?.click();
        await settle();

        expect(view.router.currentRoute.value.query).toEqual({});
        expect(view.testId('empty')?.textContent).toContain('No runs yet');
    });

    it('toggles a status in the segmented filter: the checked segments are the query\'s statuses', async () => {
        const view = await open('/runs?filter[status]=failed&page[offset]=25');
        const segment = (status: string) => view.root.querySelector<HTMLButtonElement>(`.ch-seg [data-status="${CSS.escape(status)}"]`)!;

        expect(segment('failed').getAttribute('data-state')).toBe('checked');
        expect(segment('running').getAttribute('data-state')).toBe('unchecked');

        segment('running').click();
        await settle();

        expect(view.router.currentRoute.value.query['filter[status]']).toBe('failed,running');
        expect(view.listed()).toMatchObject({ status: ['failed', 'running'], offset: 0 });

        segment('failed').click();
        await settle();

        expect(view.router.currentRoute.value.query['filter[status]']).toBe('running');
        expect(segment('failed').getAttribute('data-state')).toBe('unchecked');
    });

    it('narrows the runs to a preset day range: the offset resets and the list refetches with the bounds', async () => {
        const view = await open('/runs?filter[status]=failed&page[offset]=25');
        const today = toDateInput(new Date());

        buttonOf(view.root, 'Today')!.click();
        await settle();

        expect(view.router.currentRoute.value.query).toEqual({
            'codec': 'url-simple',
            'filter[status]': 'failed',
            'from': today,
            'to': today,
        });
        expect(view.listed()).toMatchObject({
            status: ['failed'],
            createdAt: { gte: fromDateInput(today, 'start'), lte: fromDateInput(today, 'end') },
            offset: 0,
        });
    });

    it('reads the days from the route and clears them with the other filters', async () => {
        const view = await open('/runs?from=2026-11-01&to=2026-11-07');

        expect(view.listed().createdAt).toEqual({
            gte: fromDateInput('2026-11-01', 'start'),
            lte: fromDateInput('2026-11-07', 'end'),
        });

        const empty = view.testId('empty');

        expect(empty?.textContent).toContain('No runs match these filters');

        buttonOf(empty!, 'Clear filters')!.click();
        await settle();

        expect(view.router.currentRoute.value.query).toEqual({});
        expect(view.listed().createdAt).toBeUndefined();
    });

    it.each([
        ['the last remaining page', 26, '25'],
        ['the only page left', 10, undefined],
    ])('returns to %s when the list shrank below the selected one', async (_label, total, offset) => {
        const view = await open('/runs?page[offset]=75&filter[status]=running', (query) => pageOf(total, query));

        expect(view.router.currentRoute.value.query['page[offset]']).toBe(offset);
        expect(view.router.currentRoute.value.query['filter[status]']).toBe('running');
        expect(view.listed().offset).toBe(Number(offset ?? 0));
        expect(view.testId('runs')?.querySelectorAll('tbody tr').length).toBe(total - Number(offset ?? 0));
        expect(view.testId('runs-empty')).toBeNull();
    });

    it('keeps the empty state of a page past an empty list', async () => {
        const view = await open('/runs?page[offset]=75&filter[status]=running');

        expect(view.testId('empty')?.textContent).toContain('No runs match these filters');
        expect(view.router.currentRoute.value.query['page[offset]']).toBe('75');
    });

    it('sorts by the start: oldest first in the route and the request, back to the default without a parameter', async () => {
        const view = await open('/runs?filter[status]=running&page[offset]=25', (query) => pageOf(60, query));
        const started = () => Array.from(view.root.querySelectorAll<HTMLElement>('th')).find((head) => head.textContent?.includes('Started'))!;
        const sortable = () => Array.from(view.root.querySelectorAll('th[aria-sort]'), (head) => head.textContent?.trim());

        expect(sortable()).toEqual([started().textContent?.trim()]);
        expect(started().getAttribute('aria-sort')).toBe('descending');
        expect(view.listed().sort).toBeUndefined();
        expect(view.root.textContent).toContain('newest first');

        started().click();
        await settle();

        expect(view.router.currentRoute.value.query).toEqual({
            'codec': 'url-simple',
            'filter[status]': 'running',
            'sort': 'createdAt',
        });
        expect(view.listed()).toMatchObject({
            status: ['running'], 
            sort: 'createdAt', 
            offset: 0, 
        });
        expect(started().getAttribute('aria-sort')).toBe('ascending');
        expect(view.root.textContent).toContain('oldest first');

        started().click();
        await settle();

        expect(view.router.currentRoute.value.query).not.toHaveProperty('sort');
        expect(view.listed().sort).toBeUndefined();
        expect(started().getAttribute('aria-sort')).toBe('descending');
    });

    describe('the agent filter', () => {
        const combobox = (root: ParentNode) => root.querySelector<HTMLInputElement>('input[role="combobox"]')!;
        const optionsOf = (root: ParentNode) => Array.from(root.querySelectorAll<HTMLElement>('[role="option"]'));

        it('is labelled, reads all agents while unset and finds an agent by its name', async () => {
            const view = await open('/runs');
            const input = combobox(view.root);

            expect(view.root.querySelector(`label[for="${CSS.escape(input.id)}"]`)?.textContent?.trim()).toBe('Agent');
            expect(input.value).toBe('');
            expect(input.placeholder).toBe('all agents');

            input.focus();
            await settle();

            expect(optionsOf(view.root).map((option) => option.textContent?.trim())).toEqual(['all agents', 'deploy', 'digest']);

            input.value = 'dig';
            input.dispatchEvent(new Event('input'));
            await settle();

            const [only, ...rest] = optionsOf(view.root);

            expect(rest).toEqual([]);
            only!.click();
            await settle();

            expect(view.router.currentRoute.value.query['filter[agent]']).toBe('digest');
            expect(view.listed().agent).toBe('digest');
            expect(input.value).toBe('digest');
        });

        it('clears the agent and keeps the other filters', async () => {
            const view = await open('/runs?filter[agent]=deploy&filter[status]=failed&page[offset]=25');
            const input = combobox(view.root);

            expect(input.value).toBe('deploy');

            input.focus();
            await settle();
            optionsOf(view.root)[0]!.click();
            await settle();

            expect(view.router.currentRoute.value.query).toEqual({ 'codec': 'url-simple', 'filter[status]': 'failed' });
            expect(view.listed().agent).toBeUndefined();
            expect(input.value).toBe('');
        });
    });
});
