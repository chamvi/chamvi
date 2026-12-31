/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { describe, expect, it } from 'vitest';
import { defineModelAgent } from '@chamvi/core';
import { http } from '@chamvi/http';
import { ControllableClock } from '@chamvi/test-kit';
import {
    READER_TOKEN,
    call,
    createTestApp,
    cronOn,
    tokenFor,
} from '../../utils/app.ts';
import { textModel } from '../../utils/model.ts';

function setup() {
    const clock = new ControllableClock(new Date('2026-10-19T10:30:00Z'));
    const agents = [
        defineModelAgent({
            name: 'sweep',
            model: textModel(),
            instructions: 'Sweep.',
            channels: [
                cronOn('0 * * * *', { timezone: 'Europe/Berlin' }),
                cronOn('0 9 * * *', { timezone: 'Europe/Berlin', overlap: 'queue-one' }),
            ],
        }),
        defineModelAgent({
            name: 'echo',
            model: textModel(),
            instructions: 'Echo.',
            channels: [http.on(), cronOn('*/15 * * * *')],
        }),
    ];

    return createTestApp({ agents, clock });
}

describe('GET /schedules', () => {
    it('lists every cron subscription with its next fire time', async () => {
        const { app } = setup();
        const response = await call(app, 'GET', '/schedules', { token: READER_TOKEN });

        expect(response.status).toBe(200);
        expect((await response.json()).data).toEqual([
            {
                agent: 'sweep',
                channel: 'cron',
                trigger: 'cron:0 * * * *',
                expression: '0 * * * *',
                timezone: 'Europe/Berlin',
                overlap: 'skip',
                nextAt: '2026-10-19T11:00:00.000Z',
            },
            {
                agent: 'sweep',
                channel: 'cron',
                trigger: 'cron:0 9 * * *',
                expression: '0 9 * * *',
                timezone: 'Europe/Berlin',
                overlap: 'queue-one',
                // 09:00 CEST
                nextAt: '2026-10-20T07:00:00.000Z',
            },
            {
                agent: 'echo',
                channel: 'cron',
                trigger: 'cron:*/15 * * * *',
                expression: '*/15 * * * *',
                overlap: 'skip',
                nextAt: '2026-10-19T10:45:00.000Z',
            },
        ]);
    });

    // the instants @chamvi/channel-cron fires (its scheduler/module.spec.ts)
    it.each([
        ['Saturday', '2026-01-15T00:00:00Z', '2026-01-30T00:00:00.000Z'],
        ['Sunday', '2026-05-15T00:00:00Z', '2026-05-29T00:00:00.000Z'],
    ])('announces LW for the Friday of a month that ends on a %s', async (_, now, nextAt) => {
        const { app } = createTestApp({
            clock: new ControllableClock(new Date(now)),
            agents: [defineModelAgent({
                name: 'report',
                model: textModel(),
                instructions: 'Report.',
                channels: [cronOn('0 0 LW * *', { timezone: 'UTC' })],
            })],
        });
        const response = await call(app, 'GET', '/schedules', { token: READER_TOKEN });

        expect((await response.json()).data).toMatchObject([{ expression: '0 0 LW * *', nextAt }]);
    });

    // Nuuk springs forward at 23:00 on Saturday 2026-03-28; cron-parser before 5.12 skipped that day
    it('announces the run of the day a late-night DST change falls on', async () => {
        const { app } = createTestApp({
            clock: new ControllableClock(new Date('2026-03-28T01:30:00Z')),
            agents: [defineModelAgent({
                name: 'report',
                model: textModel(),
                instructions: 'Report.',
                channels: [cronOn('0 8 * * *', { timezone: 'America/Nuuk' })],
            })],
        });
        const response = await call(app, 'GET', '/schedules', { token: READER_TOKEN });

        expect((await response.json()).data).toMatchObject([{ timezone: 'America/Nuuk', nextAt: '2026-03-28T10:00:00.000Z' }]);
    });

    it('needs chamvi_run_read', async () => {
        const { app } = setup();

        expect((await call(app, 'GET', '/schedules', { token: tokenFor() })).status).toBe(403);
        expect((await call(app, 'GET', '/schedules')).status).toBe(401);
    });
});
