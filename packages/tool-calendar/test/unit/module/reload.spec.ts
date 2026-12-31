/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { randomBytes } from 'node:crypto';
import { jsonSchema } from 'ai';
import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';
import {
    createKeyring,
    defineSimpleAgent,
    defineTool,
    systemClock,
} from '@chamvi/core';
import type { ConnectionConfigUpdate, IClock, IDestinationGuard } from '@chamvi/core';
import { ConflictError } from '@chamvi/errors';
import {
    AppToken,
    configModule,
    createLogger,
    engineModule,
    runHooks,
} from '@chamvi/app';
import { createModuleHarness, createTestConnectionConfigStore, memoryStoreModule } from '@chamvi/app/testing';
import type { ModuleHarness } from '@chamvi/app/testing';
import {
    calendarTools,
    calendarWriteTools,
    injectCalendarContext,
    injectCalendarWriteContext,
} from '@chamvi/tool-calendar';
import type { CalendarWriteToolsOptions, ICalendarClient, ICalendarWriteClient } from '@chamvi/tool-calendar';
import { CALENDAR_CONNECTION_TYPE, ToolCalendarModule } from '@chamvi/tool-calendar/module';
import type { ToolCalendarModuleOptions } from '@chamvi/tool-calendar/module';
import { encodeCalendarEventId } from '../../../src/event-id/module.ts';
import { FAKE_CALDAV_URL, createFakeCalDav } from '../../utils/caldav.ts';
import type { FakeCalDav } from '../../utils/caldav.ts';
import { calendar, vevent } from '../../utils/ics.ts';
import { ALLOW_PRIVATE_ENV, createLookupGuard } from '../../utils/tools.ts';

const OLD_PASSWORD = 'old-stored-password';
const NEW_PASSWORD = 'new-stored-password';

const keyring = createKeyring([{ id: 'k1', key: randomBytes(32) }]);
const harnesses: ModuleHarness[] = [];
const logLines: string[] = [];

afterEach(async () => {
    for (const harness of harnesses.splice(0)) {
        await harness.stop();
    }

    logLines.length = 0;
});

const calDav = () => createFakeCalDav([{
    slug: 'home',
    name: 'Home',
    objects: [],
}]);

/** The passwords the requests carried, without repeats, in order. */
function passwordsOf(dav: FakeCalDav, method?: string): string[] {
    return [...new Set(dav.requests
        .filter((request) => request.authorization?.startsWith('Basic ') && (method === undefined || request.method === method))
        .map((request) => atob(request.authorization!.slice('Basic '.length)).split(':')[1]!))];
}

/** The module with its read client in reach, to put one behind it whose close fails. */
class OpenModule extends ToolCalendarModule {
    install(client: ICalendarClient): void {
        this.read!.swap(client);
    }
}

type StartOptions = {
    module?: ToolCalendarModuleOptions;
    appEnv?: Record<string, string>;
    guard?: IDestinationGuard;
    clock?: IClock;
    fetch?: typeof fetch;
    tools?: CalendarWriteToolsOptions;
};

/** The app with the calendar module over an empty store and an agent that calls the tool its payload names. */
async function start(options: StartOptions = {}) {
    /** Runs inside the tool call `probe`. */
    const probe: { run: (read: ICalendarClient, write: ICalendarWriteClient) => Promise<unknown> } = { run: async () => null };
    const clients: { write?: ICalendarWriteClient } = {};
    const module = new OpenModule({
        env: {},
        fetch: options.fetch,
        ...options.module,
    });
    const harness = await createModuleHarness({
        env: options.appEnv ?? ALLOW_PRIVATE_ENV,
        keyring,
        agents: [defineSimpleAgent({
            name: 'planner',
            tools: {
                ...calendarTools(),
                ...calendarWriteTools(options.tools),
                probe: defineTool<Record<string, never>, unknown>({
                    inputSchema: jsonSchema<Record<string, never>>({ type: 'object' }),
                    execute: async (_input, { context }) => {
                        clients.write = injectCalendarWriteContext(context);

                        return probe.run(injectCalendarContext(context), clients.write);
                    },
                }),
            },
            run: async (payload, ctx) => {
                const { tool, input } = payload as { tool: string; input: unknown };

                return ctx.tools[tool]!(input);
            },
        })],
        modules: [
            configModule({
                ...(options.clock && { clock: options.clock }),
                logger: createLogger({
                    level: 'debug',
                    write: (line) => {
                        logLines.push(line);
                    },
                }),
            }),
            {
                name: 'test:guard',
                setup: async (container) => {
                    if (options.guard) {
                        container.register(AppToken.DESTINATION_GUARD, { useValue: options.guard });
                    }
                },
            },
            memoryStoreModule(),
            engineModule(),
            module,
        ],
    });

    harnesses.push(harness);

    const { container } = harness;
    const engine = container.resolve(AppToken.ENGINE);
    const configs = createTestConnectionConfigStore(container);
    const [provider] = container.resolveAll(AppToken.CONNECTION_TYPES).filter(({ definition }) => definition.type === 'calendar');
    const dispatch = async (tool: string, input: unknown = {}) => (await engine.dispatch({
        agent: 'planner',
        trigger: 'http',
        channel: 'http',
        payload: { tool, input },
    })).runId;

    return {
        harness,
        module,
        engine,
        provider: provider!,
        probe,
        clients,
        dispatch,
        reload: () => provider!.reload!(new AbortController().signal),
        create: (id: string, update: ConnectionConfigUpdate) => configs.create(`calendar-${id}`, CALENDAR_CONNECTION_TYPE, update),
        update: (id: string, update: ConnectionConfigUpdate) => configs.update(`calendar-${id}`, update),
        remove: (id: string) => configs.delete(`calendar-${id}`, 'spec'),
        connection: (id: string) => provider!.connections().find((entry) => entry.account === id),
        /** One run calling `tool`; the settled run. */
        call: async (tool: string, input: unknown = {}) => {
            const runId = await dispatch(tool, input);

            await engine.idle();

            return engine.runService.findOneOrFail(runId);
        },
    };
}

const stored = (password = OLD_PASSWORD): ConnectionConfigUpdate => ({
    settings: { url: FAKE_CALDAV_URL, user: 'bob@icloud.test' },
    secrets: { set: { password } },
});

const EVENT = {
    calendar: 'work:home',
    title: 'Planning',
    start: '2026-11-05T09:00:00Z',
    end: '2026-11-05T10:00:00Z',
};

const CALENDAR_REPLACED = 'calendar_create: the calendar is not the one the approval was asked for; nothing was created. ' +
    'Call calendar_create again to ask with the current calendar.';

describe('a stored calendar account changed while the app runs', () => {
    it('an account created in the store after the start is read by calendar_list after the provider\'s reload; the injected client is the same object', async () => {
        const dav = calDav();
        const app = await start({ fetch: dav.fetch });
        const clients: unknown[] = [];

        app.probe.run = async (read, write) => {
            clients.push(read, write);

            return null;
        };

        expect((await app.call('calendar_list')).error).toMatchObject({ code: 'connection_not_configured' });
        await app.call('probe');

        await app.create('work', stored());
        await app.reload();
        await app.call('probe');

        const run = await app.call('calendar_list');

        expect(run.output).toMatchObject({ calendars: [{ calendar: 'work:home', account: 'work' }] });
        expect(run.taint).toBeDefined();
        expect(clients[2]).toBe(clients[0]);
        expect(clients[3]).toBe(clients[1]);
        expect(app.connection('work')).toMatchObject({ loadedRevision: expect.any(Number), resolved: { state: 'configured' } });
    });

    it('a changed stored password is used by the next call; a call in flight finishes on the old login and holds nothing up', async () => {
        const dav = calDav();
        const reached = Promise.withResolvers<void>();
        const answer = Promise.withResolvers<void>();
        let held = true;
        const app = await start({
            fetch: async (...args) => {
                if (held) {
                    held = false;
                    reached.resolve();
                    await answer.promise;
                }

                return dav.fetch(...args);
            },
        });

        await app.create('work', stored());
        await app.reload();

        const inFlight = await app.dispatch('calendar_list');

        await reached.promise;
        await app.update('work', { secrets: { set: { password: NEW_PASSWORD } } });
        await app.reload();

        const next = await app.dispatch('calendar_events', {
            from: '2026-11-01T00:00:00Z',
            to: '2026-11-08T00:00:00Z',
        });

        await expect.poll(async () => (await app.engine.runService.findOneOrFail(next)).status).toBe('completed');
        expect(passwordsOf(dav)).toEqual([NEW_PASSWORD]);
        expect((await app.engine.runService.findOneOrFail(inFlight)).status).toBe('running');

        dav.requests.length = 0;
        answer.resolve();
        await app.engine.idle();

        expect((await app.engine.runService.findOneOrFail(inFlight)).status).toBe('completed');
        expect(passwordsOf(dav)).toEqual([OLD_PASSWORD]);
        expect(logLines.join('\n')).not.toMatch(/stored-password/);
    });

    it('a tool call that uses the client twice keeps the one it started with', async () => {
        const dav = calDav();
        const app = await start({ fetch: dav.fetch });

        await app.create('work', stored());
        await app.reload();
        app.probe.run = async (_read, write) => {
            await write.calendar('work:home');
            await app.update('work', { secrets: { set: { password: NEW_PASSWORD } } });
            await app.reload();
            dav.requests.length = 0;
            await write.organizer('work');

            return passwordsOf(dav);
        };

        expect((await app.call('probe')).output).toEqual([OLD_PASSWORD]);
    });

    it('the last account removed leaves the not-configured client: tools fail with connection_not_configured and do not taint', async () => {
        const dav = calDav();
        const app = await start({ fetch: dav.fetch });

        await app.create('work', stored());
        await app.reload();
        expect((await app.call('calendar_list')).status).toBe('completed');

        await app.remove('work');
        await app.reload();
        dav.requests.length = 0;

        const run = await app.call('calendar_list');

        expect(run.error).toMatchObject({ code: 'connection_not_configured' });
        expect(run.taint).toBeUndefined();
        expect(app.provider.connections()).toEqual([]);
        expect(dav.requests).toEqual([]);
    });

    it('the write client swaps with the read client: calendar_create uses the new password', async () => {
        const dav = calDav();
        const app = await start({ fetch: dav.fetch });

        await app.create('work', stored());
        await app.reload();
        expect((await app.call('calendar_create', EVENT)).error).toBeUndefined();
        await app.update('work', { secrets: { set: { password: NEW_PASSWORD } } });
        await app.reload();
        expect((await app.call('calendar_create', { ...EVENT, title: 'Review' })).error).toBeUndefined();

        expect(passwordsOf(dav, 'PUT')).toEqual([OLD_PASSWORD, NEW_PASSWORD]);
    });

    describe('calendar_create approved after its account changed', () => {
        /** Asks to invite from `bob@icloud.test`, saves `change`, then approves; the settled run. */
        async function approveAfter(change: ConnectionConfigUpdate, calendarName = 'Home', answer: { approved: boolean; slug?: string } = { approved: true }) {
            const dav = calDav();
            const app = await start({ fetch: dav.fetch });

            await app.create('work', stored());
            await app.reload();

            const { id, waiting } = await app.call('calendar_create', { ...EVENT, attendees: ['alice@x.test'] });

            expect(waiting).toMatchObject({ body: expect.stringContaining('\nFrom: bob@icloud.test\n') });
            Object.assign(dav.calendars[0]!, { name: calendarName, slug: answer.slug ?? 'home' });
            await app.update('work', change);
            await app.reload();
            await app.engine.approve(id, { approvalId: (waiting as { approvalId: string }).approvalId, approved: answer.approved });
            await app.engine.idle();

            return { run: await app.engine.runService.findOneOrFail(id), dav };
        }

        it('creates nothing when the organizer address is another one', async () => {
            const { run, dav } = await approveAfter({ settings: { url: FAKE_CALDAV_URL, user: 'mallory@icloud.test' } });

            expect(run.error).toMatchObject({
                code: 'validation_error',
                message: 'calendar_create: the organizer address of the account changed after the approval was asked; nothing was created. ' +
                    'Call calendar_create again to ask with the new organizer.',
            });
            expect(dav.writes).toBe(0);
        });

        it('reads a denial as a denial when the account is another one without the calendar', async () => {
            const { run, dav } = await approveAfter({ settings: { url: FAKE_CALDAV_URL, user: 'mallory@icloud.test' } }, 'Team', {
                approved: false,
                slug: 'team',
            });

            expect(run.error).toMatchObject({ code: 'tool_denied', message: 'calendar_create: not approved; nothing was created.' });
            expect(dav.writes).toBe(0);
        });

        it('creates nothing when the calendar is another one of the same organizer', async () => {
            const { run, dav } = await approveAfter({ secrets: { set: { password: NEW_PASSWORD } } }, 'Team');

            expect(run.error).toMatchObject({ code: 'validation_error', message: CALENDAR_REPLACED });
            expect(dav.writes).toBe(0);
        });

        it.each([
            ['nothing in another calendar', 'Team', 1],
            ['the event in the same calendar', 'Home', 2],
        ])('creates %s after a limit approval, without attendees', async (_, name, writes) => {
            const dav = calDav();
            const app = await start({ fetch: dav.fetch, tools: { createLimit: { max: 1 } } });

            await app.create('work', stored());
            await app.reload();
            await app.call('calendar_create', EVENT);

            const { id, waiting } = await app.call('calendar_create', { ...EVENT, title: 'Review' });

            expect(waiting).toMatchObject({ body: expect.stringContaining('Calendar: Home (work:home)') });
            dav.calendars[0]!.name = name;
            await app.update('work', { secrets: { set: { password: NEW_PASSWORD } } });
            await app.reload();
            await app.engine.approve(id, { approvalId: (waiting as { approvalId: string }).approvalId, approved: true });
            await app.engine.idle();

            expect((await app.engine.runService.findOneOrFail(id)).error?.message).toBe(name === 'Home' ? undefined : CALENDAR_REPLACED);
            expect(dav.writes).toBe(writes);
        });

        it('creates nothing and says so when what the owner was shown was lost', async () => {
            const dav = calDav();
            const app = await start({ fetch: dav.fetch });

            await app.create('work', stored());
            await app.reload();

            const { id, waiting } = await app.call('calendar_create', { ...EVENT, attendees: ['alice@x.test'] });

            // a crash between the decision record and the wait step
            await app.engine.effectService.save(`approval:${id}:${(waiting as { approvalId: string }).approvalId}`, { approved: true });
            await app.engine.runService.update(id, { status: 'queued' });
            // the next pass of the queue takes it up
            await app.call('calendar_list');

            expect((await app.engine.runService.findOneOrFail(id)).error).toMatchObject({
                code: 'validation_error',
                message: 'calendar_create: the approval cannot be verified; nothing was created. Call calendar_create again to ask for a new approval.',
            });
            expect(dav.writes).toBe(0);
        });

        it('creates the event when only the password changed', async () => {
            const { run, dav } = await approveAfter({ secrets: { set: { password: NEW_PASSWORD } } });

            expect(run.error).toBeUndefined();
            expect(dav.writes).toBe(1);
            expect(passwordsOf(dav, 'PUT')).toEqual([NEW_PASSWORD]);
        });
    });

    describe.each([
        ['its own approval', undefined, 'Delete 1 event from Home?'],
        ['its limit approval', { deleteLimit: { max: 1 } }, 'Limit reached for calendar_delete'],
    ])('calendar_delete after its account changed, asked by %s', (_, tools, title) => {
        const eventOf = (name: string) => encodeCalendarEventId({
            calendar: 'work:home',
            name,
            etag: `"${name}"`,
        });

        /** Asks to delete `old.ics` of `work`, saves `change`, then answers; the settled run and the server. */
        async function answerAfter(change: ConnectionConfigUpdate, approved = true) {
            const dav = createFakeCalDav([{
                slug: 'home',
                name: 'Home',
                objects: [{
                    name: 'old.ics',
                    etag: '"old.ics"',
                    ics: calendar(vevent('UID:old', 'DTSTART:20261020T080000Z', 'DTEND:20261020T090000Z', 'SUMMARY:Old')),
                }],
            }]);
            const app = await start({ fetch: dav.fetch, tools });

            await app.create('work', stored());
            await app.reload();
            // counts in the limit, deletes nothing
            await app.call('calendar_delete', { event: eventOf('gone.ics') });

            const { id, waiting } = await app.call('calendar_delete', { event: eventOf('old.ics') });

            expect(waiting).toMatchObject({ title: expect.stringContaining(title) });
            await app.update('work', change);
            await app.reload();
            dav.requests.length = 0;
            await app.engine.approve(id, { approvalId: (waiting as { approvalId: string }).approvalId, approved });
            await app.engine.idle();

            return { run: await app.engine.runService.findOneOrFail(id), dav };
        }

        it.each([
            ['user', { url: FAKE_CALDAV_URL, user: 'mallory@icloud.test' }],
            ['server', { url: 'https://p42-caldav.icloud.com', user: 'bob@icloud.test' }],
        ])('deletes nothing when the %s is another one', async (_name, settings) => {
            const { run, dav } = await answerAfter({ settings });

            expect(run.error).toMatchObject({
                code: 'validation_error',
                message: 'calendar_delete: the calendar account was replaced after this delete was asked; nothing was deleted. ' +
                    'Read the event again with calendar_events before you call calendar_delete again.',
            });
            // the replaced account is not even signed in to
            expect(dav.requests).toEqual([]);
            expect(dav.calendars[0]!.objects).toHaveLength(1);
        });

        it('reads a denial as a denial when the user is another one', async () => {
            const { run, dav } = await answerAfter({ settings: { url: FAKE_CALDAV_URL, user: 'mallory@icloud.test' } }, false);

            expect(run.error).toMatchObject({ code: 'tool_denied' });
            expect(dav.requests).toEqual([]);
        });

        it('deletes the event when only the password changed', async () => {
            const { run, dav } = await answerAfter({ secrets: { set: { password: NEW_PASSWORD } } });

            expect(run.error).toBeUndefined();
            expect(run.output).toMatchObject({ status: 'deleted' });
            expect(dav.calendars[0]!.objects).toEqual([]);
            expect(passwordsOf(dav, 'DELETE')).toEqual([NEW_PASSWORD]);
        });
    });

    it('a refused stored value lists the account incomplete and the tools answer as not configured', async () => {
        const dav = calDav();
        const app = await start({ fetch: dav.fetch });

        await app.create('work', stored());
        await app.reload();
        await app.update('work', { settings: { url: 'no url', user: 'bob@icloud.test' } });
        await app.reload();

        expect(app.connection('work')!.resolved).toMatchObject({ state: 'incomplete', reason: expect.stringContaining('url') });
        expect((await app.call('calendar_list')).error).toMatchObject({ code: 'connection_not_configured' });
        expect(dav.requests).toEqual([]);
    });

    it('accounts the client factory refuses on a reload leave the tools not configured: the hook resolves and the listing says why', async () => {
        const clock: IClock = { now: () => systemClock.now(), setTimeout: (fn, ms) => systemClock.setTimeout(fn, ms) };
        const { setTimeout } = clock;
        const app = await start({ fetch: calDav().fetch, clock });

        await app.create('work', stored());
        await app.reload();
        expect((await app.call('calendar_list')).error).toBeUndefined();

        await app.update('work', { secrets: { set: { password: NEW_PASSWORD } } });
        // what the factory checks beyond the account itself
        Object.assign(clock, { setTimeout: undefined });
        await app.reload();
        Object.assign(clock, { setTimeout });

        expect(app.connection('work')!.resolved).toMatchObject({
            state: 'incomplete',
            reason: 'The account could not be used: the client refused the accounts (InvalidAgentDefinitionError).',
        });
        expect((await app.call('calendar_list')).error).toMatchObject({ code: 'connection_not_configured' });

        await app.reload();
        expect(app.connection('work')!.resolved.state).toBe('configured');
        expect((await app.call('calendar_list')).error).toBeUndefined();
    });

    it('a field from env survives the reload of another field from the store', async () => {
        const dav = calDav();
        const app = await start({
            fetch: dav.fetch,
            module: {
                env: {
                    CALENDAR_ACCOUNTS: JSON.stringify([{
                        id: 'work',
                        url: FAKE_CALDAV_URL,
                        address: 'bob@icloud.test',
                    }]),
                    CALENDAR_WORK_PASSWORD: OLD_PASSWORD,
                },
            },
        });

        await app.create('work', { settings: { url: 'https://other.test', user: 'stored-user' } });
        await app.reload();
        await app.call('calendar_list');

        const [request] = dav.requests.filter((entry) => entry.authorization !== null);

        expect(dav.requests.some((entry) => entry.url.includes('other.test'))).toBe(false);
        expect(atob(request!.authorization!.slice('Basic '.length))).toBe(`stored-user:${OLD_PASSWORD}`);
    });

    it('still refuses a stored private destination and a stored cleartext URL after a reload', async () => {
        const dav = calDav();
        const app = await start({
            fetch: dav.fetch, 
            appEnv: {}, 
            guard: createLookupGuard(['caldav.icloud.com', 'p42-caldav.icloud.com']), 
        });

        await app.create('work', stored());
        await app.reload();
        expect((await app.call('calendar_list')).error).toMatchObject({ code: 'destination_refused' });

        await app.update('work', { settings: { url: 'http://dav.example.org/', user: 'bob@icloud.test' } });
        await app.reload();
        expect(app.connection('work')!.resolved).toMatchObject({
            state: 'incomplete',
            reason: expect.stringContaining('must use an encrypted transport'),
        });
        expect((await app.call('calendar_list')).error).toMatchObject({ code: 'connection_not_configured' });
        expect(dav.requests).toEqual([]);
    });

    it('logs a client that fails to close without what its error says about the server', async () => {
        const app = await start();
        const failing = (error: Error) => ({ close: () => Promise.reject(error) }) as unknown as ICalendarClient;

        app.module.install(failing(new TypeError('connect ECONNREFUSED calendar.internal as bob')));
        app.module.install(failing(new ConflictError({ message: 'The client is busy.' })));
        await app.reload();
        // waits for the replaced clients to close
        await app.module.teardown();

        const lines = logLines.filter((line) => line.includes('client close failed')).map((line) => JSON.parse(line));

        expect(lines).toHaveLength(2);

        const [foreign, own] = lines;

        // the class name and nothing else of a foreign error
        expect(foreign).toEqual({
            level: 'error',
            time: expect.anything(),
            msg: 'calendar client close failed',
            reason: 'TypeError',
        });
        expect(own).toMatchObject({
            msg: 'calendar client close failed', 
            code: 'conflict', 
            reason: 'The client is busy.', 
        });
        expect(logLines.join('\n')).not.toContain('calendar.internal');
        expect(logLines.join('\n')).not.toContain('bob');
    });

    it('with the accounts option the provider offers no reload', async () => {
        const app = await start({
            module: {
                accounts: [{
                    id: 'work',
                    url: FAKE_CALDAV_URL,
                    user: 'bob@icloud.test',
                    password: OLD_PASSWORD,
                }],
            },
        });

        expect(app.provider.reload).toBeUndefined();
        expect(app.provider.connections()).toMatchObject([{ editable: false }]);
    });

    it.each(['drained', 'teardown'] as const)('%s closes the current clients', async (when) => {
        const dav = calDav();
        const app = await start({ fetch: dav.fetch });

        await app.create('work', stored());
        await app.reload();
        app.probe.run = async (_read, write) => {
            await write.calendar('work:home');
            dav.requests.length = 0;
            await write.calendar('work:home');

            return dav.requests.length;
        };

        const cached = (await app.call('probe')).output as number;

        if (when === 'drained') {
            await runHooks(app.harness.container, 'drained');
        } else {
            await app.harness.stop();
        }

        // the closed client forgot its sessions: the next use signs in again
        dav.requests.length = 0;
        await app.clients.write!.calendar('work:home');
        expect(dav.requests.length).toBeGreaterThan(cached);
    });
});
