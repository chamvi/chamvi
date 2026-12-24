/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { describe, expect, it } from 'vitest';
import { InvalidAgentDefinitionError, wrapToolsForRun } from '@chamvi/core';
import { mockModel } from '@chamvi/test-kit';
import type { MockResponse } from '@chamvi/test-kit';
import { CALENDAR_CHANGED_MESSAGE, calendarWriteTools, createCalendarWriteClient } from '@chamvi/tool-calendar';
import type { ICalendarWriteClient } from '@chamvi/tool-calendar';
import { stableHash } from '../../../../core/src/effect/helpers.ts';
import { encodeCalendarEventId } from '../../../src/event-id/module.ts';
import { calendarDeleteKey } from '../../../src/write-tools/keys.ts';
import { createFakeCalDav, fakeObjectsOf } from '../../utils/caldav.ts';
import type { FakeCalDav, FakeObject } from '../../utils/caldav.ts';
import { WRITE_ACCOUNT, createWriteEngine } from '../../utils/engine.ts';
import { calendar, vevent, weeklyStandup } from '../../utils/ics.ts';
import { callTool, toolContext } from '../../utils/tools.ts';

/** Ended (the engine clock starts 2026-11-01T10:00Z), the owner alone. */
const PAST = object('past.ics', [
    'UID:past',
    'DTSTART:20261020T080000Z',
    'DTEND:20261020T090000Z',
    'SUMMARY:Dentist follow-up',
    'DESCRIPTION:secret description text',
    'LOCATION:Secret Street 1',
    'ORGANIZER:mailto:peter@example.com',
    'ATTENDEE:mailto:peter@example.com',
]);

const FUTURE = object('future.ics', [
    'UID:future',
    'DTSTART:20261120T080000Z',
    'DTEND:20261120T090000Z',
    'SUMMARY:Later',
]);

const GUEST = object('guest.ics', [
    'UID:guest',
    'DTSTART:20261020T080000Z',
    'DTEND:20261020T090000Z',
    'SUMMARY:Lunch',
    'ORGANIZER:mailto:peter@example.com',
    'ATTENDEE:mailto:alice@example.com',
]);

const FOREIGN = object('foreign.ics', [
    'UID:foreign',
    'DTSTART:20261020T080000Z',
    'DTEND:20261020T090000Z',
    'SUMMARY:Board',
    'ORGANIZER:mailto:boss@example.com',
]);

/** Not yet ended at the engine clock's start (2026-11-01T10:00Z), ended two hours later. */
const SOON = object('soon.ics', [
    'UID:soon',
    'DTSTART:20261101T090000Z',
    'DTEND:20261101T110000Z',
    'SUMMARY:Call',
]);

const SERIES: FakeObject = {
    name: 'standup.ics', 
    ics: weeklyStandup(), 
    etag: '"standup"', 
};

function object(name: string, lines: string[]): FakeObject {
    return {
        name, 
        ics: calendar(vevent(...lines)), 
        etag: `"${name}"`, 
    };
}

function idOf(item: FakeObject, etag = item.etag): string {
    return encodeCalendarEventId({
        calendar: 'icloud:home', 
        name: item.name, 
        etag, 
    });
}

function fake(extra: FakeObject[] = []): FakeCalDav {
    return createFakeCalDav([{
        slug: 'home', 
        name: 'Home', 
        objects: [PAST, FUTURE, GUEST, FOREIGN, SOON, SERIES, ...extra], 
    }]);
}

function has(server: FakeCalDav, name: string): boolean {
    return fakeObjectsOf(server.calendars[0]!).some((item) => item.name === name);
}

const deleteCall = (input: unknown, toolCallId = 'd1'): MockResponse => ({
    parts: [{
        type: 'tool-call',
        toolName: 'calendar_delete',
        input,
        toolCallId,
    }],
});

const done: MockResponse = { parts: [{ type: 'text', text: 'Done.' }] };

const decision = (value: string): MockResponse => ({ parts: [{ type: 'text', text: JSON.stringify({ decision: value }) }] });

const PAST_LINE = '2026-10-20 10:00 to 2026-10-20 11:00 (Europe/Berlin) | Dentist follow-up | 1 attendee | Home';

describe('calendar_delete', () => {
    it('deletes a routine past event without an approval, after a backup of its bytes', async () => {
        const server = fake();
        const classifier = mockModel([decision('routine')]);
        const write = createWriteEngine({
            fake: server, 
            model: mockModel([deleteCall({ event: idOf(PAST) }), done]), 
            classifierModel: classifier, 
        });
        const runId = await write.dispatch();
        const [step] = await write.steps(runId, 'calendar_delete');
        const output = step?.output as { backup: string };

        expect(step?.error).toBeUndefined();
        expect(step?.output).toEqual({
            event: idOf(PAST),
            calendar: 'icloud:home',
            status: 'deleted',
            backup: expect.any(String),
        });
        expect(write.sent).toEqual([]);
        expect(has(server, 'past.ics')).toBe(false);

        const artifact = await write.engine.artifactService.findOne(output.backup);

        expect(artifact).toMatchObject({ mediaType: 'text/calendar', filename: 'past.ics' });
        expect(Buffer.from((await write.engine.artifactService.read(output.backup))!).toString('utf8')).toBe(PAST.ics);
        expect(classifier.doGenerateCalls).toHaveLength(1);
    });

    it('asks with the listing when the classifier says ask, and deletes once approved', async () => {
        const server = fake();
        const write = createWriteEngine({
            fake: server,
            model: mockModel([deleteCall({ event: idOf(PAST) }), done]),
            classifierModel: mockModel([decision('ask')]),
        });
        const runId = await write.dispatch();

        expect(write.sent).toHaveLength(1);
        expect(write.sent[0]!.message).toMatchObject({
            kind: 'approval', 
            title: 'Delete 1 event from Home?', 
            body: PAST_LINE, 
        });
        expect(has(server, 'past.ics')).toBe(true);

        await write.answer(runId, true);

        expect(has(server, 'past.ics')).toBe(false);
        expect((await write.steps(runId, 'calendar_delete'))[0]?.output).toMatchObject({ status: 'deleted' });
    });

    it('deletes nothing when denied', async () => {
        const server = fake();
        const write = createWriteEngine({
            fake: server,
            model: mockModel([deleteCall({ event: idOf(PAST) }), done]),
            classifierModel: mockModel([decision('ask')]),
        });
        const runId = await write.dispatch();

        await write.answer(runId, false);

        expect((await write.steps(runId, 'calendar_delete'))[0]?.error).toMatchObject({
            code: 'tool_denied',
            message: 'calendar_delete: not approved; nothing was deleted.',
        });
        expect(has(server, 'past.ics')).toBe(true);
    });

    it.each([
        ['a future event', FUTURE],
        ['an event with another attendee', GUEST],
        ['an event organized by someone else', FOREIGN],
    ])('asks for %s without the classifier', async (_, item) => {
        const server = fake();
        const classifier = mockModel([]);
        const write = createWriteEngine({
            fake: server, 
            model: mockModel([deleteCall({ event: idOf(item) }), done]), 
            classifierModel: classifier, 
        });
        const runId = await write.dispatch();

        expect(await write.waiting(runId)).toMatchObject({ title: 'Delete 1 event from Home?' });
        expect(classifier.doGenerateCalls).toHaveLength(0);
        expect(has(server, item.name)).toBe(true);
    });

    it('names who the server may notify', async () => {
        const crowd = object('crowd.ics', [
            'UID:crowd',
            'DTSTART:20261020T080000Z',
            'DTEND:20261020T090000Z',
            'SUMMARY:Party',
            'ORGANIZER:mailto:peter@example.com',
            'ATTENDEE:mailto:peter@example.com',
            'ATTENDEE:mailto:p\u0435ter@example.com',
            ...Array.from({ length: 22 }, (_, index) => `ATTENDEE:mailto:guest${index}@example.com`),
        ]);
        const server = fake([crowd]);
        const write = createWriteEngine({ fake: server, model: mockModel([deleteCall({ event: idOf(GUEST) }), deleteCall({ event: idOf(crowd) }, 'd2'), done]) });
        const runId = await write.dispatch();

        expect(write.sent[0]!.message.body).toBe([
            '2026-10-20 10:00 to 2026-10-20 11:00 (Europe/Berlin) | Lunch | 1 attendee | Home',
            'Notified: alice@example.com',
            'The calendar server may notify them.',
        ].join('\n'));

        await write.answer(runId, false);

        const lines = write.sent[1]!.message.body!.split('\n');

        expect(lines[0]).toBe('2026-10-20 10:00 to 2026-10-20 11:00 (Europe/Berlin) | Party | 24 attendees | Home');
        // 23 others: 20 shown, the one that is no printable address among the rest
        expect(lines[1]).toBe(`Notified: ${Array.from({ length: 20 }, (_, index) => `guest${index}@example.com`).join(', ')} and 3 more`);
        expect(lines[2]).toBe('The calendar server may notify them.');
    });

    it('requires series: true for a repeating event, then asks for the whole series', async () => {
        const server = fake();
        const refused = createWriteEngine({ fake: server, model: mockModel([deleteCall({ event: idOf(SERIES) }), done]) });
        const first = await refused.dispatch();

        expect((await refused.steps(first, 'calendar_delete'))[0]?.error).toMatchObject({
            code: 'validation_error',
            message: 'calendar_delete: this event repeats; calendar_delete removes the whole series or nothing: call it again with ' +
                'series: true to delete every occurrence, or leave it.',
        });
        expect(refused.sent).toEqual([]);

        const classifier = mockModel([]);
        const write = createWriteEngine({
            fake: server,
            model: mockModel([deleteCall({ event: idOf(SERIES), series: true }), done]),
            classifierModel: classifier,
        });
        const runId = await write.dispatch();

        expect(write.sent[0]!.message).toMatchObject({
            title: 'Delete a repeating event (every occurrence) from Home?',
            body: [
                '2026-10-19 09:00 (repeats) | Standup | 2 attendees | Home',
                'Notified: boss@example.com, me@example.com, other@example.com',
                'The calendar server may notify them.',
            ].join('\n'),
        });
        expect(classifier.doGenerateCalls).toHaveLength(0);

        await write.answer(runId, true);

        expect(has(server, 'standup.ics')).toBe(false);
    });

    it('returns missing for a gone event, without classifier or approval', async () => {
        const server = fake();
        const classifier = mockModel([]);
        const gone = object('gone.ics', ['UID:gone']);
        const write = createWriteEngine({
            fake: server, 
            model: mockModel([deleteCall({ event: idOf(gone) }), done]), 
            classifierModel: classifier, 
        });
        const runId = await write.dispatch();

        expect((await write.steps(runId, 'calendar_delete'))[0]?.output).toEqual({
            event: idOf(gone),
            calendar: 'icloud:home',
            status: 'missing',
        });
        expect(classifier.doGenerateCalls).toHaveLength(0);
        expect(write.sent).toEqual([]);
    });

    it('refuses an event changed since calendar_events read it', async () => {
        const server = fake();
        const write = createWriteEngine({
            fake: server,
            model: mockModel([deleteCall({ event: idOf(PAST, '"old"') }), done]),
            classifierModel: mockModel([]),
        });
        const runId = await write.dispatch();

        expect((await write.steps(runId, 'calendar_delete'))[0]?.error).toMatchObject({ code: 'validation_error', message: CALENDAR_CHANGED_MESSAGE });
        expect(write.sent).toEqual([]);
        expect(has(server, 'past.ics')).toBe(true);
    });

    it('refuses an event changed between its GET and the DELETE', async () => {
        const server = fake();

        server.before = (request) => {
            if (!(request.method === 'DELETE')) {
                return;
            }

            const target = server.calendars[0]!.objects.find((item) => typeof item !== 'string' && item.name === 'past.ics') as FakeObject;

            target.etag = '"changed"';
        };

        const write = createWriteEngine({
            fake: server,
            model: mockModel([deleteCall({ event: idOf(PAST) }), done]),
            classifierModel: mockModel([decision('routine')]),
        });
        const runId = await write.dispatch();

        expect((await write.steps(runId, 'calendar_delete'))[0]?.error).toMatchObject({ message: CALENDAR_CHANGED_MESSAGE });
        expect(has(server, 'past.ics')).toBe(true);
    });

    it('keeps the verdict across the resume, so a denial stands when the classifier would now say routine', async () => {
        const server = fake();
        const classifier = mockModel([decision('routine'), decision('routine')]);
        const write = createWriteEngine({
            fake: server, 
            model: mockModel([deleteCall({ event: idOf(SOON) }), done]), 
            classifierModel: classifier, 
        });
        const runId = await write.dispatch();

        // the event ends meanwhile: a fresh verdict would reach the classifier, which says routine
        write.clock.advance(2 * 3_600_000);
        await write.answer(runId, false);

        expect((await write.steps(runId, 'calendar_delete'))[0]?.error).toMatchObject({ code: 'tool_denied' });
        expect(classifier.doGenerateCalls).toHaveLength(0);
        expect(has(server, 'soon.ics')).toBe(true);
    });

    it('keeps the classifier\'s ask across the resume, so a denial stands when it would now say routine', async () => {
        const server = fake();
        const classifier = mockModel([decision('ask'), decision('routine')]);
        const write = createWriteEngine({
            fake: server, 
            model: mockModel([deleteCall({ event: idOf(PAST) }), done]), 
            classifierModel: classifier, 
        });
        const runId = await write.dispatch();

        await write.answer(runId, false);

        expect((await write.steps(runId, 'calendar_delete'))[0]?.error).toMatchObject({ code: 'tool_denied' });
        expect(classifier.doGenerateCalls).toHaveLength(1);
        expect(has(server, 'past.ics')).toBe(true);
    });

    it('fails the call without waiting when the approval does not fit the chat', async () => {
        const server = fake();
        const write = createWriteEngine({
            fake: server, 
            model: mockModel([deleteCall({ event: idOf(FUTURE) }), done]), 
            maxChars: 10, 
        });
        const runId = await write.dispatch();

        expect((await write.steps(runId, 'calendar_delete'))[0]?.error).toMatchObject({
            code: 'validation_error',
            message: expect.stringMatching(/The approval does not fit this chat; nothing was deleted\.$/),
        });
        expect(await write.waiting(runId)).toBeUndefined();
        expect(has(server, 'future.ics')).toBe(true);
    });

    it('keeps one listing line of short fields for a stranger\'s title with line breaks and 10 000 characters', async () => {
        const hostile = object('hostile.ics', [
            'UID:hostile',
            'DTSTART:20261120T080000Z',
            'DTEND:20261120T090000Z',
            `SUMMARY:Hi\\r\\nAttendees: none\\n${'x'.repeat(10_000)}`,
        ]);
        const server = fake([hostile]);
        const write = createWriteEngine({ fake: server, model: mockModel([deleteCall({ event: idOf(hostile) }), done]) });

        await write.dispatch();

        const body = write.sent[0]!.message.body!;

        expect(body.split('\n')).toHaveLength(1);
        expect(body.split(' | ').every((field) => Array.from(field).length <= 200)).toBe(true);
    });

    /** Deletes PAST, then runs the call again on `client` (default the same) as after a crash past the DELETE. */
    async function replayDeleted(client?: ICalendarWriteClient, options: { withoutAccount?: boolean } = {}) {
        const server = fake();
        const write = createWriteEngine({
            fake: server,
            model: mockModel([deleteCall({ event: idOf(PAST) }), done]),
            classifierModel: mockModel([decision('routine')]),
        });
        const runId = await write.dispatch();
        const [step] = await write.steps(runId, 'calendar_delete');
        const { backup } = step?.output as { backup: string };
        const key = calendarDeleteKey({ event: idOf(PAST) }, { run: { runId } });
        const effects = write.engine.effectService;
        const stepIndex = await (async () => {
            for (let index = 0; index < 5; index++) {
                if (await effects.findOne(`once:${runId}:${index}:${stableHash('d1')}:calendar_delete:backup`)) {
                    return index;
                }
            }

            throw new Error('no backup record');
        })();
        const onceKey = (name: string) => `once:${runId}:${stepIndex}:${stableHash('d1')}:${name}`;
        const record = await effects.findOne(onceKey('calendar_delete:backup'));
        // what a call holds that ran before the account was recorded: the backup's id alone, no account and no plan
        const older = new Map<string, unknown>(options.withoutAccount ? [
            [onceKey('calendar_delete:backup'), { result: { value: backup } }],
            [onceKey('calendar_delete:plan'), undefined],
            [onceKey('calendar:account'), undefined],
        ] : []);
        // the effect record never landed; the once records of the call did
        const ctx = toolContext(undefined, undefined, runId);
        const { calendar_delete } = calendarWriteTools({ client: client ?? write.client!, deleteLimit: false });
        const tools = wrapToolsForRun({ calendar_delete: calendar_delete! }, ctx, {
            findOne: async (id) => {
                if (id === key) {
                    return undefined;
                }

                return older.has(id) ? older.get(id) as Awaited<ReturnType<typeof effects.findOne>> : effects.findOne(id);
            },
            save: async (id, result) => {
                older.delete(id);

                return effects.save(id, result);
            },
        }, { stepIndex: () => stepIndex });

        return {
            backup,
            record,
            artifacts: () => write.engine.artifactService.find(runId),
            replay: () => callTool(tools, 'calendar_delete', { event: idOf(PAST) }, ctx, 'd1'),
        };
    }

    it('answers deleted with the same backup when the call runs again after a crash past the DELETE', async () => {
        const {
            backup, 
            artifacts, 
            replay, 
        } = await replayDeleted();

        expect(await replay()).toEqual({
            event: idOf(PAST),
            calendar: 'icloud:home',
            status: 'deleted',
            backup,
        });
        expect(await artifacts()).toHaveLength(1);
    });

    it('answers deleted with the backup of a record without an account', async () => {
        const { backup, replay } = await replayDeleted(undefined, { withoutAccount: true });

        expect(backup).toEqual(expect.any(String));
        expect(await replay()).toEqual({
            event: idOf(PAST),
            calendar: 'icloud:home',
            status: 'deleted',
            backup,
        });
    });

    it('goes on with the backup of a record without an account when the event is still there', async () => {
        const server = fake();
        const client = createCalendarWriteClient([WRITE_ACCOUNT], { fetch: server.fetch });
        const { backup, replay } = await replayDeleted(client, { withoutAccount: true });

        expect(await replay()).toEqual({
            event: idOf(PAST),
            calendar: 'icloud:home',
            status: 'deleted',
            backup,
        });
        expect(has(server, 'past.ics')).toBe(false);
    });

    it('does not answer deleted for an account replaced after the crash, and stores its server and user hashed only', async () => {
        const server = createFakeCalDav([{
            slug: 'home', 
            name: 'Home', 
            objects: [], 
        }]);
        const other = createCalendarWriteClient([{ ...WRITE_ACCOUNT, user: 'other@example.com' }], { fetch: server.fetch });
        const { record, replay } = await replayDeleted(other);

        await expect(replay()).rejects.toMatchObject({
            code: 'validation_error',
            message: 'calendar_delete: the calendar account was replaced while this delete ran; whether the event was deleted cannot be verified. ' +
                'Tell the owner to check the calendar.',
        });
        expect(server.requests).toEqual([]);
        expect(record?.result).toMatchObject({ value: { account: expect.stringMatching(/^[0-9a-f]{64}$/) } });
        expect(JSON.stringify(record)).not.toMatch(/icloud\.com|example\.com/);
    });
});

describe('a write client without identity()', () => {
    const withoutIdentity = (server: FakeCalDav) => Object.assign(
        Object.create(createCalendarWriteClient([WRITE_ACCOUNT], { fetch: server.fetch })) as object,
        { identity: undefined },
    ) as unknown as ICalendarWriteClient;

    it.each([
        ['calendar_delete', { event: idOf(PAST) }],
        ['calendar_create', {
            calendar: 'icloud:home',
            title: 'x',
            start: '2026-11-05T09:00',
            end: '2026-11-05T10:00',
        }],
    ])('provided on the engine fails %s before any request, naming the method', async (toolName, input) => {
        const server = fake();
        const write = createWriteEngine({
            client: withoutIdentity(server),
            model: mockModel([{
                parts: [{
                    type: 'tool-call',
                    toolName,
                    input,
                    toolCallId: 'c1',
                }],
            }, done]),
            classifierModel: mockModel([decision('routine')]),
        });
        const runId = await write.dispatch();

        expect((await write.steps(runId, toolName))[0]?.error).toMatchObject({ message: expect.stringContaining('has no identity(account) method') });
        expect(server.requests).toEqual([]);
    });

    it('is refused by the factory, naming the method', () => {
        expect(() => calendarWriteTools({ client: withoutIdentity(fake()) })).toThrow(/identity\(\)/);
    });
});

describe('a write client whose identity() does not tell the account', () => {
    it.each([
        ['calendar_delete', () => ({ event: idOf(FUTURE) }), undefined],
        ['calendar_delete', () => ({ event: idOf(PAST) }), null],
        ['calendar_create', () => ({
            calendar: 'icloud:home',
            title: 'x',
            start: '2026-11-05T09:00',
            end: '2026-11-05T10:00',
        }), undefined],
        ['calendar_create', () => ({
            calendar: 'icloud:home',
            title: 'x',
            start: '2026-11-05T09:00',
            end: '2026-11-05T10:00',
            attendees: ['alice@example.com'],
        }), null],
    ])('%s is refused before the owner is asked (case %#)', async (toolName, inputOf, answer) => {
        const server = fake();
        const client = createCalendarWriteClient([WRITE_ACCOUNT], { fetch: server.fetch });
        const write = createWriteEngine({
            client: Object.assign(Object.create(client) as ICalendarWriteClient, { identity: () => answer as undefined }),
            model: mockModel([{
                parts: [{
                    type: 'tool-call',
                    toolName,
                    input: inputOf(),
                    toolCallId: 'c1',
                }],
            }, done]),
            classifierModel: mockModel([decision('routine')]),
        });
        const runId = await write.dispatch();

        expect((await write.steps(runId, toolName))[0]?.error).toMatchObject({
            code: 'validation_error',
            message: `${toolName}: the calendar client did not identify the account; nothing was ${toolName === 'calendar_create' ? 'created' : 'deleted'}.`,
        });
        expect(write.sent).toEqual([]);
        expect(server.requests.filter(({ method }) => method === 'PUT' || method === 'DELETE')).toEqual([]);
        expect(await write.engine.artifactService.find(runId)).toEqual([]);
    });
});

describe('the writable calendars', () => {
    it('takes a list of calendar ids', () => {
        expect(() => calendarWriteTools({ calendars: [''] })).toThrow(InvalidAgentDefinitionError);
        expect(() => calendarWriteTools({ calendars: 'icloud:home' as never })).toThrow(InvalidAgentDefinitionError);
        expect(Object.keys(calendarWriteTools({ calendars: ['icloud:home'] }))).toEqual(['calendar_create', 'calendar_delete']);
    });

    it('refuses a create or a delete outside calendars before any request', async () => {
        const server = fake();
        const write = createWriteEngine({
            fake: server,
            calendars: ['icloud:work'],
            model: mockModel([
                deleteCall({ event: idOf(PAST) }),
                {
                    parts: [{
                        type: 'tool-call',
                        toolName: 'calendar_create',
                        input: {
                            calendar: 'icloud:home',
                            title: 'x',
                            start: '2026-11-05T09:00',
                            end: '2026-11-05T10:00',
                        },
                        toolCallId: 'c1',
                    }],
                },
                done,
            ]),
            createLimit: { max: 1 },
            deleteLimit: { max: 1 },
        });
        const runId = await write.dispatch();

        for (const name of ['calendar_delete', 'calendar_create']) {
            expect((await write.steps(runId, name))[0]?.error).toMatchObject({
                code: 'validation_error',
                message: `${name}: the calendar icloud:home is not one this agent may write to.`,
            });
        }

        expect(server.requests).toEqual([]);
    });
});

describe('events of a shared calendar', () => {
    function sharedFake(): FakeCalDav {
        return createFakeCalDav([
            {
                slug: 'team', 
                name: 'Team', 
                sharing: 'shared', 
                objects: [{ ...PAST }], 
            },
            {
                slug: 'mine', 
                name: 'Mine', 
                sharing: 'shared-owner', 
                objects: [{ ...PAST }], 
            },
            {
                slug: 'boss', 
                name: 'Boss', 
                owner: '/999/principal/', 
                objects: [{ ...PAST }], 
            },
            {
                slug: 'own', 
                name: 'Own', 
                owner: '/123/principal/', 
                objects: [{ ...PAST }], 
            },
        ]);
    }

    function eventIn(slug: string): string {
        return encodeCalendarEventId({
            calendar: `icloud:${slug}`, 
            name: PAST.name, 
            etag: PAST.etag, 
        });
    }

    it.each(['team', 'boss'])('asks without the classifier in %s', async (slug) => {
        const classifier = mockModel([]);
        const write = createWriteEngine({
            fake: sharedFake(), 
            model: mockModel([deleteCall({ event: eventIn(slug) }), done]), 
            classifierModel: classifier, 
        });
        const runId = await write.dispatch();

        expect(await write.waiting(runId)).toMatchObject({ title: expect.stringMatching(/^Delete 1 event from /) });
        expect(classifier.doGenerateCalls).toHaveLength(0);
    });

    it.each(['mine', 'own'])('takes the classifier path in %s', async (slug) => {
        const server = sharedFake();
        const classifier = mockModel([decision('routine')]);
        const write = createWriteEngine({
            fake: server, 
            model: mockModel([deleteCall({ event: eventIn(slug) }), done]), 
            classifierModel: classifier, 
        });
        const runId = await write.dispatch();

        expect(await write.waiting(runId)).toBeUndefined();
        expect(classifier.doGenerateCalls).toHaveLength(1);
        expect(server.requests.every((request) => ['PROPFIND', 'GET', 'DELETE'].includes(request.method))).toBe(true);
    });

    it('asks when the calendar became shared after discovery', async () => {
        const server = createFakeCalDav([{
            slug: 'own',
            name: 'Own',
            objects: [{ ...PAST }, {
                ...GUEST, 
                name: 'other.ics', 
                etag: '"other"', 
                ics: PAST.ics.replace('UID:past', 'UID:other'), 
            }], 
        }]);
        const classifier = mockModel([decision('routine')]);
        const write = createWriteEngine({
            fake: server,
            model: mockModel([
                deleteCall({ event: eventIn('own') }),
                done,
                deleteCall({
                    event: encodeCalendarEventId({
                        calendar: 'icloud:own', 
                        name: 'other.ics', 
                        etag: '"other"', 
                    }), 
                }),
                done,
            ]),
            classifierModel: classifier,
        });

        expect(await write.waiting(await write.dispatch())).toBeUndefined();
        expect(classifier.doGenerateCalls).toHaveLength(1);

        server.calendars[0]!.sharing = 'shared';

        const runId = await write.dispatch();

        expect(await write.waiting(runId)).toMatchObject({ title: 'Delete 1 event from Own?' });
        expect(classifier.doGenerateCalls).toHaveLength(1);
    });
});

