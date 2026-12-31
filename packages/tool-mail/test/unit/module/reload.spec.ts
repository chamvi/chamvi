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
    createSwappableClient,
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
import { createTestEngine, mockModel } from '@chamvi/test-kit';
import {
    createMailWriteClient,
    encodeMailId,
    injectMailContext,
    injectMailWriteContext,
    mailTools,
    mailWriteTools,
    provideMailWriteContext,
} from '@chamvi/tool-mail';
import type {
    IMailClient,
    IMailWriteClient,
    MailWriteAccount,
    MailWriteToolsOptions,
} from '@chamvi/tool-mail';
import { MAIL_CONNECTION_TYPE, ToolMailModule } from '@chamvi/tool-mail/module';
import type { ToolMailModuleOptions } from '@chamvi/tool-mail/module';
import { createWriteEngine } from '../../utils/engine.ts';
import { createFakeImap } from '../../utils/imap.ts';
import type { FakeImap } from '../../utils/imap.ts';
import { accountOf, fakeOptions, untagged } from '../../utils/mail.ts';
import { ALLOW_PRIVATE_ENV, createRecordingGuard } from '../../utils/setup.ts';
import { createFakeSmtp } from '../../utils/smtp.ts';
import type { FakeSmtp } from '../../utils/smtp.ts';
import { setupWrite } from '../../utils/write.ts';

const OLD_PASSWORD = 'old-stored-password';
const NEW_PASSWORD = 'new-stored-password';

const SEND_INPUT = {
    account: 'work',
    to: ['alice@x.test'],
    subject: 'Hello',
    text: 'Hi Alice',
};

const keyring = createKeyring([{ id: 'k1', key: randomBytes(32) }]);
const harnesses: ModuleHarness[] = [];
const servers: { close(): Promise<void> }[] = [];
const logLines: string[] = [];

afterEach(async () => {
    for (const harness of harnesses.splice(0)) {
        await harness.stop();
    }

    for (const server of servers.splice(0)) {
        await server.close();
    }

    logLines.length = 0;
});

async function imap(): Promise<FakeImap> {
    const server = await createFakeImap(fakeOptions(false));

    servers.push(server);

    return server;
}

async function smtp(): Promise<FakeSmtp> {
    const server = await createFakeSmtp();

    servers.push(server);

    return server;
}

/** The commands of the password logins, in order. */
const loginsOf = (server: FakeImap) => untagged(server.commands).filter((command) => command.startsWith('LOGIN'));

/** The module with its read client in reach, to put one behind it whose close fails. */
class OpenModule extends ToolMailModule {
    install(client: IMailClient): void {
        this.read!.swap(client);
    }
}

type StartOptions = {
    module?: ToolMailModuleOptions;
    appEnv?: Record<string, string>;
    guard?: IDestinationGuard;
    clock?: IClock;
    tools?: MailWriteToolsOptions;
};

/** The app with the mail module over an empty store and an agent that calls the tool its payload names. */
async function start(options: StartOptions = {}) {
    /** Runs inside the tool call `probe`. */
    const probe: { run: (read: IMailClient, write: IMailWriteClient) => Promise<unknown> } = { run: async () => null };
    const module = new OpenModule({ env: {}, ...options.module });
    const harness = await createModuleHarness({
        env: options.appEnv ?? ALLOW_PRIVATE_ENV,
        keyring,
        agents: [defineSimpleAgent({
            name: 'assistant',
            tools: {
                ...mailTools(),
                ...mailWriteTools(options.tools),
                probe: defineTool<Record<string, never>, unknown>({
                    inputSchema: jsonSchema<Record<string, never>>({ type: 'object' }),
                    execute: async (_input, { context }) => probe.run(injectMailContext(context), injectMailWriteContext(context)),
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
    const [provider] = container.resolveAll(AppToken.CONNECTION_TYPES).filter(({ definition }) => definition.type === 'mail');
    const dispatch = async (tool: string, input: unknown = {}) => (await engine.dispatch({
        agent: 'assistant',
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
        dispatch,
        reload: () => provider!.reload!(new AbortController().signal),
        create: (id: string, update: ConnectionConfigUpdate) => configs.create(`mail-${id}`, MAIL_CONNECTION_TYPE, update),
        update: (id: string, update: ConnectionConfigUpdate) => configs.update(`mail-${id}`, update),
        remove: (id: string) => configs.delete(`mail-${id}`, 'spec'),
        connection: (id: string) => provider!.connections().find((entry) => entry.account === id),
        /** One run calling `tool`; the settled run. */
        call: async (tool: string, input: unknown = {}) => {
            const runId = await dispatch(tool, input);

            await engine.idle();

            return engine.runService.findOneOrFail(runId);
        },
    };
}

function settingsOf(port: number, extra: Record<string, string | number> = {}) {
    return {
        address: 'bob@y.test',
        host: '127.0.0.1',
        port,
        security: 'plain',
        ...extra,
    };
}

const stored = (port: number, password = OLD_PASSWORD, extra: Record<string, string | number> = {}): ConnectionConfigUpdate => ({
    settings: settingsOf(port, extra),
    secrets: { set: { password } },
});

describe('mail_delete after an agent limit of its own, which shows no account', () => {
    /** Approves the limit of a delete the classifier finds routine, the client swapped meanwhile. */
    async function approveAfter(next: Partial<MailWriteAccount>) {
        const { account, imap: server } = await setupWrite(false);
        const swappable = createSwappableClient(createMailWriteClient([account]));
        const ids = [encodeMailId({
            account: 'work',
            folder: 'INBOX',
            uidValidity: '42',
            uid: 1,
        })];
        const write = createWriteEngine({
            client: swappable.client,
            model: mockModel([
                {
                    parts: [{
                        type: 'tool-call',
                        toolName: 'mail_delete',
                        input: { ids },
                        toolCallId: 'd1',
                    }],
                },
                { parts: [{ type: 'text', text: 'Done.' }] },
            ]),
            classifierModel: mockModel([{ parts: [{ type: 'text', text: '{"decision":"routine"}' }] }]),
            limits: {
                mail_delete: {
                    max: 1,
                    windowMs: 3_600_000,
                    weight: () => 2,
                },
            },
        });
        const runId = await write.dispatch();

        expect(write.sent[0]!.message.title).toContain('Limit reached for mail_delete');
        swappable.swap(createMailWriteClient([{ ...account, ...next }]));
        server.commands.length = 0;
        await write.answer(runId, true);
        await swappable.close();

        return {
            step: (await write.steps(runId, 'mail_delete'))[0], 
            server, 
            ids, 
        };
    }

    it('moves nothing when the address is another one', async () => {
        const { step, server } = await approveAfter({ address: 'mallory@y.test' });

        expect(step?.error).toMatchObject({ code: 'validation_error', message: expect.stringContaining('the mail account was replaced') });
        expect(server.commands).toEqual([]);
    });

    it('moves nothing when the same address is on another server', async () => {
        const { step, server } = await approveAfter({ host: 'localhost' });

        expect(step?.error).toMatchObject({ code: 'validation_error', message: expect.stringContaining('the mail account was replaced') });
        expect(server.commands).toEqual([]);
    });

    it('moves nothing when the same host now answers on another port, which may be another mail service', async () => {
        const { step, server } = await approveAfter({ port: 2993 });

        expect(step?.error).toMatchObject({ code: 'validation_error', message: expect.stringContaining('the mail account was replaced') });
        expect(server.commands).toEqual([]);
    });

    it('the identity of an account is a hash of its server, user and address, without its password', () => {
        const account = accountOf(1, 'work', { address: 'bob@y.test' });
        const identityOf = (next: Partial<MailWriteAccount> = {}) => createMailWriteClient([{ ...account, ...next }]).identity('work');

        expect(identityOf()).toMatch(/^[0-9a-f]{64}$/);
        expect(identityOf({ password: NEW_PASSWORD })).toBe(identityOf());
        expect(new Set([identityOf(), identityOf({ host: 'other.test' }), identityOf({ port: 2 }), identityOf({ user: 'other' }), identityOf({ address: 'other@y.test' })]).size).toBe(5);
        expect(createMailWriteClient([account]).identity('home')).toBeUndefined();
    });

    it('the identity of a send also tells SMTP servers apart, the one of a delete does not', () => {
        const account = accountOf(1, 'work', { address: 'bob@y.test' });
        const identityOf = (action: 'send' | 'delete', host: string, port = 465) => createMailWriteClient([{ ...account, smtp: { host, port } }])
            .identity('work', action);

        expect(identityOf('send', 'relay.test')).not.toBe(identityOf('send', 'other.test'));
        expect(identityOf('send', 'relay.test', 2465)).not.toBe(identityOf('send', 'relay.test'));
        expect(identityOf('send', 'relay.test')).toBe(identityOf('send', 'RELAY.test'));
        expect(identityOf('delete', 'relay.test')).toBe(identityOf('delete', 'other.test'));
    });

    it('moves the mail when only the SMTP server changed, which a delete never uses', async () => {
        const { step, ids } = await approveAfter({ smtp: { host: 'localhost', security: 'plain' } });

        expect(step?.output).toMatchObject({ moved: ids });
    });

    it('moves the mail when only the password changed', async () => {
        const { step, ids } = await approveAfter({ password: NEW_PASSWORD });

        expect(step?.output).toMatchObject({ moved: ids });
    });
});

describe('mail_send approved after its SMTP server changed', () => {
    it.each([
        ['another server', { host: 'localhost' }],
        ['another port of the same host', { port: 2465 }],
    ])('sends nothing: the same address now sends through %s', async (_name, next) => {
        const { account, smtp: relay } = await setupWrite(false);
        const swappable = createSwappableClient(createMailWriteClient([account]));
        const write = createWriteEngine({
            client: swappable.client,
            model: mockModel([
                {
                    parts: [{
                        type: 'tool-call',
                        toolName: 'mail_send',
                        input: SEND_INPUT,
                        toolCallId: 's1',
                    }],
                },
                { parts: [{ type: 'text', text: 'Done.' }] },
            ]),
        });
        const runId = await write.dispatch();

        swappable.swap(createMailWriteClient([{ ...account, smtp: { ...account.smtp!, ...next } }]));
        await write.answer(runId, true);
        await swappable.close();

        expect((await write.steps(runId, 'mail_send'))[0]?.error).toMatchObject({
            code: 'validation_error',
            message: expect.stringContaining('the mail account was replaced'),
        });
        expect(relay.messages).toEqual([]);
    });
});

describe('a write client without identity()', () => {
    const withoutIdentity = (client: IMailWriteClient) => Object.assign(Object.create(client) as IMailWriteClient, { identity: undefined });

    it.each([
        ['mail_send', SEND_INPUT],
        ['mail_delete', {
            ids: [encodeMailId({
                account: 'work',
                folder: 'INBOX',
                uidValidity: '42',
                uid: 1,
            })],
        }],
    ])('provided on the engine fails %s before any request, naming the method', async (tool, input) => {
        const {
            client, 
            imap: server, 
            smtp: relay, 
        } = await setupWrite(false);
        const engine = createTestEngine({
            agents: [defineSimpleAgent({
                name: 'assistant',
                tools: mailWriteTools(),
                run: async (_payload, ctx) => ctx.tools[tool]!(input),
            })],
        });

        provideMailWriteContext(engine, withoutIdentity(client) as IMailWriteClient);

        await engine.start();

        const { runId } = await engine.dispatch({
            agent: 'assistant',
            trigger: 'http',
            channel: 'http',
            payload: {},
        });

        await engine.idle();

        const run = await engine.runService.findOneOrFail(runId);

        await engine.stop();
        expect(run.status).toBe('failed');
        expect(run.error?.message).toContain('has no identity(account) method');
        expect(server.commands).toEqual([]);
        expect(relay.messages).toEqual([]);
    });

    it('is refused by the factory, naming the method', async () => {
        const { client } = await setupWrite(false);

        expect(() => mailWriteTools({ client: withoutIdentity(client) as IMailWriteClient })).toThrow(/identity\(\)/);
    });
});

describe('a write client whose identity() does not tell the account', () => {
    /** The settled call of `tool` on `client`, whatever the owner is asked approved. */
    async function callOn(client: IMailWriteClient, tool: string, input: Record<string, unknown>) {
        const write = createWriteEngine({
            client,
            model: mockModel([
                {
                    parts: [{
                        type: 'tool-call',
                        toolName: tool,
                        input,
                        toolCallId: 'c1',
                    }],
                },
                { parts: [{ type: 'text', text: 'Done.' }] },
            ]),
            classifierModel: mockModel([{ parts: [{ type: 'text', text: '{"decision":"routine"}' }] }]),
        });
        const runId = await write.dispatch();

        if (await write.waiting(runId)) {
            await write.answer(runId, true);
        }

        return { step: (await write.steps(runId, tool))[0], asked: write.sent.length };
    }

    const deleteInput = (account: string) => ({
        ids: [encodeMailId({
            account,
            folder: 'INBOX',
            uidValidity: '42',
            uid: 1,
        })],
    });

    it.each([
        ['mail_send', SEND_INPUT, undefined],
        ['mail_send', SEND_INPUT, null],
        ['mail_delete', deleteInput('work'), undefined],
        ['mail_delete', deleteInput('work'), null],
    ])('%s is refused before the owner is asked (case %#)', async (tool, input, answer) => {
        const {
            client, 
            imap: server, 
            smtp: relay, 
        } = await setupWrite(false);
        const silent = Object.assign(Object.create(client) as IMailWriteClient, { identity: () => answer as undefined });
        const { step, asked } = await callOn(silent, tool, input);

        expect(step?.error).toMatchObject({
            code: 'validation_error',
            message: `${tool}: the mail client did not identify the account; nothing was ${tool === 'mail_send' ? 'sent' : 'moved'}.`,
        });
        expect(asked).toBe(0);
        expect(untagged(server.commands).filter((command) => /MOVE|APPEND/.test(command))).toEqual([]);
        expect(relay.messages).toEqual([]);
    });

    it('an account the client does not know keeps its own refusal', async () => {
        const { client } = await setupWrite(false);

        expect((await callOn(client, 'mail_send', { ...SEND_INPUT, account: 'home' })).step?.error).toMatchObject({ message: expect.stringMatching(/names no mail account|is unknown/) });
        expect((await callOn(client, 'mail_delete', deleteInput('home'))).step?.error).toMatchObject({ message: expect.stringContaining('names no mail account') });
    });

    it('an account replaced while the send reads the answered mail is noticed', async () => {
        const { client, smtp: relay } = await setupWrite(false);
        let current = 'first';
        let reads = 0;
        const changing = Object.assign(Object.create(client) as IMailWriteClient, {
            identity: () => current,
            // read for the approval, then as the last request before the send
            replyHeaders: async () => {
                reads += 1;
                current = reads === 1 ? 'first' : 'second';

                return {
                    messageId: '<m@x.test>',
                    references: [],
                    from: 'alice@x.test',
                    subject: 'Hello',
                };
            },
        });
        const { step } = await callOn(changing, 'mail_send', { ...SEND_INPUT, inReplyTo: deleteInput('work').ids[0] });

        expect(reads).toBe(2);
        expect(step?.error).toMatchObject({ message: expect.stringContaining('the mail account was replaced') });
        expect(relay.messages).toEqual([]);
    });
});

describe('a stored mail account changed while the app runs', () => {
    it('an account created in the store after the start is read by mail_accounts after the provider\'s reload; the injected client is the same object', async () => {
        const server = await imap();
        const app = await start();
        const clients: unknown[] = [];

        app.probe.run = async (read, write) => {
            clients.push(read, write);

            return null;
        };

        expect((await app.call('mail_accounts')).error).toMatchObject({ code: 'connection_not_configured' });
        await app.call('probe');

        await app.create('work', stored(server.port));
        await app.reload();
        await app.call('probe');

        const run = await app.call('mail_accounts');

        expect(run.output).toMatchObject([{ account: 'work', address: 'bob@y.test' }]);
        expect(run.taint).toBeDefined();
        expect(clients[2]).toBe(clients[0]);
        expect(clients[3]).toBe(clients[1]);
        expect(app.connection('work')).toMatchObject({ loadedRevision: expect.any(Number), resolved: { state: 'configured' } });
    });

    it('a changed stored password is used by the next call; a call in flight finishes on the old login', async () => {
        const server = await imap();
        const app = await start();

        await app.create('work', stored(server.port));
        await app.reload();

        app.probe.run = async (read) => {
            await read.accounts();
            await app.update('work', { secrets: { set: { password: NEW_PASSWORD } } });
            await app.reload();

            // the swap happened: this call goes on with the client it started with
            return (await read.search({ account: 'work' })).mails.length;
        };

        expect((await app.call('probe')).output).toBeGreaterThan(0);
        expect(loginsOf(server)).toHaveLength(1);
        expect(loginsOf(server)[0]).toContain(OLD_PASSWORD);

        await app.call('mail_accounts');

        expect(loginsOf(server)).toHaveLength(2);
        expect(loginsOf(server)[1]).toContain(NEW_PASSWORD);
        // the old login ended with the call that used it
        await expect.poll(() => untagged(server.commands)).toContain('LOGOUT');
        expect(logLines.join('\n')).not.toMatch(/stored-password/);
    });

    it('a call the old server never answers does not hold up the reload or the next call', async () => {
        const hung = await imap();
        const next = await imap();
        const app = await start();
        const reached = Promise.withResolvers<void>();

        hung.options.hold = /LIST/;
        hung.options.onCommand = (line) => {
            if (line.includes('LIST')) {
                reached.resolve();
            }
        };
        await app.create('work', stored(hung.port));
        await app.reload();

        const stuck = await app.dispatch('mail_accounts');

        await reached.promise;
        await app.update('work', { settings: settingsOf(next.port) });
        await app.reload();

        const after = await app.dispatch('mail_accounts');

        await expect.poll(async () => (await app.engine.runService.findOneOrFail(after)).status).toBe('completed');
        expect((await app.engine.runService.findOneOrFail(stuck)).status).toBe('running');
        expect(loginsOf(next)).toHaveLength(1);

        // the old connection ends: the call fails, on the client it started with
        servers.splice(servers.indexOf(hung), 1);
        await hung.close();
        await app.engine.idle();
        expect((await app.engine.runService.findOneOrFail(stuck)).status).toBe('failed');
    });

    it('the last account removed leaves the not-configured client: tools fail with connection_not_configured and do not taint', async () => {
        const server = await imap();
        const app = await start();

        await app.create('work', stored(server.port));
        await app.reload();
        expect((await app.call('mail_accounts')).status).toBe('completed');

        await app.remove('work');
        await app.reload();

        const run = await app.call('mail_accounts');

        expect(run.error).toMatchObject({ code: 'connection_not_configured' });
        expect(run.taint).toBeUndefined();
        expect(app.provider.connections()).toEqual([]);
        await expect.poll(() => untagged(server.commands)).toContain('LOGOUT');
    });

    it('the write client swaps with the read client: mail_send uses the new SMTP settings', async () => {
        const server = await imap();
        const first = await smtp();
        const second = await smtp();
        const app = await start();
        const smtpOf = (port: number) => ({
            smtpHost: '127.0.0.1',
            smtpPort: port,
            smtpSecurity: 'plain',
        });

        await app.create('work', stored(server.port, OLD_PASSWORD, smtpOf(first.port)));
        await app.reload();
        await app.update('work', { settings: settingsOf(server.port, smtpOf(second.port)) });
        await app.reload();

        const waiting = await app.call('mail_send', {
            account: 'work',
            to: ['alice@x.test'],
            subject: 'Hi',
            text: 'Hello.',
        });

        expect(waiting.waiting?.kind).toBe('approval');

        await app.engine.approve(waiting.id, { approvalId: (waiting.waiting as { approvalId: string }).approvalId, approved: true });
        await app.engine.idle();

        expect((await app.engine.runService.findOneOrFail(waiting.id)).status).toBe('completed');
        expect(second.messages).toHaveLength(1);
        expect(first.commands).toEqual([]);
    });

    it('a refused stored value lists the account incomplete and the tools answer as not configured', async () => {
        const server = await imap();
        const app = await start();

        await app.create('work', stored(server.port));
        await app.reload();
        await app.update('work', { settings: settingsOf(700_000) });
        await app.reload();

        expect(app.connection('work')!.resolved).toMatchObject({ state: 'incomplete', reason: expect.stringContaining('port') });
        expect((await app.call('mail_accounts')).error).toMatchObject({ code: 'connection_not_configured' });
        expect(server.commands).toEqual([]);

        await app.update('work', { settings: settingsOf(server.port) });
        await app.reload();
        expect(app.connection('work')!.resolved.state).toBe('configured');
        expect((await app.call('mail_accounts')).status).toBe('completed');
    });

    it('accounts the client factory refuses on a reload leave the tools not configured: the hook resolves and the listing says why', async () => {
        const clock: IClock = { now: () => systemClock.now(), setTimeout: (fn, ms) => systemClock.setTimeout(fn, ms) };
        const { setTimeout } = clock;
        const app = await start({ clock });

        await app.create('work', stored((await imap()).port));
        await app.reload();
        expect((await app.call('mail_accounts')).error).toBeUndefined();

        await app.update('work', { secrets: { set: { password: NEW_PASSWORD } } });
        // what the factory checks beyond the account itself
        Object.assign(clock, { setTimeout: undefined });
        await app.reload();
        Object.assign(clock, { setTimeout });

        expect(app.connection('work')!.resolved).toMatchObject({
            state: 'incomplete',
            reason: 'The account could not be used: the client refused the accounts (InvalidAgentDefinitionError).',
        });
        expect((await app.call('mail_accounts')).error).toMatchObject({ code: 'connection_not_configured' });

        await app.reload();
        expect(app.connection('work')!.resolved.state).toBe('configured');
        expect((await app.call('mail_accounts')).error).toBeUndefined();
    });

    describe('mail_send approved after its account changed', () => {
        const MAIL = {
            account: 'work',
            to: ['alice@x.test'],
            subject: 'Hi',
            text: 'Hello.',
        };

        /** Asks for a send of `work`, saves `change`, then approves; the settled run. */
        async function approveAfter(change: Record<string, string | number>, approved = true, password?: string) {
            const server = await imap();
            const sender = await smtp();
            const app = await start();
            const settings = settingsOf(server.port, {
                smtpHost: '127.0.0.1', 
                smtpPort: sender.port, 
                smtpSecurity: 'plain', 
            });

            await app.create('work', { settings, secrets: { set: { password: OLD_PASSWORD } } });
            await app.reload();

            const { id, waiting } = await app.call('mail_send', MAIL);

            expect(waiting).toMatchObject({ body: expect.stringContaining('From: bob@y.test') });
            await app.update('work', { settings: { ...settings, ...change }, ...(password && { secrets: { set: { password } } }) });
            await app.reload();
            await app.engine.approve(id, { approvalId: (waiting as { approvalId: string }).approvalId, approved });
            await app.engine.idle();

            return { run: await app.engine.runService.findOneOrFail(id), sender };
        }

        it('sends nothing when the sender address is another one', async () => {
            const { run, sender } = await approveAfter({ address: 'mallory@y.test' });

            expect(run.error).toMatchObject({
                code: 'validation_error',
                message: 'mail_send: the sender address of the account changed after the approval was asked; nothing was sent. Call mail_send again to ask with the new sender.',
            });
            expect(sender.commands).toEqual([]);
        });

        it('reads a denial as a denial when the account is another one whose server does not answer', async () => {
            const { run, sender } = await approveAfter({ address: 'mallory@y.test', port: 1 }, false);

            expect(run.error).toMatchObject({ code: 'tool_denied', message: 'mail_send: not approved; nothing was sent.' });
            expect(sender.commands).toEqual([]);
        });

        it('sends nothing and says so when what the owner was shown was lost', async () => {
            const server = await imap();
            const sender = await smtp();
            const app = await start();

            await app.create('work', {
                settings: settingsOf(server.port, {
                    smtpHost: '127.0.0.1',
                    smtpPort: sender.port,
                    smtpSecurity: 'plain',
                }),
                secrets: { set: { password: OLD_PASSWORD } },
            });
            await app.reload();

            const { id, waiting } = await app.call('mail_send', MAIL);

            // a crash between the decision record and the wait step
            await app.engine.effectService.save(`approval:${id}:${(waiting as { approvalId: string }).approvalId}`, { approved: true });
            await app.engine.runService.update(id, { status: 'queued' });
            // the next pass of the queue takes it up
            await app.call('mail_accounts');

            expect((await app.engine.runService.findOneOrFail(id)).error).toMatchObject({
                code: 'validation_error',
                message: 'mail_send: the approval cannot be verified; nothing was sent. Call mail_send again to ask for a new approval.',
            });
            expect(sender.commands).toEqual([]);
        });

        it.each([
            ['server', { host: 'localhost' }],
            ['user', { user: 'other-user' }],
        ])('sends nothing when the same address is on another %s', async (_name, change) => {
            const { run, sender } = await approveAfter(change);

            expect(run.error).toMatchObject({
                code: 'validation_error',
                message: 'mail_send: the mail account was replaced after this mail was asked; nothing was sent. Call mail_send again to ask with the current account.',
            });
            expect(sender.commands).toEqual([]);
        });

        it('sends when only the password changed', async () => {
            const { run, sender } = await approveAfter({}, true, NEW_PASSWORD);

            expect(run.error).toBeUndefined();
            expect(sender.messages).toMatchObject([{ from: 'bob@y.test' }]);
        });
    });

    describe.each([
        ['its own approval', { deleteLimit: false as const }, 'Delete 2 mails from work?'],
        ['its limit approval', { deleteLimit: { max: 1 } }, 'Limit reached for mail_delete'],
    ])('mail_delete after its account changed, asked by %s', (_, tools, title) => {
        const ids = [['INBOX', 1], ['Archive', 7]].map(([folder, uid]) => encodeMailId({
            account: 'work',
            folder: folder as string,
            uidValidity: '42',
            uid: uid as number,
        }));

        /** Asks for a delete in `work`, saves `change`, then answers; the settled run and the server. */
        async function answerAfter(change: (port: number) => ConnectionConfigUpdate, approved = true) {
            const server = await imap();
            const app = await start({ tools });

            await app.create('work', stored(server.port));
            await app.reload();

            const { id, waiting } = await app.call('mail_delete', { ids });

            expect(waiting).toMatchObject({ title: expect.stringContaining(title) });
            await app.update('work', change(server.port));
            await app.reload();
            server.commands.length = 0;
            await app.engine.approve(id, { approvalId: (waiting as { approvalId: string }).approvalId, approved });
            await app.engine.idle();

            return { run: await app.engine.runService.findOneOrFail(id), server };
        }

        it('moves nothing when the address is another one', async () => {
            const { run, server } = await answerAfter((port) => ({ settings: settingsOf(port, { address: 'mallory@y.test', user: 'bob@y.test' }) }));

            expect(run.error).toMatchObject({
                code: 'validation_error',
                message: 'mail_delete: the mail account was replaced after this delete was asked; nothing was moved in the current account. ' +
                    'Find the mails again with mail_search before you call mail_delete again.',
            });
            // the replaced account is not even signed in to
            expect(server.commands).toEqual([]);
        });

        it('moves nothing when the same address is on another server', async () => {
            const { run, server } = await answerAfter((port) => ({ settings: settingsOf(port, { host: 'localhost' }) }));

            expect(run.error).toMatchObject({ code: 'validation_error', message: expect.stringContaining('the mail account was replaced') });
            expect(server.commands).toEqual([]);
        });

        it('reads a denial as a denial when the address is another one', async () => {
            const { run, server } = await answerAfter((port) => ({ settings: settingsOf(port, { address: 'mallory@y.test' }) }), false);

            expect(run.error).toMatchObject({ code: 'tool_denied' });
            expect(server.commands).toEqual([]);
        });

        it('moves the mails when only the password changed', async () => {
            const { run, server } = await answerAfter(() => ({ secrets: { set: { password: NEW_PASSWORD } } }));

            expect(run.error).toBeUndefined();
            expect(run.output).toMatchObject({ moved: ids, missing: [] });
            expect(loginsOf(server)[0]).toContain(NEW_PASSWORD);
        });
    });

    it('a field from env survives the reload of another field from the store', async () => {
        const server = await imap();
        const other = await imap();
        const app = await start({
            module: {
                env: {
                    MAIL_ACCOUNTS: JSON.stringify([{
                        id: 'work',
                        address: 'bob@y.test',
                        host: '127.0.0.1',
                        port: server.port,
                        security: 'plain',
                    }]),
                    MAIL_WORK_PASSWORD: OLD_PASSWORD,
                },
            },
        });

        await app.create('work', { settings: { port: other.port, user: 'stored-user' } });
        await app.reload();
        await app.call('mail_accounts');

        expect(other.commands).toEqual([]);
        // no variable sets the user, so it comes from the store; host, port and password stay env's
        expect(loginsOf(server)).toHaveLength(1);
        expect(loginsOf(server)[0]).toContain('stored-user');
        expect(loginsOf(server)[0]).toContain(OLD_PASSWORD);
    });

    it('still refuses a stored private destination and a stored cleartext transport after a reload', async () => {
        const server = await imap();
        const guard = createRecordingGuard(['imap.example.test']);
        const app = await start({ appEnv: {}, guard });

        await app.create('work', {
            settings: { address: 'bob@y.test', host: 'imap.example.test' },
            secrets: { set: { password: OLD_PASSWORD } },
        });
        await app.reload();

        expect((await app.call('mail_accounts')).error).toMatchObject({ code: 'destination_refused' });
        expect(guard.hosts).toEqual(['imap.example.test']);

        await app.update('work', { settings: settingsOf(server.port) });
        await app.reload();

        expect(app.connection('work')!.resolved).toMatchObject({
            state: 'incomplete',
            reason: expect.stringContaining('must use an encrypted transport'),
        });
        expect((await app.call('mail_accounts')).error).toMatchObject({ code: 'connection_not_configured' });
        expect(server.commands).toEqual([]);
    });

    it('logs a client that fails to close without what its error says about the server', async () => {
        const app = await start();
        const failing = (error: Error) => ({ close: () => Promise.reject(error) }) as unknown as IMailClient;

        app.module.install(failing(new TypeError('connect ECONNREFUSED mail.internal as bob')));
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
            msg: 'mail client close failed',
            reason: 'TypeError',
        });
        expect(own).toMatchObject({
            msg: 'mail client close failed', 
            code: 'conflict', 
            reason: 'The client is busy.', 
        });
        expect(logLines.join('\n')).not.toContain('mail.internal');
        expect(logLines.join('\n')).not.toContain('bob');
    });

    it('with the accounts option the provider offers no reload', async () => {
        const app = await start({ module: { accounts: [accountOf(1)] } });

        expect(app.provider.reload).toBeUndefined();
        expect(app.provider.connections()).toMatchObject([{ editable: false }]);
    });

    it.each(['drained', 'teardown'] as const)('%s logs the current clients out', async (when) => {
        const old = await imap();
        const server = await imap();
        const app = await start();

        await app.create('work', stored(old.port));
        await app.reload();
        await app.update('work', {
            settings: settingsOf(server.port, {
                smtpHost: '127.0.0.1', 
                smtpPort: 2525, 
                smtpSecurity: 'plain', 
            }), 
        });
        await app.reload();
        app.probe.run = async (read, write) => {
            await read.accounts();
            // a Sent lookup opens a connection of the write client
            await write.findSent('work', { key: 'k', messageId: '<m@y.test>' });

            return null;
        };
        expect((await app.call('probe')).error).toBeUndefined();
        expect(loginsOf(server)).toHaveLength(2);

        if (when === 'drained') {
            await runHooks(app.harness.container, 'drained');
        } else {
            await app.harness.stop();
        }

        expect(untagged(server.commands).filter((command) => command === 'LOGOUT')).toHaveLength(2);
    });
});
