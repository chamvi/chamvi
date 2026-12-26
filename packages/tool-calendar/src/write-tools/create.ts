/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { Tool } from 'ai';
import { ValidationError } from '@chamvi/errors';
import {
    ToolDeniedError,
    answeredApproval,
    defineEffectTool,
    once,
    toolLimitApproved,
} from '@chamvi/core';
import type { ApprovalDecision, ApprovalRequestInput, ToolContext } from '@chamvi/core';
import { isObject } from 'smob';
import { CALENDAR_DESCRIPTION_MAX_CHARS, CALENDAR_FIELD_MAX_CHARS } from '../expand/constants.ts';
import { objectSchema, signalOf } from '../tools/asserts.ts';
import { calendarResourceOf } from '../write-client/create.ts';
import { calendarAccountOf } from '../write-client/asserts.ts';
import type { CalendarCreateResult } from '../write-client/types.ts';
import { askCalendarApproval, calendarLineOf, createApprovalOf } from './approval.ts';
import { notWritableError, parseCalendarCreateInput } from './asserts.ts';
import {
    CALENDAR_CREATE_CALENDAR_ONCE,
    CALENDAR_CREATE_MAX_ATTENDEES,
    CALENDAR_CREATE_MAX_DAYS,
    CALENDAR_CREATE_REQUEST_ONCE,
} from './constants.ts';
import { calendarCreateKey } from './keys.ts';
import { 
    assertCalendarAccountIdentified, 
    calendarAccountRecordOf, 
    calendarCreateLimitOf, 
    createLimitShown, 
    isCalendarAccountReplaced, 
} from './limit.ts';
import type { CalendarCreateInput, CalendarCreateToolOptions, CalendarWriteClientSource } from './types.ts';

/** The owner's decision; a request the source chat cannot show is the model's to shorten. */
async function decisionOf(ctx: ToolContext, request: ApprovalRequestInput): Promise<ApprovalDecision> {
    try {
        return await askCalendarApproval(ctx, request);
    } catch (error) {
        if (error instanceof ValidationError) {
            throw new ValidationError(`${error.message} The approval does not fit this chat: shorten the description or ` +
                'invite fewer people and call calendar_create again; nothing was created.');
        }

        throw error;
    }
}

/** The calendar a create input names; undefined for a malformed one (the tool refuses it). */
function calendarOf(input: unknown): string | undefined {
    return isObject(input) && typeof input.calendar === 'string' ? input.calendar : undefined;
}

/** The calendar and the organizer an approval request shows: the first two lines of its body (`createBodyOf()`). */
function headLinesOf(request: Pick<ApprovalRequestInput, 'body'>): (string | undefined)[] {
    return request.body?.split('\n', 2) ?? [];
}

/** The refusal of a create whose calendar is another one than the owner approved. */
function calendarReplacedError(): ValidationError {
    return new ValidationError('calendar_create: the calendar is not the one the approval was asked for; nothing was created. ' +
        'Call calendar_create again to ask with the current calendar.');
}

/** Refuses a create whose account was replaced since the call was first made; a client without accounts refuses by itself. */
async function assertCreateAccount(source: CalendarWriteClientSource, ctx: ToolContext, calendar: string): Promise<void> {
    if (await isCalendarAccountReplaced(source, ctx, calendarAccountOf(calendar)) && source(ctx).configured !== false) {
        throw new ValidationError('calendar_create: the calendar account was replaced after this event was asked; nothing was created in the ' +
            'current account. Call calendar_create again to use the current account.');
    }
}

/** The line of the calendar the call was first made for, recorded by the first use; null when it was not read. */
async function recordedCalendarLine(ctx: ToolContext, read: () => Promise<string | null> = async () => null): Promise<string | null> {
    return once(ctx, CALENDAR_CREATE_CALENDAR_ONCE, async () => {
        try {
            return await read();
        } catch {
            return null;
        }
    });
}

export function calendarCreateTool(
    source: CalendarWriteClientSource,
    options: CalendarCreateToolOptions,
): Tool<CalendarCreateInput, CalendarCreateResult> {
    return defineEffectTool<CalendarCreateInput, CalendarCreateResult>({
        // it asks the owner itself before any invitation, with the whole event
        trust: { guardWhenTainted: false },
        description: 'Create one event in a calendar of calendar_list. Times without an offset are in the configured ' +
            'zone; with allDay: true start and end are dates and end is exclusive (a one-day event ends the next ' +
            'day). Without attendees the event is created right away. With attendees the owner always approves the ' +
            'exact invitation first (calendar, title, time, place, every attendee and the whole description), and the ' +
            'server sends the invitations when it implements CalDAV scheduling; a denial is final for this event. ' +
            'Addresses are bare (alice@example.com). When the approval is too long for the chat, shorten the ' +
            'description or invite fewer people and call calendar_create again. Creates are rate limited; over the ' +
            'limit the owner is asked instead. The result gives the event id for calendar_delete.',
        inputSchema: objectSchema<CalendarCreateInput>({
            calendar: {
                type: 'string',
                minLength: 1,
                description: 'A calendar id from calendar_list.',
            },
            title: {
                type: 'string',
                minLength: 1,
                maxLength: CALENDAR_FIELD_MAX_CHARS,
                description: 'One line.',
            },
            start: {
                type: 'string',
                minLength: 1,
                description: 'An ISO date-time (2026-11-05T09:00, in the configured zone, or with an offset); with allDay a date (2026-11-05).',
            },
            end: {
                type: 'string',
                minLength: 1,
                description: `As start, exclusive; after start and at most ${CALENDAR_CREATE_MAX_DAYS} days later.`,
            },
            allDay: {
                type: 'boolean',
                description: 'A whole-day event: start and end are dates. Default false.',
            },
            location: {
                type: 'string',
                minLength: 1,
                maxLength: CALENDAR_FIELD_MAX_CHARS,
                description: 'One line.',
            },
            description: {
                type: 'string',
                minLength: 1,
                maxLength: CALENDAR_DESCRIPTION_MAX_CHARS,
                description: 'Plain text; newlines allowed.',
            },
            attendees: {
                type: 'array',
                items: { type: 'string', minLength: 3 },
                minItems: 1,
                maxItems: CALENDAR_CREATE_MAX_ATTENDEES,
                description: `1 to ${CALENDAR_CREATE_MAX_ATTENDEES} bare addresses to invite; leave it out to invite nobody.`,
            },
        }, ['calendar', 'title', 'start', 'end']),
        // before a hook or the outbound gate asks: an approval holds for this account only
        prepare: (input, ctx) => calendarAccountRecordOf(source, ctx, calendarAccountOf(calendarOf(input) ?? '')),
        effectKey: (input, ctx) => calendarCreateKey(input, ctx),
        ...(options.limit !== false && { limit: calendarCreateLimitOf(source, options.writable, options.limit) }),
        // a create whose record never landed: its resource, named after the key (fail closed: a failed lookup throws)
        alreadyApplied: async (key, input, ctx) => {
            const calendar = calendarOf(input);
            const client = source(ctx);

            // execute refuses these (no request for a calendar the tools may not write to); the unconfigured
            // client's lookup refuses with its connection error
            if ((calendar === undefined || !options.writable(calendar)) && client.configured !== false) {
                return undefined;
            }

            const id = calendar ?? '';

            // replaced while the owner decided: execute reads the answer first, and refuses an approved create
            if (await isCalendarAccountReplaced(source, ctx, calendarAccountOf(id))) {
                return undefined;
            }

            const created = await client.findCreated(id, key, ctx.run.signal);

            if (!created) {
                // before any approval, a limit's included; the lookup above listed the calendars already
                await recordedCalendarLine(ctx, async () => calendarLineOf((await client.calendar(id, ctx.run.signal)).name, id));
            }

            return created;
        },
        execute: async (input, { abortSignal, context }) => {
            const client = source(context);
            const parsed = parseCalendarCreateInput(input, client.timezone);

            if (!options.writable(parsed.calendar)) {
                throw notWritableError('calendar_create', parsed.calendar);
            }

            const signal = signalOf(abortSignal, context);
            const limitShown = toolLimitApproved(context) ? await createLimitShown(context) : undefined;
            const lookup = async () => {
                const view = await client.calendar(parsed.calendar, signal);

                if (parsed.attendees.length === 0) {
                    return { view };
                }

                const organizer = await client.organizer(view.account, signal);

                if (organizer === undefined) {
                    throw new ValidationError(`calendar_create: account "${view.account}" has no calendar address to invite from.`);
                }

                return { view, organizer };
            };
            // recorded: a resumed call reads the answer before it looks at the account
            const request = parsed.attendees.length === 0 ? null : await once<ApprovalRequestInput | null>(
                context,
                CALENDAR_CREATE_REQUEST_ONCE,
                async () => {
                    await assertCreateAccount(source, context, parsed.calendar);

                    const { view, organizer } = await lookup();

                    assertCalendarAccountIdentified(source, context, calendarAccountOf(parsed.calendar), 'create');

                    // an approved limit approval that showed the whole create is the owner's decision on it; an agent's
                    // own limit shows nothing and another organizer is another invitation, so both are still asked
                    return limitShown?.whole && limitShown.organizer === organizer ?
                        null :
                        createApprovalOf(view, parsed, client.timezone, organizer!);
                },
            );
            let approvedCalendar = limitShown ? await recordedCalendarLine(context) : null;
            let approvedOrganizer = limitShown?.organizer !== undefined ? `From: ${limitShown.organizer}` : undefined;

            if (request) {
                const decision = await decisionOf(context, request);

                if (!decision.approved) {
                    const reason = decision.reason ? ` Reason: ${decision.reason}` : '';

                    throw new ToolDeniedError(`calendar_create: not approved; nothing was created.${reason}`);
                }

                const shown = await answeredApproval(context);

                // a crash while the answer was recorded lost what the owner was shown
                if (!shown) {
                    throw new ValidationError('calendar_create: the approval cannot be verified; nothing was created. ' +
                        'Call calendar_create again to ask for a new approval.');
                }

                approvedCalendar = headLinesOf(shown)[0] ?? '';
                approvedOrganizer = headLinesOf(shown)[1];
            }

            const { view, organizer } = await lookup();

            // the account may have been changed while the owner decided: they approved what they saw
            if (approvedCalendar !== null && approvedCalendar !== calendarLineOf(view.name, parsed.calendar)) {
                throw calendarReplacedError();
            }

            if (organizer !== undefined && approvedOrganizer !== `From: ${organizer}`) {
                throw new ValidationError('calendar_create: the organizer address of the account changed after the approval was asked; ' +
                    'nothing was created. Call calendar_create again to ask with the new organizer.');
            }

            // whoever allowed the create, nobody or an agent's own limit included, meant the account of the first run
            await assertCreateAccount(source, context, parsed.calendar);
            assertCalendarAccountIdentified(source, context, calendarAccountOf(parsed.calendar), 'create');

            const { uid, name } = calendarResourceOf(calendarCreateKey(input, context));

            return client.create({
                calendar: parsed.calendar,
                uid,
                name,
                title: parsed.title,
                start: parsed.start,
                end: parsed.end,
                ...(parsed.location !== undefined && { location: parsed.location }),
                ...(parsed.description !== undefined && { description: parsed.description }),
                ...(organizer !== undefined && { organizer }),
                attendees: parsed.attendees,
            }, signal);
        },
    });
}
