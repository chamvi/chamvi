/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';
import {
    ConnectionService,
    createConnectionConfigStore,
    createKeyring,
    defineModelAgent,
    systemClock,
} from '@chamvi/core';
import type { IDestinationGuard } from '@chamvi/core';
import { MemoryConnectionRepository, MemoryRegistry } from '@chamvi/store-memory';
import { createTestEngine, mockModel } from '@chamvi/test-kit';
import type { MockResponse } from '@chamvi/test-kit';
import {
    AppToken,
    configModule,
    createLogger,
    engineModule,
    httpModule,
    staticTokensModule,
} from '@chamvi/app';
import type { IModule } from '@chamvi/app';
import { createModuleHarness, memoryStoreModule } from '@chamvi/app/testing';
import type { ModuleHarness } from '@chamvi/app/testing';
import { mailTools, mailWriteTools } from '@chamvi/tool-mail';
import { MAIL_CONNECTION_TYPE, toolMailModule } from '@chamvi/tool-mail/module';
import { createFakeImap } from '../../utils/imap.ts';
import type { FakeImap } from '../../utils/imap.ts';
import { fakeOptions } from '../../utils/mail.ts';
import { ALLOW_PRIVATE_ENV, createRecordingGuard } from '../../utils/setup.ts';

/**
 * The registry the app's memory repositories share with the spec, whether
 * the app keeps connections (`connections: false` keeps none) and a
 * connection service on that registry, to seed and read the rows the app sees.
 */
function storeOf(options: { connections?: boolean } = {}) {
    const registry = new MemoryRegistry();
    const connectionRepository = new MemoryConnectionRepository({ registry });

    return {
        registry,
        connections: options.connections !== false,
        connectionService: new ConnectionService({ repository: connectionRepository, clock: systemClock }),
    };
}

type TestStore = ReturnType<typeof storeOf>;

const TOKEN = 'a-static-token-of-length';
const LEFTOVER = 'leftover-env-password';
const LEFTOVER_USER = 'leftover-env-user';
const THROWAWAY = 'throwaway-password';
/** What a deployment keeps after its `work` account left `MAIL_ACCOUNTS`. */
const LEFTOVER_ENV = { MAIL_WORK_PASSWORD: LEFTOVER, MAIL_WORK_USER: LEFTOVER_USER };

const keyring = createKeyring([{ id: 'k1', key: randomBytes(32) }]);
const harnesses: ModuleHarness[] = [];
const servers: FakeImap[] = [];
const logLines: string[] = [];

afterEach(async () => {
    logLines.length = 0;

    for (const harness of harnesses.splice(0)) {
        await harness.stop();
    }

    for (const server of servers.splice(0)) {
        await server.close();
    }
});

function freePort(): Promise<number> {
    return new Promise((resolve, reject) => {
        const server = createServer();

        server.once('error', reject);
        server.listen(0, '127.0.0.1', () => {
            const address = server.address();
            const port = typeof address === 'object' && address ? address.port : 0;

            server.close(() => resolve(port));
        });
    });
}

async function fake(): Promise<FakeImap> {
    const server = await createFakeImap(fakeOptions(false));

    servers.push(server);

    return server;
}

type Served = {
    harness: ModuleHarness;
    call(method: string, path: string, body?: unknown): Promise<Response>;
};

/** One start of the app over `store`, the mail module reading `env`. */
async function serve(store: TestStore, env: Record<string, string>): Promise<Served> {
    const port = await freePort();
    const harness = await createModuleHarness({
        env: {
            TOKENS: JSON.stringify([{
                value: TOKEN,
                id: 'ops',
                permissions: '*',
            }]),
            HOST: '127.0.0.1',
            PORT: String(port),
            ...ALLOW_PRIVATE_ENV,
        },
        keyring,
        agents: [defineModelAgent({
            name: 'assistant',
            instructions: 'Read the mail.',
            model: mockModel([
                {
                    parts: [{
                        type: 'tool-call',
                        toolName: 'mail_accounts',
                        input: {},
                        toolCallId: 'c0',
                    }],
                },
                { parts: [{ type: 'text', text: 'Done.' }] },
            ]),
            tools: mailTools(),
        })],
        modules: [
            configModule({
                logger: createLogger({
                    level: 'debug',
                    write: (line) => {
                        logLines.push(line);
                    },
                }),
            }),
            memoryStoreModule({ registry: store.registry, connections: store.connections }),
            staticTokensModule(),
            engineModule(),
            httpModule({
                metrics: false,
                rateLimit: false,
                openapi: false,
            }),
            toolMailModule({ env }),
        ],
    });

    harnesses.push(harness);

    return {
        harness,
        call: (method, path, body) => fetch(`http://127.0.0.1:${port}${path}`, {
            method,
            headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
            ...(body !== undefined && { body: JSON.stringify(body) }),
        }),
    };
}

async function stop(served: Served): Promise<void> {
    harnesses.splice(harnesses.indexOf(served.harness), 1);
    await served.harness.stop();
}

/** Adds the account `work` in the dashboard, with the host of the creator's choosing. */
async function createWork(served: Served, port: number): Promise<void> {
    const response = await served.call('POST', '/connection-types/mail/connections', {
        account: 'work',
        settings: {
            address: 'bob@y.test',
            host: '127.0.0.1',
            port,
            security: 'plain',
        },
        secrets: { password: THROWAWAY },
    });

    expect(response.status).toBe(201);
}

async function runAccounts(served: Served): Promise<void> {
    const engine = served.harness.container.resolve(AppToken.ENGINE);

    await engine.dispatch({
        agent: 'assistant',
        trigger: 'http',
        channel: 'http',
        payload: {},
    });
    await engine.idle();
}

const wireOf = (server: FakeImap) => server.commands.join('\n');

describe('a mail account that exists only in the store (#197)', () => {
    it('never sends a leftover env secret to its host: after a restart the test and the tools log in with the stored values', async () => {
        const host = await fake();
        const store = storeOf();
        const first = await serve(store, LEFTOVER_ENV);

        await createWork(first, host.port);
        await stop(first);

        const second = await serve(store, LEFTOVER_ENV);
        const tested = await second.call('POST', '/connections/mail-work/test');

        expect(await tested.json()).toEqual({ ok: true });
        await runAccounts(second);

        const view = await (await second.call('GET', '/connections/mail-work/config')).json() as { fields: { key: string; source: { kind: string } }[] };

        expect(wireOf(host)).toContain(THROWAWAY);
        expect(wireOf(host)).not.toContain(LEFTOVER);
        expect(wireOf(host)).not.toContain(LEFTOVER_USER);
        expect(logLines.join('\n')).not.toContain(LEFTOVER);
        expect(logLines.join('\n')).not.toContain(LEFTOVER_USER);
        // the operator is told which variables are ignored, by name
        expect(logLines.join('\n')).toContain('The variable MAIL_WORK_USER is ignored');
        expect(logLines.join('\n')).toContain('The variable MAIL_WORK_PASSWORD is ignored');
        expect(view.fields.find((field) => field.key === 'password')?.source).toEqual({ kind: 'store' });
        expect(view.fields.find((field) => field.key === 'user')?.source).toEqual({ kind: 'unset' });
    });

    it('never sends it without a restart either: deleted, added again with another host and tested', async () => {
        const original = await fake();
        const host = await fake();
        const store = storeOf();

        // the row of an account whose password the environment used to provide
        await createConnectionConfigStore({
            connectionService: store.connectionService,
            lockService: createTestEngine({ agents: [] }).lockService,
            keyring: () => keyring,
        }).create('mail-work', MAIL_CONNECTION_TYPE, {
            settings: {
                address: 'bob@y.test',
                host: '127.0.0.1',
                port: original.port,
                security: 'plain',
            },
        });

        const served = await serve(store, LEFTOVER_ENV);
        const deleted = await served.call('DELETE', '/connections/mail-work');

        expect(deleted.status).toBe(200);
        await createWork(served, host.port);

        const tested = await served.call('POST', '/connections/mail-work/test');

        expect(await tested.json()).toEqual({ ok: true });
        expect(wireOf(host)).toContain(THROWAWAY);
        expect(wireOf(host)).not.toContain(LEFTOVER);
        expect(wireOf(host)).not.toContain(LEFTOVER_USER);
        expect(logLines.join('\n')).not.toContain(LEFTOVER);
        expect(logLines.join('\n')).not.toContain(LEFTOVER_USER);
        expect(wireOf(original)).not.toContain(LEFTOVER);
    });
});

describe('the destination of a mail account that exists only in the store (#239)', () => {
    /** One start without HTTP and without the switch; `guard` replaces the default one. */
    async function start(settings: Record<string, string | number>, calls: MockResponse[], guard?: IDestinationGuard): Promise<ModuleHarness> {
        const store = storeOf();

        await createConnectionConfigStore({
            connectionService: store.connectionService,
            lockService: createTestEngine({ agents: [] }).lockService,
            keyring: () => keyring,
        }).create('mail-work', MAIL_CONNECTION_TYPE, {
            settings: { address: 'bob@y.test', ...settings },
            secrets: { set: { password: THROWAWAY } },
        });

        const contributor: IModule = {
            name: 'test:guard',
            setup: async (container) => {
                if (guard) {
                    container.register(AppToken.DESTINATION_GUARD, { useValue: guard });
                }
            },
        };
        const harness = await createModuleHarness({
            env: {},
            keyring,
            agents: [defineModelAgent({
                name: 'assistant',
                instructions: 'Read the mail.',
                model: mockModel([...calls, { parts: [{ type: 'text', text: 'Done.' }] }]),
                tools: { ...mailTools(), ...mailWriteTools() },
            })],
            modules: [
                configModule({
                    logger: createLogger({
                        level: 'debug',
                        write: (line) => {
                            logLines.push(line);
                        },
                    }),
                }),
                contributor,
                memoryStoreModule({ registry: store.registry }),
                engineModule(),
                toolMailModule({ env: {} }),
            ],
        });

        harnesses.push(harness);

        return harness;
    }

    const callOf = (toolName: string, input: unknown, toolCallId = 'c0'): MockResponse => ({
        parts: [{
            type: 'tool-call',
            toolName,
            input,
            toolCallId,
        }],
    });

    /** Runs the agent once; the recorded tool steps by name. */
    async function run(harness: ModuleHarness): Promise<Record<string, unknown>> {
        const engine = harness.container.resolve(AppToken.ENGINE);
        const { runId } = await engine.dispatch({
            agent: 'assistant',
            trigger: 'http',
            channel: 'http',
            payload: {},
        });

        await engine.idle();

        return Object.fromEntries((await engine.stepService.find(runId))
            .filter((step) => step.kind === 'tool')
            .map((step) => [step.name, step]));
    }

    const resolvedOf = (harness: ModuleHarness) => harness.container.resolveAll(AppToken.CONNECTION_TYPES).find(({ definition }) => definition.type === 'mail')!.connections()[0]!.resolved;

    it('lists a stored account with security plain as incomplete with the cleartext sentence and does not use it', async () => {
        const host = await fake();
        const harness = await start({
            host: '127.0.0.1',
            port: host.port,
            security: 'plain',
        }, [callOf('mail_accounts', {})]);

        expect(resolvedOf(harness)).toMatchObject({
            state: 'incomplete',
            reason: expect.stringContaining('must use an encrypted transport'),
        });
        expect(JSON.stringify((await run(harness)).mail_accounts)).toContain('connection_not_configured');
        expect(host.commands).toEqual([]);
    });

    it('refuses a stored account on a private address at run time with the default guard', async () => {
        const host = await fake();
        const harness = await start({ host: '127.0.0.1', port: host.port }, [callOf('mail_accounts', {})]);

        expect(resolvedOf(harness).state).toBe('configured');
        expect(JSON.stringify((await run(harness)).mail_accounts)).toContain('The destination is not a public address.');
        expect(host.commands).toEqual([]);
    });

    it('keeps a stored account reading when only its stored SMTP security is plain', async () => {
        const guard = createRecordingGuard(['imap.example.test']);
        const harness = await start({
            host: 'imap.example.test',
            smtpHost: 'smtp.example.test',
            smtpSecurity: 'plain',
        }, [
            callOf('mail_search', { account: 'work' }),
            callOf('mail_send', {
                account: 'work',
                to: ['alice@x.test'],
                subject: 'Hi',
                text: 'Hello.',
            }, 'c1'),
        ], guard);
        const steps = await run(harness);

        expect(resolvedOf(harness)).toMatchObject({
            state: 'incomplete',
            reason: expect.stringContaining('must use an encrypted transport'),
        });
        // the read client is in use: it got as far as asking for its host
        expect(guard.hosts).toEqual(['imap.example.test']);
        expect(JSON.stringify(steps.mail_search)).toContain('The destination is not a public address.');
        expect(JSON.stringify(steps.mail_send)).toContain('smtp');
        expect(guard.hosts).not.toContain('smtp.example.test');
    });
});
