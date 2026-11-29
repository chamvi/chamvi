/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { Permission } from '@chamvi/access';
import { describe, expect, it } from 'vitest';
import { ACTIVITY_WINDOW_MS } from '../../../../app/agents/constants.ts';
import {
    activityLabel,
    canStartAgent,
    channelChips,
    createStartKeys,
    failedSummary,
    formatBudgetTime,
    hasHttpSubscription,
    hiddenRunsNotice,
    lastRunOf,
    matchesName,
    newIdempotencyKey,
    nextFireOf,
    oldestWaiting,
    parsePayload,
    summarizeActivity,
    tokenShares,
} from '../../../../app/agents/helpers/index.ts';
import type { AgentWire, ScheduleWire } from '@chamvi/http-kit';
import { withoutIteratorHelpers } from '../../../utils/iterator.ts';
import { ALL, allowedOf } from '../../../utils/permissions.ts';
import { wireRun } from '../../../utils/runs.ts';
import { translate } from '../../../utils/translate.ts';

const NOW = Date.parse('2026-10-21T12:00:00.000Z');
const ago = (hours: number) => new Date(NOW - hours * 3_600_000).toISOString();

const agent = (overrides: Partial<AgentWire> = {}): AgentWire => ({
    name: 'triage',
    kind: 'model',
    channels: [],
    budget: { maxSteps: 20 },
    state: [],
    private: false,
    ...overrides,
});

const schedule = (overrides: Partial<ScheduleWire> = {}): ScheduleWire => ({
    agent: 'triage',
    channel: 'cron',
    trigger: 'cron:0 */2 * * *',
    expression: '0 */2 * * *',
    overlap: 'skip',
    nextAt: '2026-10-21T14:00:00.000Z',
    ...overrides,
});

describe('channelChips', () => {
    it('renders github events, the cron expression and the webhook path', () => {
        const chips = channelChips(agent({
            channels: [
                { channel: 'github', id: 'github:issues.opened,issue_comment.created' },
                { channel: 'cron', id: 'nightly' },
                {
                    channel: 'webhook',
                    id: 'webhook:/refresh',
                    hook: '/channels/webhook/triage/refresh',
                },
                { channel: 'http', id: 'http' },
            ],
        }), [schedule({ trigger: 'nightly', expression: '0 2 * * *' })]);

        expect(chips).toEqual([
            {
                channel: 'github',
                id: 'github:issues.opened,issue_comment.created',
                detail: 'issues.opened,issue_comment.created',
            },
            {
                channel: 'cron',
                id: 'nightly',
                detail: '0 2 * * *',
            },
            {
                channel: 'webhook',
                id: 'webhook:/refresh',
                detail: '/refresh',
                hook: '/channels/webhook/triage/refresh',
            },
            { channel: 'http', id: 'http' },
        ]);
    });

    it('falls back to the id for a cron subscription without a schedule', () => {
        expect(channelChips(agent({ channels: [{ channel: 'cron', id: 'cron:0 8 * * *' }] }), [])[0]!.detail).toBe('0 8 * * *');
    });

    it('matches a schedule by agent, channel and subscription id', () => {
        const chips = channelChips(agent({ channels: [{ channel: 'cron-eu', id: 'nightly' }] }), [
            schedule({ trigger: 'nightly', expression: '0 2 * * *' }),
            schedule({
                channel: 'cron-eu',
                trigger: 'nightly',
                expression: '0 3 * * *',
            }),
        ]);

        expect(chips).toEqual([{
            channel: 'cron-eu',
            id: 'nightly',
            detail: '0 3 * * *',
        }]);
    });

    it('shows the part after the first colon for another channel, nothing without one', () => {
        expect(channelChips(agent({
            channels: [
                { channel: 'slack', id: 'slack:C0OPS' },
                { channel: 'mail', id: 'inbox' },
            ],
        }), [])).toEqual([
            {
                channel: 'slack',
                id: 'slack:C0OPS',
                detail: 'C0OPS',
            },
            { channel: 'mail', id: 'inbox' },
        ]);
    });
});

describe('summarizeActivity', () => {
    it('counts the runs of the last 24 h and places a mark per run', () => {
        const runs = [
            wireRun({
                id: 'a',
                status: 'running',
                createdAt: ago(0),
            }),
            wireRun({
                id: '019a5555-1234-7abc-8123-456789abcdef',
                status: 'failed',
                createdAt: ago(12),
                error: { code: 'BudgetExceeded', message: 'x' },
                usage: { inputTokens: 1000, outputTokens: 200 },
            }),
            wireRun({
                id: 'c',
                status: 'completed',
                createdAt: ago(30),
            }),
        ];
        const activity = summarizeActivity(runs, NOW, 100);

        expect(activity.count).toBe(2);
        expect(activity.saturated).toBe(false);
        expect(activity.failed).toBe(1);
        expect(activity.lastFailed?.id).toBe('019a5555-1234-7abc-8123-456789abcdef');
        expect(activity.tokens).toBe(1200);
        expect(failedSummary(activity, translate)).toBe('89abcdef · BudgetExceeded');
        expect(failedSummary(summarizeActivity([], NOW, 100), translate)).toBe('no failures');
        expect(activity.marks.map((m) => [m.id, m.status])).toEqual([['a', 'running'], ['019a5555-1234-7abc-8123-456789abcdef', 'failed']]);
        expect(activity.marks[1]!.left).toBeCloseTo(50, 5);
        expect(activity.marks[0]!.left).toBeLessThanOrEqual(99.4);
    });

    it('is saturated when the limit was reached inside the window', () => {
        const runs = [wireRun({ id: 'a', createdAt: ago(1) }), wireRun({ id: 'b', createdAt: ago(2) })];

        expect(summarizeActivity(runs, NOW, 2).saturated).toBe(true);
        expect(summarizeActivity(runs, NOW, 3).saturated).toBe(false);
        // the oldest run read is outside the window: the window is complete
        expect(summarizeActivity([...runs, wireRun({ id: 'c', createdAt: ago(25) })], NOW, 3).saturated).toBe(false);
    });

    it('uses a 24 h window', () => {
        expect(ACTIVITY_WINDOW_MS).toBe(24 * 3_600_000);
        expect(summarizeActivity([], NOW, 100)).toMatchObject({
            count: 0,
            marks: [],
            tokens: 0,
            failed: 0,
        });
    });
});

describe('tokenShares', () => {
    it('splits the tokens by agent, largest first', () => {
        const runs = [
            wireRun({ agent: 'triage', usage: { inputTokens: 700, outputTokens: 0 } }),
            wireRun({ agent: 'digest', usage: { inputTokens: 300, outputTokens: 0 } }),
        ];

        expect(tokenShares(runs)).toBe('triage 70% · digest 30%');
        expect(tokenShares([])).toBe('');
    });

    it('needs no iterator helpers (Safari before 18.4)', () => {
        const runs = [
            wireRun({ agent: 'triage', usage: { inputTokens: 700, outputTokens: 0 } }),
            wireRun({ agent: 'digest', usage: { inputTokens: 300, outputTokens: 0 } }),
        ];

        expect(withoutIteratorHelpers(() => tokenShares(runs))).toBe('triage 70% · digest 30%');
    });
});

describe('activityLabel', () => {
    it('counts the runs of the window by status, without iterator helpers', () => {
        const activity = summarizeActivity([
            wireRun({ status: 'completed', createdAt: ago(1) }),
            wireRun({ status: 'failed', createdAt: ago(2) }),
            wireRun({ status: 'completed', createdAt: ago(3) }),
        ], NOW, 100);

        expect(withoutIteratorHelpers(() => activityLabel(activity, translate))).toBe('3 runs in the last 24 h: 2 completed, 1 failed');
        expect(activityLabel(summarizeActivity([], NOW, 100), translate)).toBe('No runs in the last 24 h');
    });
});

describe('agent helpers', () => {
    it('hiddenRunsNotice names the read permission only for a private agent the session is not allowed to read', () => {
        const alfred = agent({ name: 'alfred', private: true });

        expect(hiddenRunsNotice(alfred, allowedOf(Permission.RUN_READ), translate)).toBe('Runs hidden: reading them needs chamvi_agent_read for alfred');
        expect(hiddenRunsNotice(alfred, allowedOf(Permission.RUN_READ, Permission.AGENT_READ), translate)).toBeUndefined();
        expect(hiddenRunsNotice(alfred, allowedOf(...ALL), translate)).toBeUndefined();
        expect(hiddenRunsNotice(alfred, allowedOf(), translate)).toBe('Runs hidden: reading them needs chamvi_agent_read for alfred');
        expect(hiddenRunsNotice(agent({ name: 'bob', private: false }), allowedOf(Permission.RUN_READ), translate)).toBeUndefined();
    });

    it('canStartAgent needs chamvi_agent_run and an http subscription', () => {
        const triage = agent({ channels: [{ channel: 'http', id: 'http' }] });

        expect(canStartAgent(triage, allowedOf(Permission.AGENT_RUN))).toBe(true);
        expect(canStartAgent(agent({ ...triage, private: true }), allowedOf(Permission.AGENT_RUN))).toBe(true);
        expect(canStartAgent(triage, allowedOf(Permission.AGENT_READ, Permission.RUN_READ))).toBe(false);
        expect(canStartAgent(triage, allowedOf())).toBe(false);
        expect(canStartAgent(agent(), allowedOf(...ALL))).toBe(false);
    });

    it('hasHttpSubscription', () => {
        expect(hasHttpSubscription(agent({ channels: [{ channel: 'http', id: 'http' }] }))).toBe(true);
        expect(hasHttpSubscription(agent({ channels: [{ channel: 'cron', id: 'c' }] }))).toBe(false);
    });

    it('matchesName ignores case and blanks', () => {
        expect(matchesName(agent({ name: 'release-notes' }), ' Notes ')).toBe(true);
        expect(matchesName(agent({ name: 'triage' }), 'x')).toBe(false);
        expect(matchesName(agent(), '')).toBe(true);
    });

    it('nextFireOf picks the agent\'s earliest schedule', () => {
        const list = [
            schedule({ trigger: 'a', nextAt: '2026-10-22T08:00:00.000Z' }),
            schedule({ trigger: 'b', nextAt: '2026-10-21T14:00:00.000Z' }),
            schedule({
                agent: 'digest',
                trigger: 'c',
                nextAt: '2026-10-21T13:00:00.000Z',
            }),
        ];

        expect(nextFireOf('triage', list)?.trigger).toBe('b');
        expect(nextFireOf('none', list)).toBeUndefined();
    });

    it('lastRunOf finds the newest run of a trigger', () => {
        const runs = [
            wireRun({ id: 'new', trigger: { ...wireRun().trigger, trigger: 'http' } }),
            wireRun({ id: 'cron', trigger: { ...wireRun().trigger, trigger: 'nightly' } }),
        ];

        expect(lastRunOf(runs, 'nightly')?.id).toBe('cron');
        expect(lastRunOf(runs, 'other')).toBeNull();
    });

    it('oldestWaiting is the earliest updatedAt', () => {
        const runs = [wireRun({ id: 'a', updatedAt: ago(1) }), wireRun({ id: 'b', updatedAt: ago(5) })];

        expect(oldestWaiting(runs)?.id).toBe('b');
        expect(oldestWaiting([])).toBeUndefined();
    });

    it('formatBudgetTime reads a timeout', () => {
        expect(formatBudgetTime(900_000, translate)).toBe('15 min');
        expect(formatBudgetTime(45_000, translate)).toBe('45 s');
        expect(formatBudgetTime(7_200_000, translate)).toBe('2 h');
        expect(formatBudgetTime(5_400_000, translate)).toBe('90 min');
        expect(formatBudgetTime(undefined, translate)).toBe('none');
    });

    it('parsePayload reads JSON and explains a mistake', () => {
        expect(parsePayload('{ "a": 1 }')).toEqual({ ok: true, value: { a: 1 } });
        expect(parsePayload('  ')).toEqual({ ok: true, value: {} });

        const bad = parsePayload('{ a: 1 }');

        expect(bad.ok).toBe(false);
        expect(bad.ok ? '' : bad.message).toMatch(/not valid JSON/);
    });
});

describe('createStartKeys', () => {
    it('keeps the key for a retry of the same payload and mints one otherwise', () => {
        let n = 0;
        const keys = createStartKeys(() => `k${++n}`);

        expect(keys.keyFor('{"a":1}')).toBe('k1');
        expect(keys.keyFor('{"a":1}')).toBe('k1'); // the retry after a lost answer dedupes
        expect(keys.keyFor('{"a":2}')).toBe('k2'); // an edited payload is a new start
        keys.succeeded();
        expect(keys.keyFor('{"a":2}')).toBe('k3'); // the same payload again after a success starts anew
    });

    it('mints 32 hex characters', () => {
        expect(newIdempotencyKey()).toMatch(/^[0-9a-f]{32}$/);
        expect(newIdempotencyKey()).not.toBe(newIdempotencyKey());
    });
});
