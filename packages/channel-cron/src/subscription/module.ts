/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ChannelSubscription } from '@chamvi/core';
import { InvalidAgentDefinitionError, assertConcurrencyMaxRuns } from '@chamvi/core';
import { CronExpressionParser } from 'cron-parser';
import { CRON_CHANNEL_NAME } from '../channel/constants.ts';
import { OVERLAP_POLICIES } from './constants.ts';
import { readCronConversation } from './helpers.ts';
import type { CronSubscriber, CronSubscriptionOptions } from './types.ts';

/**
 * A subscription of `channel` (a cron channel's name) firing on
 * `expression`. Throws InvalidAgentDefinitionError for an expression or
 * timezone cron-parser refuses, `LW` in a list of days, `?` as one day field beside a restricted other one, an
 * unknown overlap policy, an empty id, or a `conversation` without a non-blank `text` (and vice versa) or with a
 * blank field.
 */
export function createCronSubscription(
    channel: string,
    expression: string,
    options: CronSubscriptionOptions = {},
): ChannelSubscription {
    assertConcurrencyMaxRuns(options.concurrencyMaxRuns, 'cron.on() concurrencyMaxRuns');

    try {
        CronExpressionParser.parse(expression, options.timezone ? { tz: options.timezone } : {});
    } catch (e) {
        throw new InvalidAgentDefinitionError(
            `Invalid cron expression "${expression}": ${Error.isError(e) ? e.message : String(e)}`,
        );
    }

    // fields count from the end: a leading seconds field is optional
    const fields = expression.trim().split(/\s+/);
    const dayOfMonth = fields.at(-3);
    const dayOfWeek = fields.at(-1);

    // cron-parser reads `1,LW`, croner (which fires the ticks) only `LW` alone
    if (dayOfMonth?.includes('LW') && dayOfMonth !== 'LW') {
        throw new InvalidAgentDefinitionError(`Invalid cron expression "${expression}": LW must be the only day of the month.`);
    }

    // cron-parser reads `?` as `*`, croner as every day beside the days of the other field: it fires daily
    if (dayOfWeek === '?' && dayOfMonth !== '*' && dayOfMonth !== '?') {
        throw new InvalidAgentDefinitionError(`Invalid cron expression "${expression}": use "*" instead of "?" as the day of the week.`);
    }

    if (dayOfMonth === '?' && dayOfWeek !== '*' && dayOfWeek !== '?') {
        throw new InvalidAgentDefinitionError(`Invalid cron expression "${expression}": use "*" instead of "?" as the day of the month.`);
    }

    if (options.timezone !== undefined) {
        try {
            // cron-parser takes any zone name; Intl refuses one it does not know
            Intl.DateTimeFormat('en-US', { timeZone: options.timezone }).resolvedOptions();
        } catch {
            throw new InvalidAgentDefinitionError(`Cron "${expression}" has an invalid timezone "${String(options.timezone)}".`);
        }
    }

    const overlap = options.overlap ?? 'skip';

    if (!OVERLAP_POLICIES.includes(overlap)) {
        throw new InvalidAgentDefinitionError(`Cron "${expression}" has an unknown overlap policy "${String(overlap)}".`);
    }

    if (options.id !== undefined && (typeof options.id !== 'string' || options.id.length === 0)) {
        throw new InvalidAgentDefinitionError(`Cron "${expression}" needs a non-empty id.`);
    }

    const conversation = readCronConversation(
        options.conversation,
        options.text,
        (reason) => new InvalidAgentDefinitionError(`Cron "${expression}" ${reason}`),
    );

    return {
        channel,
        id: options.id ?? `cron:${expression}`,
        ...(options.concurrencyMaxRuns !== undefined ? { concurrencyMaxRuns: options.concurrencyMaxRuns } : {}),
        options: {
            expression,
            timezone: options.timezone,
            overlap,
            payload: options.payload,
            ...conversation,
        },
    };
}

/**
 * Subscriptions for the default cron channel (`cronChannel()`, named
 * `cron`): `cron.on('0 8 * * 1-5', { timezone: 'Europe/Berlin' })`. Pure
 * data, so agent folders use it without a channel instance; a second cron
 * channel makes its subscriptions with its own `on()`.
 */
export const cron: CronSubscriber = { on: (expression, options) => createCronSubscription(CRON_CHANNEL_NAME, expression, options) };
