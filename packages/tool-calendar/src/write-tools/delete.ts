/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { Tool } from 'ai';
import { jsonSchema } from 'ai';
import { ValidationError } from '@chamvi/errors';
import {
    ToolDeniedError,
    defineEffectTool,
    once,
    toolLimitApproved,
} from '@chamvi/core';
import type { ApprovalDecision, ApprovalRequestInput, ToolContext } from '@chamvi/core';
import { isObject } from 'smob';
import { parseCalendarEventId } from '../event-id/module.ts';
import { signalOf } from '../tools/asserts.ts';
import { CALENDAR_CHANGED_MESSAGE } from '../write-client/constants.ts';
import type { CalendarDeleteItem } from '../write-client/types.ts';
import { askCalendarApproval, deleteApprovalOf } from './approval.ts';
import { notWritableError } from './asserts.ts';
import { deleteVerdictOf } from './classify.ts';
import {
    CALENDAR_DELETE_CLASSIFY_ONCE,
    CALENDAR_DELETE_PLAN_ONCE,
    CALENDAR_SERIES_MESSAGE,
} from './constants.ts';
import { calendarDeleteKey, sha256Hex } from './keys.ts';
import {
    assertCalendarAccountIdentified,
    assertDeleteAccount,
    calendarAccountRecordOf,
    calendarDeleteLimitOf,
    calendarIdentityOf,
    deleteAccountOf,
    deleteUnverifiedError,
    isCalendarAccountReplaced,
    limitListingCovers,
    recordedDeleteBackup,
} from './limit.ts';
import type {
    CalendarDeleteInput,
    CalendarDeletePlan,
    CalendarDeleteResult,
    CalendarDeleteToolOptions,
    CalendarWriteClientSource,
} from './types.ts';

/** A `calendar_delete` input checked (ValidationError): `event` a non-empty string, `series` a boolean, no other key. */
function parseCalendarDeleteInput(value: unknown): CalendarDeleteInput {
    const extra = isObject(value) && Object.keys(value).some((key) => key !== 'event' && key !== 'series');

    if (
        !isObject(value) ||
        typeof value.event !== 'string' ||
        value.event.length === 0 ||
        (value.series !== undefined && typeof value.series !== 'boolean') ||
        extra
    ) {
        throw new ValidationError('calendar_delete: the input must be { event, series? }: event an id from calendar_events, series true or false.');
    }

    return { event: value.event, ...(value.series !== undefined && { series: value.series as boolean }) };
}

const INPUT_SCHEMA = jsonSchema<CalendarDeleteInput>({
    type: 'object',
    properties: {
        event: {
            type: 'string',
            minLength: 1,
            description: 'The id of the event, from calendar_events (or calendar_create).',
        },
        series: {
            type: 'boolean',
            description: 'Required as true for a repeating event: deletes every occurrence of the series.',
        },
    },
    required: ['event'],
    additionalProperties: false,
}, {
    validate: (value) => {
        try {
            return { success: true, value: parseCalendarDeleteInput(value) };
        } catch (error) {
            return { success: false, error: error as Error };
        }
    },
});

/** The owner's decision; a request the source chat cannot show fails the call. */
async function decisionOf(ctx: ToolContext, request: ApprovalRequestInput): Promise<ApprovalDecision> {
    try {
        return await askCalendarApproval(ctx, request);
    } catch (error) {
        if (error instanceof ValidationError) {
            throw new ValidationError(`${error.message} The approval does not fit this chat; nothing was deleted.`);
        }

        throw error;
    }
}

export function calendarDeleteTool(
    source: CalendarWriteClientSource,
    options: CalendarDeleteToolOptions,
): Tool<CalendarDeleteInput, CalendarDeleteResult> {
    return defineEffectTool<CalendarDeleteInput, CalendarDeleteResult>({
        // it asks the owner itself whenever a delete is not routine; the result carries ids only
        trust: { guardWhenTainted: false },
        description: 'Delete one event by its id from calendar_events. A repeating event is deleted as a whole series ' +
            'or not at all, and needs series: true. The event\'s iCalendar is saved as a run artifact (backup) first. ' +
            'Only the owner\'s own past events without other people may be deleted right away when they look routine; ' +
            'anything else asks the owner first, and a denial is final for this call. When the event changed since ' +
            'calendar_events read it, read it again and use its new id. Deletes are rate limited; over the limit the ' +
            'owner is asked instead. status missing: the event was gone already.',
        inputSchema: INPUT_SCHEMA,
        // before a hook or the outbound gate asks: an approval holds for this account only
        prepare: (input, ctx) => calendarAccountRecordOf(source, ctx, deleteAccountOf(input)),
        effectKey: (input, ctx) => calendarDeleteKey(input, ctx),
        ...(options.limit !== false && { limit: calendarDeleteLimitOf(source, options.writable, options.limit) }),
        // runs before every limit, so an account a hook rewrote the input to is recorded before it asks; it finds nothing itself
        alreadyApplied: async (_key, input, ctx) => {
            await isCalendarAccountReplaced(source, ctx, deleteAccountOf(input));

            return undefined;
        },
        execute: async (input, { abortSignal, context }) => {
            const { event, series } = parseCalendarDeleteInput(input);
            const ref = parseCalendarEventId(event);

            if (!options.writable(ref.calendar)) {
                throw notWritableError('calendar_delete', ref.calendar);
            }

            const client = source(context);
            const signal = signalOf(abortSignal, context);

            const readEvent = async (): Promise<CalendarDeleteItem | undefined> => {
                const found = await client.describe(event, signal);

                if (found && found.etag !== ref.etag) {
                    throw new ValidationError(CALENDAR_CHANGED_MESSAGE);
                }

                if (found?.recurring && series !== true) {
                    throw new ValidationError(CALENDAR_SERIES_MESSAGE);
                }

                return found;
            };
            // deleted by this call before a crash (its backup is recorded), else gone by someone else
            const goneResult = async (): Promise<CalendarDeleteResult> => {
                const backup = await recordedDeleteBackup(context);

                if (backup?.account !== undefined && backup.account !== calendarIdentityOf(source, context, ref.account)) {
                    throw deleteUnverifiedError();
                }

                return {
                    event,
                    calendar: ref.calendar,
                    status: backup ? 'deleted' : 'missing',
                    ...(backup && { backup: backup.artifact }),
                };
            };
            // what this run read for the plan, so a routine delete reads the event once
            const read: { item?: CalendarDeleteItem } = {};

            // an approved limit approval that listed this event is the owner's decision on the call; one that
            // showed less (a fallback, an agent's own limit) is not, and the checks below still run
            if (!toolLimitApproved(context) || !await limitListingCovers(context, event)) {
                // recorded: a resumed call reads the answer before it reads the event
                const plan = await once<CalendarDeletePlan>(context, CALENDAR_DELETE_PLAN_ONCE, async () => {
                    await assertDeleteAccount(source, context, ref.account);

                    const found = await readEvent();

                    if (!found) {
                        return { gone: true };
                    }

                    assertCalendarAccountIdentified(source, context, ref.account, 'delete');
                    read.item = found;

                    // recorded: a call resumed before its plan was keeps the verdict
                    const verdict = await once(context, CALENDAR_DELETE_CLASSIFY_ONCE, () => deleteVerdictOf(context, found, {
                        clock: options.clock,
                        timeoutMs: options.timeoutMs,
                        ...(options.model !== undefined && { model: options.model }),
                    }));

                    return verdict === 'ask' ? { request: deleteApprovalOf(found, client.timezone) } : {};
                });

                if (plan.gone) {
                    return goneResult();
                }

                if (plan.request) {
                    const decision = await decisionOf(context, plan.request);

                    if (!decision.approved) {
                        const reason = decision.reason ? ` Reason: ${decision.reason}` : '';

                        throw new ToolDeniedError(`calendar_delete: not approved; nothing was deleted.${reason}`);
                    }
                }
            }

            // before the read: an event of a replaced account would only look gone in the current one
            await assertDeleteAccount(source, context, ref.account);

            const account = calendarIdentityOf(source, context, ref.account);
            const item = read.item ?? await readEvent();

            if (!item) {
                return goneResult();
            }

            // before the backup, whose record names the account
            assertCalendarAccountIdentified(source, context, ref.account, 'delete');

            const key = calendarDeleteKey(input, context);
            const backup = await recordedDeleteBackup(context, () => context.artifacts.put({
                key: `calendar_delete:${sha256Hex(key).slice(0, 32)}`,
                mediaType: 'text/calendar',
                filename: item.name,
                data: item.data,
            }).then((artifact) => ({ artifact: artifact.id, account })));

            // whoever allowed the delete, nobody or an agent's own limit included, meant the account of the first run
            await assertDeleteAccount(source, context, ref.account);
            assertCalendarAccountIdentified(source, context, ref.account, 'delete');

            const status = await client.remove(event, signal);

            return {
                event,
                calendar: item.calendar,
                status,
                ...(backup && { backup: backup.artifact }),
            };
        },
    });
}
