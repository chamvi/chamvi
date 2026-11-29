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
import type { ScheduleWire } from '@chamvi/http-kit';
import { RouteName } from '../../../../app/router/constants.ts';
import SchedulesView from '../../../../app/views/SchedulesView.vue';
import { fakeClient } from '../../../utils/client.ts';
import { ALL } from '../../../utils/permissions.ts';
import { renderedText as rawText, withoutFireTimes } from '../../../utils/text.ts';
import { mountView, settle } from '../../../utils/view.ts';

/*
 * The rendered text of the schedules view and its cards (every cron reading),
 * pinned before their strings move into the catalogs: the conversion must
 * leave every line as it is.
 */

const NOW = Date.parse('2026-11-28T10:00:00.000Z');
const MINUTE = 60_000;
const at = (ms: number) => new Date(NOW + ms).toISOString();

const schedule = (trigger: string, expression: string, offset: number, overrides: Partial<ScheduleWire> = {}): ScheduleWire => ({
    agent: 'deploy',
    channel: 'cron',
    trigger,
    expression,
    timezone: 'UTC',
    overlap: 'skip',
    nextAt: at(offset * MINUTE),
    ...overrides,
});

/** One card per reading `describeCron` knows, plus one it does not. */
const SCHEDULES: ScheduleWire[] = [
    schedule('cron:weekdays', '0 8 * * 1-5', 1),
    schedule('cron:daily', '30 7 * * *', 2),
    schedule('cron:weekends', '0 10 * * 0,6', 3),
    schedule('cron:monday', '5 9 * * 1', 4),
    schedule('cron:sunday', '5 9 * * 0', 5),
    schedule('cron:hourly', '0 * * * *', 6),
    schedule('cron:hourly-at', '15 * * * *', 7),
    schedule('cron:quarter', '*/15 * * * *', 8),
    schedule('cron:step-one', '*/1 * * * *', 9),
    schedule('cron:minute', '* * * * *', 10),
    schedule('cron:monthly', '0 0 1 * *', 11, { overlap: 'allow' }),
    schedule('cron:berlin', '0 6 * * *', 12, { agent: 'digest', timezone: 'Europe/Berlin' }),
];

/** The rendered text with the schedules' fire times as `<fire-time>` (they follow the host locale). */
const renderedText = (root: Element) => withoutFireTimes(rawText(root), SCHEDULES);

let unmount: (() => void) | undefined;

beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW });
});

afterEach(() => {
    unmount?.();
    unmount = undefined;
    vi.useRealTimers();
});

async function open(list: () => Promise<ScheduleWire[]>) {
    const view = await mountView(SchedulesView, {
        path: '/schedules',
        pattern: '/schedules',
        name: RouteName.SCHEDULES,
        client: fakeClient({ schedule: { getMany: list } }),
        names: ALL,
    });

    unmount = view.unmount;
    await settle();

    return view;
}

describe('the rendered text of the schedules view', () => {
    it('lists every cron reading', async () => {
        const { root } = await open(async () => SCHEDULES);

        expect(renderedText(root)).toMatchInlineSnapshot(`
          "operate
          /
          schedules
          Schedules
          Cron subscriptions per agent and when they fire next. Times are in each subscription's time zone.
          12 cron subscriptions
          deploy
          cron:weekdays
          0 8 * * 1-5
          weekdays 08:00 · UTC
          Next fire in
          01:00
          <fire-time>
          overlap
          skip
          deploy
          cron:daily
          30 7 * * *
          daily 07:30 · UTC
          Next fire in
          02:00
          <fire-time>
          overlap
          skip
          deploy
          cron:weekends
          0 10 * * 0,6
          weekends 10:00 · UTC
          Next fire in
          03:00
          <fire-time>
          overlap
          skip
          deploy
          cron:monday
          5 9 * * 1
          Mondays 09:05 · UTC
          Next fire in
          04:00
          <fire-time>
          overlap
          skip
          deploy
          cron:sunday
          5 9 * * 0
          Sundays 09:05 · UTC
          Next fire in
          05:00
          <fire-time>
          overlap
          skip
          deploy
          cron:hourly
          0 * * * *
          hourly · UTC
          Next fire in
          06:00
          <fire-time>
          overlap
          skip
          deploy
          cron:hourly-at
          15 * * * *
          hourly at :15 · UTC
          Next fire in
          07:00
          <fire-time>
          overlap
          skip
          deploy
          cron:quarter
          */15 * * * *
          every 15 min · UTC
          Next fire in
          08:00
          <fire-time>
          overlap
          skip
          deploy
          cron:step-one
          */1 * * * *
          every minute · UTC
          Next fire in
          09:00
          <fire-time>
          overlap
          skip
          deploy
          cron:minute
          * * * * *
          every minute · UTC
          Next fire in
          10:00
          <fire-time>
          overlap
          skip
          deploy
          cron:monthly
          0 0 1 * *
          UTC
          Next fire in
          11:00
          <fire-time>
          overlap
          allow
          digest
          cron:berlin
          0 6 * * *
          daily 06:00 · Europe/Berlin
          Next fire in
          12:00
          <fire-time>
          overlap
          skip"
        `);
    });

    it('counts a single subscription', async () => {
        const { root } = await open(async () => [SCHEDULES[0]!]);

        expect(renderedText(root.querySelector('.ch-live')!)).toMatchInlineSnapshot('"1 cron subscription"');
    });

    it('reads a subscription without a time zone in the server\'s', async () => {
        const { root } = await open(async () => [schedule('cron:local', '0 8 * * 1-5', 1, { timezone: undefined })]);

        // the fire time follows the test machine's zone: only the reading is pinned
        expect(renderedText(root.querySelector('.ch-sched-expr')!)).toMatchInlineSnapshot(`
          "0 8 * * 1-5
          weekdays 08:00 · server time zone"
        `);
    });

    it('shows an app without cron subscriptions', async () => {
        const { root } = await open(async () => []);

        expect(renderedText(root)).toMatchInlineSnapshot(`
          "operate
          /
          schedules
          Schedules
          Cron subscriptions per agent and when they fire next. Times are in each subscription's time zone.
          0 cron subscriptions
          No cron subscriptions
          No agent has a cron.on() subscription, so nothing starts on a schedule."
        `);
    });

    it('names the permission a 403 lacks', async () => {
        const { root } = await open(async () => {
            throw new ApiError(403, 'FORBIDDEN', `Missing permission "${Permission.RUN_READ}".`);
        });

        expect(renderedText(root)).toMatchInlineSnapshot(`
          "operate
          /
          schedules
          Schedules
          Cron subscriptions per agent and when they fire next. Times are in each subscription's time zone.
          Listing schedules needs
          chamvi_run_read
          ."
        `);
    });
});
