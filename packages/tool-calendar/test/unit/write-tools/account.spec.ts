/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { describe, expect, it } from 'vitest';
import { jsonSchema } from 'ai';
import {
    ToolDeniedError,
    approve,
    createSwappableClient,
    defineTool,
} from '@chamvi/core';
import type { AgentHooks } from '@chamvi/core';
import { mockModel } from '@chamvi/test-kit';
import type { MockResponse } from '@chamvi/test-kit';
import { createCalendarWriteClient } from '@chamvi/tool-calendar';
import { encodeCalendarEventId } from '../../../src/event-id/module.ts';
import { createFakeCalDav, fakeObjectsOf } from '../../utils/caldav.ts';
import { WRITE_ACCOUNT, createWriteEngine } from '../../utils/engine.ts';
import { calendar, vevent } from '../../utils/ics.ts';

type Hook = NonNullable<AgentHooks['beforeToolExecution']>;

/** Asks before every write, as an agent's own hook does. */
const askFirst: Hook = async (info, ctx) => {
    if (info.toolName !== 'read') {
        const decision = await approve(ctx, { title: `Hook: ${info.toolName}?` });

        if (!decision.approved) {
            throw new ToolDeniedError('Denied in the hook.');
        }
    }

    return info.input;
};

const read = defineTool({
    inputSchema: jsonSchema<Record<string, never>>({ type: 'object' }),
    trust: { taint: true },
    execute: async () => 'untrusted',
});

const call = (toolName: string, input: unknown): MockResponse => ({
    parts: [{
        type: 'tool-call',
        toolName,
        input,
        toolCallId: `call-${toolName}`,
    }],
});

const done: MockResponse = { parts: [{ type: 'text', text: 'Done.' }] };

const EVENT = {
    name: 'past.ics',
    ics: calendar(vevent('UID:past', 'DTSTART:20261020T080000Z', 'DTEND:20261020T090000Z', 'SUMMARY:Dentist')),
    etag: '"past"',
};

const PLAIN = {
    calendar: 'icloud:home',
    title: 'Focus',
    start: '2026-11-05T09:00',
    end: '2026-11-05T10:00',
};

const CASES = {
    create: { toolName: 'calendar_create', input: PLAIN },
    invite: { toolName: 'calendar_create', input: { ...PLAIN, attendees: ['a@example.com'] } },
    delete: {
        toolName: 'calendar_delete',
        input: {
            event: encodeCalendarEventId({
                calendar: 'icloud:home',
                name: EVENT.name,
                etag: EVENT.etag,
            }),
        },
    },
} as const;

/** A write call that waits for the approval of the agent's hook or of the trust gate, with its account behind a swap. */
async function waitingCall(name: keyof typeof CASES, path: 'hook' | 'gate') {
    const { toolName, input } = CASES[name];
    const server = createFakeCalDav([{
        slug: 'home',
        name: 'Home',
        objects: [EVENT],
    }]);
    const options = { fetch: server.fetch, timezone: 'Europe/Berlin' };
    const swappable = createSwappableClient(createCalendarWriteClient([WRITE_ACCOUNT], options));
    const write = createWriteEngine({
        client: swappable.client,
        model: mockModel([call('read', {}), call(toolName, input), done]),
        classifierModel: mockModel([{ parts: [{ type: 'text', text: '{"decision":"routine"}' }] }]),
        tools: { read },
        ...(path === 'hook' ?
            { hooks: { beforeToolExecution: askFirst } } :
            { trust: { tools: { [toolName]: { guardWhenTainted: true } } } }),
    });
    const runId = await write.dispatch();

    expect((await write.waiting(runId))?.title).toMatch(path === 'hook' ? /^Hook: / : /^Approve outbound execution/);
    // noted without a request
    expect(server.requests).toEqual([]);

    return {
        write,
        runId,
        server,
        swap: (next: Partial<typeof WRITE_ACCOUNT>) => swappable.swap(createCalendarWriteClient([{ ...WRITE_ACCOUNT, ...next }], options)),
        kept: () => fakeObjectsOf(server.calendars[0]!).map((object) => object.name),
        step: async () => (await write.steps(runId, toolName)).at(-1),
    };
}

describe.each(['hook', 'gate'] as const)('a write call approved through the %s', (path) => {
    it.each(['create', 'invite', 'delete'] as const)('%s does nothing, and asks nothing more, on an account replaced meanwhile', async (name) => {
        const waiting = await waitingCall(name, path);

        waiting.swap({ user: 'other@example.com' });
        await waiting.write.answer(waiting.runId, true);

        expect((await waiting.write.run(waiting.runId))?.status).toBe('completed');
        expect((await waiting.step())?.error).toMatchObject({
            code: 'validation_error',
            message: expect.stringContaining('the calendar account was replaced'),
        });
        expect(waiting.server.writes).toBe(0);
        expect(waiting.kept()).toEqual(['past.ics']);
    });

    it.each(['create', 'delete'] as const)('%s runs when only the password changed', async (name) => {
        const waiting = await waitingCall(name, path);

        waiting.swap({ password: 'changed' });
        await waiting.write.answer(waiting.runId, true);

        expect((await waiting.step())?.error).toBeUndefined();
        expect(waiting.kept()).toHaveLength(name === 'create' ? 2 : 0);
    });

    it('a denial stays a denial on a replaced account', async () => {
        const waiting = await waitingCall('delete', path);

        waiting.swap({ user: 'other@example.com' });
        await waiting.write.answer(waiting.runId, false);

        expect((await waiting.step())?.error).toMatchObject({ code: 'tool_denied' });
    });
});
