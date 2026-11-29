/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

// @vitest-environment happy-dom

import { Permission } from '@chamvi/access';
import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { ApiError } from '@chamvi/http-kit';
import type { ComponentWire } from '@chamvi/http-kit';
import { RouteName } from '../../../../app/router/constants.ts';
import ComponentsView from '../../../../app/views/ComponentsView.vue';
import { fakeClient } from '../../../utils/client.ts';
import { ALL } from '../../../utils/permissions.ts';
import { renderedText } from '../../../utils/text.ts';
import { mountView, settle } from '../../../utils/view.ts';

/*
 * The rendered text of the components view, pinned before its strings move
 * into the catalogs: the conversion must leave every line as it is. The
 * absolute times (titles) follow the test machine's zone and are left out.
 */

const NOW = Date.parse('2026-11-28T10:00:00.000Z');
const MINUTE = 60_000;
const ago = (ms: number) => new Date(NOW - ms).toISOString();

const COMPONENTS: ComponentWire[] = [
    {
        name: 'store-purge',
        kind: 'job',
        lastSuccessAt: ago(3 * MINUTE),
        lastRunAt: ago(3 * MINUTE),
    },
    {
        name: 'agents-packages',
        kind: 'job',
        lastSuccessAt: ago(60 * MINUTE),
        lastErrorAt: ago(4 * MINUTE),
        lastRunAt: ago(4 * MINUTE),
    },
    { name: 'knowledge-managed', kind: 'job' },
    {
        name: 'cron',
        kind: 'channel',
        lastSuccessAt: ago(MINUTE),
        runningSince: ago(120 * MINUTE),
    },
];

let unmount: (() => void) | undefined;

beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW });
});

afterEach(() => {
    unmount?.();
    unmount = undefined;
    vi.useRealTimers();
});

async function open(list: () => Promise<ComponentWire[]>) {
    const view = await mountView(ComponentsView, {
        path: '/components',
        pattern: '/components',
        name: RouteName.COMPONENTS,
        client: fakeClient({ component: { getMany: list } }),
        names: ALL,
    });

    unmount = view.unmount;
    await settle();

    return view;
}

/** `renderedText` without the `title` lines of the absolute times. */
const textOf = (root: Element) => renderedText(root).split('\n').filter((line) => !line.startsWith('[title=')).join('\n');

describe('the rendered text of the components view', () => {
    it('lists the jobs and channels with their status and pass times', async () => {
        const { root } = await open(async () => COMPONENTS);

        expect(textOf(root)).toMatchInlineSnapshot(`
          "operate
          /
          components
          Components
          The background jobs and channels of the app replica that answered, and when each last worked. Times are local to this browser.
          3 jobs · 1 channel
          Component
          Status
          Last success
          Last error
          Last run
          Running since
          store-purge
          job
          healthy
          3 minutes ago
          —
          3 minutes ago
          —
          agents-packages
          job
          failing
          about 1 hour ago
          4 minutes ago
          4 minutes ago
          —
          knowledge-managed
          job
          idle
          —
          —
          —
          —
          cron
          channel
          running
          1 minute ago
          —
          —
          about 2 hours ago"
        `);
        expect(Array.from(root.querySelectorAll('td[data-label]'), (cell) => cell.getAttribute('data-label'))).toMatchInlineSnapshot(`
          [
            "Status",
            "Last success",
            "Last error",
            "Last run",
            "Running since",
            "Status",
            "Last success",
            "Last error",
            "Last run",
            "Running since",
            "Status",
            "Last success",
            "Last error",
            "Last run",
            "Running since",
            "Status",
            "Last success",
            "Last error",
            "Last run",
            "Running since",
          ]
        `);
    });

    it('counts one job and one channel', async () => {
        const { root } = await open(async () => [COMPONENTS[0]!, COMPONENTS[3]!]);

        expect(textOf(root.querySelector('[data-testid="components-count"]')!)).toMatchInlineSnapshot('"1 job · 1 channel"');
    });

    it('shows an app without components', async () => {
        const { root } = await open(async () => []);

        expect(textOf(root)).toMatchInlineSnapshot(`
          "operate
          /
          components
          Components
          The background jobs and channels of the app replica that answered, and when each last worked. Times are local to this browser.
          0 jobs · 0 channels
          No components
          This app runs no background job and holds no channel with a start, so there is nothing to watch."
        `);
    });

    it('names the permission a 403 lacks', async () => {
        const { root } = await open(async () => {
            throw new ApiError(403, 'FORBIDDEN', `Missing permission "${Permission.COMPONENT_READ}".`);
        });

        expect(textOf(root)).toMatchInlineSnapshot(`
          "operate
          /
          components
          Components
          The background jobs and channels of the app replica that answered, and when each last worked. Times are local to this browser.
          Listing components needs
          chamvi_component_read
          ."
        `);
    });

    it('shows another load error', async () => {
        const { root } = await open(async () => {
            throw new ApiError(500, 'internal_error', 'store offline');
        });

        expect(textOf(root)).toMatchInlineSnapshot(`
          "operate
          /
          components
          Components
          The background jobs and channels of the app replica that answered, and when each last worked. Times are local to this browser.
          internal_error · store offline"
        `);
    });
});
