/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ToolSet } from 'ai';
import { InvalidAgentDefinitionError, inject } from '@chamvi/core';
import { isObject } from 'smob';
import { CALENDAR_WRITE_CONTEXT } from '../context/constants.ts';
import { normalizeClientOptions } from '../options/module.ts';
import type { CalendarClientOptions } from '../options/types.ts';
import { createCalendarWriteClient } from '../write-client/module.ts';
import type { ICalendarWriteClient } from '../write-client/types.ts';
import { calendarCreateTool } from './create.ts';
import { calendarDeleteTool } from './delete.ts';
import type {
    CalendarLimitSettings,
    CalendarWritable,
    CalendarWriteClientSource,
    CalendarWriteToolsOptions,
} from './types.ts';

const CALLER = 'calendarWriteTools()';

const CLIENT_METHODS = ['identity', 'calendar', 'organizer', 'create', 'findCreated', 'describe', 'remove', 'close'] as const;

function assertCalendarWriteClient(value: unknown): asserts value is ICalendarWriteClient {
    const missing = isObject(value) ? CLIENT_METHODS.filter((name) => typeof value[name] !== 'function') : CLIENT_METHODS;

    if (missing.length > 0) {
        throw new InvalidAgentDefinitionError(`${CALLER} client must be a calendar write client (createCalendarWriteClient()); ` +
            `it lacks ${missing.map((name) => `${name}()`).join(', ')}.`);
    }
}

function limitOf(value: unknown, name: string): CalendarLimitSettings | false | undefined {
    if (value !== undefined && value !== false && !isObject(value)) {
        throw new InvalidAgentDefinitionError(`${CALLER} ${name} must be an object or false.`);
    }

    return value as CalendarLimitSettings | false | undefined;
}

function sourceOf(
    accounts: CalendarWriteToolsOptions['accounts'],
    client: CalendarWriteToolsOptions['client'],
    clientOptions: CalendarClientOptions,
): CalendarWriteClientSource {
    if (accounts !== undefined && client !== undefined) {
        throw new InvalidAgentDefinitionError(`${CALLER} takes either accounts or client.`);
    }

    if (client !== undefined) {
        assertCalendarWriteClient(client);

        return () => client;
    }

    if (accounts !== undefined) {
        const own = createCalendarWriteClient(accounts, clientOptions);

        return () => own;
    }

    // the client the calendar module provided; ContextNotProvidedError (a tool error) without one
    return (ctx) => inject(ctx, CALENDAR_WRITE_CONTEXT);
}

function writableOf(calendars: unknown): CalendarWritable {
    if (calendars === undefined) {
        return () => true;
    }

    const valid = Array.isArray(calendars) && calendars.every((calendar) => typeof calendar === 'string' && calendar.length > 0);

    if (!valid) {
        throw new InvalidAgentDefinitionError(`${CALLER} calendars must be an array of calendar ids (<account>:<calendar>).`);
    }

    const allowed = new Set<string>(calendars);

    return (calendar) => allowed.has(calendar);
}

/**
 * The calendar write tools: `calendar_create` (a PUT of a new event; with
 * attendees always approved by the owner with the whole invitation, limited
 * by `createLimit`, default 20 an hour) and `calendar_delete` (a DELETE after
 * a backup artifact; approved unless the owner's own past event alone looks
 * routine to the classifier, limited by `deleteLimit`, default 20 an hour in
 * the bucket `deletes` that `mail_delete` shares). `calendars` restricts both
 * to those calendar ids. They use `client`, else a client of `accounts`, else
 * the write client the calendar module provided on the engine. Options are
 * checked when called (InvalidAgentDefinitionError).
 */
export function calendarWriteTools(options: CalendarWriteToolsOptions = {}): ToolSet {
    if (!isObject(options)) {
        throw new InvalidAgentDefinitionError(`${CALLER} options must be an object.`);
    }

    const {
        accounts,
        client,
        classifier,
        createLimit,
        deleteLimit,
        calendars,
        ...clientOptions
    } = options;

    if (classifier !== undefined && !isObject(classifier)) {
        throw new InvalidAgentDefinitionError(`${CALLER} classifier must be an object.`);
    }

    // checked even when the module's client is used; the classifier's clock and timeout come from here
    const { clock, timeoutMs } = normalizeClientOptions(clientOptions);
    const create = limitOf(createLimit, 'createLimit');
    const remove = limitOf(deleteLimit, 'deleteLimit');
    const writable = writableOf(calendars);
    const source = sourceOf(accounts, client, clientOptions);

    return {
        calendar_create: calendarCreateTool(source, { writable, ...(create !== undefined && { limit: create }) }),
        calendar_delete: calendarDeleteTool(source, {
            clock,
            timeoutMs,
            writable,
            ...(classifier?.model !== undefined && { model: classifier.model }),
            ...(remove !== undefined && { limit: remove }),
        }),
    };
}
