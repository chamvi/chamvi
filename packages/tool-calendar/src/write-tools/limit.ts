/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { InvalidAgentDefinitionError, once, toolPrepared } from '@chamvi/core';
import type { ToolContext, ToolLimit } from '@chamvi/core';
import { ValidationError } from '@chamvi/errors';
import { isObject } from 'smob';
import { parseCalendarEventId } from '../event-id/module.ts';
import { createBodyOf, deleteListingOf, lineOf } from './approval.ts';
import { parseCalendarCreateInput } from './asserts.ts';
import {
    CALENDAR_ACCOUNT_ONCE,
    CALENDAR_CREATE_LIMIT_BUCKET,
    CALENDAR_CREATE_LIMIT_MAX,
    CALENDAR_CREATE_LIMIT_WINDOW_MS,
    CALENDAR_CREATE_SHOWN_ONCE,
    CALENDAR_DELETE_BACKUP_ONCE,
    CALENDAR_DELETE_LIMIT_BUCKET,
    CALENDAR_DELETE_LIMIT_MAX,
    CALENDAR_DELETE_LIMIT_WINDOW_MS,
    CALENDAR_DELETE_LISTING_ONCE,
} from './constants.ts';
import type {
    CalendarAccountRecord,
    CalendarCreateInput,
    CalendarCreateShown,
    CalendarDeleteBackup,
    CalendarDeleteInput,
    CalendarDeleteShown,
    CalendarLimitSettings,
    CalendarWritable,
    CalendarWriteClientSource,
} from './types.ts';

/**
 * The create approval body of `input` (the calendar's name best effort, else its id; with attendees the
 * organizer, without which the body is not the whole invitation); undefined for an input that does not parse.
 */
async function createDetailOf(
    source: CalendarWriteClientSource,
    writable: CalendarWritable,
    input: unknown,
    ctx: ToolContext,
): Promise<(CalendarCreateShown & { body: string }) | undefined> {
    try {
        const client = source(ctx);
        const parsed = parseCalendarCreateInput(input, client.timezone);
        let name = parsed.calendar;
        let organizer: string | undefined;

        // a calendar the tools may not write to is not looked up (execute refuses it)
        if (writable(parsed.calendar)) {
            try {
                const view = await client.calendar(parsed.calendar, ctx.run.signal);

                name = view.name;

                if (parsed.attendees.length > 0) {
                    organizer = await client.organizer(view.account, ctx.run.signal);
                }
            } catch {
                // the id stands in for the name; without the organizer the invitation is asked again
            }
        }

        return {
            body: createBodyOf(name, parsed, client.timezone, organizer),
            whole: parsed.attendees.length === 0 || organizer !== undefined,
            ...(organizer !== undefined && { organizer }),
        };
    } catch {
        return undefined;
    }
}

/**
 * The limit `calendar_create` carries (internal): at most `max` creates
 * (default 20) per `windowMs` (default one hour) in `bucket` (default
 * `creates`), each weighing 1, over it an approval showing the whole create.
 * Whether it showed the whole call is recorded per call (`once()`), so
 * `execute` skips the invitation approval only after a limit approval that
 * showed every attendee.
 */
export function calendarCreateLimitOf(
    source: CalendarWriteClientSource,
    writable: CalendarWritable,
    settings: CalendarLimitSettings = {},
): ToolLimit<CalendarCreateInput> {
    return {
        max: settings.max ?? CALENDAR_CREATE_LIMIT_MAX,
        windowMs: settings.windowMs ?? CALENDAR_CREATE_LIMIT_WINDOW_MS,
        bucket: settings.bucket ?? CALENDAR_CREATE_LIMIT_BUCKET,
        onExceed: 'approve',
        weight: () => 1,
        detail: async (input, ctx) => {
            const detail = await createDetailOf(source, writable, input, ctx);

            await once<CalendarCreateShown>(ctx, CALENDAR_CREATE_SHOWN_ONCE, async () => ({
                whole: detail?.whole ?? false,
                ...(detail?.organizer !== undefined && { organizer: detail.organizer }),
            }));

            return detail?.body;
        },
    };
}

/** What this call's limit approval showed of the create (read in `execute`; nothing when it never ran). */
export async function createLimitShown(ctx: ToolContext): Promise<CalendarCreateShown> {
    const shown = await once<CalendarCreateShown | boolean>(ctx, CALENDAR_CREATE_SHOWN_ONCE, async () => ({ whole: false }));

    return typeof shown === 'object' ? shown : { whole: false };
}

/** The event id of a delete input; '' for a malformed one (the tool refuses it). */
function eventOf(input: unknown): string {
    return isObject(input) && typeof input.event === 'string' ? input.event : '';
}

/**
 * The identity of `account` now, null for an unknown one. A client without the method (one provided on the engine is not
 * checked before) fails the call: without it an approval would be bound to no account.
 */
export function calendarIdentityOf(source: CalendarWriteClientSource, ctx: ToolContext, account: string): string | null {
    const client = source(ctx);

    if (typeof client.identity !== 'function') {
        throw new InvalidAgentDefinitionError('The calendar write client has no identity(account) method, so an approval cannot be bound ' +
            'to its account; nothing was created or deleted.');
    }

    return client.identity(account) || null;
}

/**
 * What the `prepare` of a write tool records: `account` and its identity when the call is first made, before the
 * agent's `beforeToolExecution` hook or the outbound gate asks anyone. No request.
 */
export function calendarAccountRecordOf(source: CalendarWriteClientSource, ctx: ToolContext, account: string): CalendarAccountRecord {
    return { account, identity: calendarIdentityOf(source, ctx, account) };
}

/**
 * Whether `account` is another server or user than when this call was first made: a stored account can be replaced
 * while the owner decides. Compared with what `prepare` recorded. For an account a hook rewrote the input to, the
 * first use in the call records it, so `alreadyApplied` calls this before any approval of `execute` or of a limit, the
 * agent's own included. A call that waited since before `prepare` existed holds that record already, and it wins.
 */
export async function isCalendarAccountReplaced(source: CalendarWriteClientSource, ctx: ToolContext, account: string): Promise<boolean> {
    const prepared = toolPrepared<CalendarAccountRecord>(ctx);
    const recorded = await once(ctx, CALENDAR_ACCOUNT_ONCE, async () => (prepared?.account === account ?
        prepared.identity :
        calendarIdentityOf(source, ctx, account)));

    // read after the wait: the account as late as possible before what follows
    return recorded !== calendarIdentityOf(source, ctx, account);
}

/**
 * Refuses (ValidationError) a call on an account the client does not identify: two empty identities compare equal, so an
 * approval would be bound to nothing. For an account the client read from only: an unknown one refuses by itself.
 */
export function assertCalendarAccountIdentified(
    source: CalendarWriteClientSource,
    ctx: ToolContext,
    account: string,
    action: 'create' | 'delete',
): void {
    if (calendarIdentityOf(source, ctx, account) === null) {
        throw new ValidationError(`calendar_${action}: the calendar client did not identify the account; nothing was ${action}d.`);
    }
}

/** The account a delete input names; '' for a malformed one. */
export function deleteAccountOf(input: unknown): string {
    try {
        return parseCalendarEventId(eventOf(input)).account;
    } catch {
        return '';
    }
}

/** The backup this call saved, now through `save` or before a crash; null without one. */
export async function recordedDeleteBackup(
    ctx: ToolContext,
    save: () => Promise<CalendarDeleteBackup | null> = async () => null,
): Promise<CalendarDeleteBackup | null> {
    const recorded = await once<CalendarDeleteBackup | string | null>(ctx, CALENDAR_DELETE_BACKUP_ONCE, save);

    // a record of an earlier version holds the artifact id only
    return typeof recorded === 'string' ? { artifact: recorded } : recorded;
}

/** The refusal of a delete that got as far as its backup on another account. */
export function deleteUnverifiedError(): ValidationError {
    return new ValidationError('calendar_delete: the calendar account was replaced while this delete ran; whether the event was deleted ' +
        'cannot be verified. Tell the owner to check the calendar.');
}

/**
 * Refuses (ValidationError) a delete whose account was replaced since the call was first made. A client without
 * accounts refuses by itself.
 */
export async function assertDeleteAccount(source: CalendarWriteClientSource, ctx: ToolContext, account: string): Promise<void> {
    if (!await isCalendarAccountReplaced(source, ctx, account) || source(ctx).configured === false) {
        return;
    }

    // with a backup the DELETE may have reached the replaced account
    if (await recordedDeleteBackup(ctx)) {
        throw deleteUnverifiedError();
    }

    throw new ValidationError('calendar_delete: the calendar account was replaced after this delete was asked; nothing was deleted. ' +
        'Read the event again with calendar_events before you call calendar_delete again.');
}

/** `<calendar id> event <resource name>` from the id alone; an unreadable id as one cut line. */
function fallbackListingOf(event: string): string {
    try {
        const ref = parseCalendarEventId(event);

        return `${lineOf(ref.calendar)} event ${lineOf(ref.name)}`;
    } catch {
        return lineOf(event);
    }
}

/**
 * The limit `calendar_delete` carries (internal): at most `max` deletes
 * (default 20) per `windowMs` (default one hour) in `bucket` (default
 * `deletes`, shared with `mail_delete`), each weighing 1, over it an approval
 * with the event's listing line through the tools' own client. What it showed
 * is recorded per call (`once()`): the event of a real listing, or null when
 * only the fallback could be shown, so `execute` skips its own checks only
 * after an approval that showed the event.
 */
export function calendarDeleteLimitOf(
    source: CalendarWriteClientSource,
    writable: CalendarWritable,
    settings: CalendarLimitSettings = {},
): ToolLimit<CalendarDeleteInput> {
    return {
        max: settings.max ?? CALENDAR_DELETE_LIMIT_MAX,
        windowMs: settings.windowMs ?? CALENDAR_DELETE_LIMIT_WINDOW_MS,
        bucket: settings.bucket ?? CALENDAR_DELETE_LIMIT_BUCKET,
        onExceed: 'approve',
        weight: () => 1,
        // the approval's body: the listing line, else what the id alone tells; never a throw
        detail: async (input, ctx: ToolContext) => {
            const event = eventOf(input);
            const shown = await once<CalendarDeleteShown | null>(ctx, CALENDAR_DELETE_LISTING_ONCE, async () => {
                try {
                    // a calendar the tools may not write to is not read (execute refuses it)
                    if (!writable(parseCalendarEventId(event).calendar)) {
                        return null;
                    }

                    const client = source(ctx);
                    const item = await client.describe(event, ctx.run.signal);

                    if (!item) {
                        return null;
                    }

                    return { event, text: deleteListingOf(item, client.timezone) };
                } catch {
                    return null;
                }
            });

            // asked again in the same call: the recorded listing, so what covers the call is what is shown
            // a record of an earlier version holds the event only
            return shown?.event === event && typeof shown.text === 'string' ? shown.text : fallbackListingOf(event);
        },
    };
}

/** Whether the limit approval of this call listed `event` (read in `execute`, null when it never ran). */
export async function limitListingCovers(ctx: ToolContext, event: string): Promise<boolean> {
    const shown = await once<CalendarDeleteShown | null>(ctx, CALENDAR_DELETE_LISTING_ONCE, async () => null);

    return shown !== null && shown.event === event;
}
