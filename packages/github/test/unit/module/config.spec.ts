/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { AddressInfo } from 'node:net';
import { createServer } from 'node:tls';
import { createHmac, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
    ConnectionNotConfiguredError,
    ConnectionService,
    InvalidAgentDefinitionError,
    createConnectionConfigStore,
    createKeyring,
    defineModelAgent,
    systemClock,
} from '@chamvi/core';
import { MemoryConnectionRepository, MemoryRegistry } from '@chamvi/store-memory';
import type {
    Agent,
    DeclaredConnection,
    IConnectionTypeProvider,
} from '@chamvi/core';
import { createGithubApp, github, injectGithubContext } from '@chamvi/github';
import { ControllableClock, createFakeGithub, createTestEngine } from '@chamvi/test-kit';
import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';
import {
    AppToken,
    configModule,
    engineModule,
    httpModule,
    staticTokensModule,
    storeModule,
} from '@chamvi/app';
import type { IContainer, IModule } from '@chamvi/app';
import { createModuleHarness, memoryStoreModule  } from '@chamvi/app/testing';
import type { ModuleHarness } from '@chamvi/app/testing';
import { GITHUB_CONNECTION_TYPE, githubModule } from '@chamvi/github/module';
import { githubConnectionDefinition, loadGithubConnection } from '../../../src/module/type.ts';
import { mockModel, textModel } from '../../utils/model.ts';
import {
    ALLOW_PRIVATE_ENV,
    TOKENS,
    createLookupGuard,
    createRecordingLogger,
    freePort,
} from '../../utils/module.ts';
import type { RecordingLogger } from '../../utils/module.ts';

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

const clock = new ControllableClock(new Date('2026-10-20T10:00:00Z'));
const fake = createFakeGithub({ appId: '1', clock });
const keyring = createKeyring([{ id: 'k1', key: randomBytes(32) }]);

const harnesses: ModuleHarness[] = [];

afterEach(async () => {
    for (const harness of harnesses.splice(0)) {
        await harness.stop();
    }
});

const ISSUES_OPENED = readFileSync(new URL('../../fixtures/deliveries/issues-opened.json', import.meta.url), 'utf8');

function sign(body: string, secret: string): string {
    return `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
}

function deliver(port: number, channel: string, secret: string, delivery: string): Promise<Response> {
    return fetch(`http://127.0.0.1:${port}/channels/${channel}`, {
        method: 'POST',
        headers: {
            'content-type': 'application/json',
            'x-github-event': 'issues',
            'x-github-delivery': delivery,
            'x-hub-signature-256': sign(ISSUES_OPENED, secret),
        },
        body: ISSUES_OPENED,
    });
}

/** The modules over real HTTP on a free port. */
async function serve(modules: IModule[], agents: Agent[]): Promise<{ harness: ModuleHarness; port: number }> {
    const port = await freePort();
    const harness = await createModuleHarness({
        env: {
            TOKENS,
            HOST: '127.0.0.1',
            PORT: String(port),
            ...ALLOW_PRIVATE_ENV,
        },
        keyring,
        agents,
        modules: [
            configModule({ logger: createRecordingLogger() }),
            storeModule(),
            staticTokensModule(),
            engineModule(),
            httpModule({
                metrics: false,
                rateLimit: false,
                openapi: false,
            }),
            ...modules,
        ],
    });

    harnesses.push(harness);

    return { harness, port };
}

function agentNamed(name: string, channels: Agent['definition']['channels'] = []): Agent {
    return defineModelAgent({
        name,
        instructions: name,
        model: textModel(),
        channels,
    });
}

async function setup(
    modules: IModule[],
    input: {
        agents?: Agent[];
        store?: TestStore;
        logger?: RecordingLogger;
        env?: Record<string, string>;
    } = {},
): Promise<ModuleHarness> {
    const harness = await createModuleHarness({
        env: input.env ?? ALLOW_PRIVATE_ENV,
        keyring,
        agents: input.agents ?? [],
        modules: [
            configModule({ logger: input.logger ?? createRecordingLogger() }),
            input.store ?
                memoryStoreModule({ registry: input.store.registry, connections: input.store.connections }) :
                storeModule(),
            engineModule(),
            ...modules,
        ],
    });

    harnesses.push(harness);

    return harness;
}

function connectionsOf(harness: ModuleHarness): readonly DeclaredConnection[] {
    return harness.container.resolveAll(AppToken.CONNECTION_TYPES).filter(({ definition }) => definition.type === 'github').flatMap((provider: IConnectionTypeProvider) => [...provider.connections()]);
}

function envOf(prefix: string): Record<string, string> {
    return {
        [`${prefix}APP_ID`]: '1',
        [`${prefix}APP_PRIVATE_KEY`]: fake.privateKey,
        [`${prefix}WEBHOOK_SECRET`]: 'a',
    };
}

describe('githubConnectionDefinition', () => {
    it('declares the private key multi-line, so a pasted PEM keeps its newlines', () => {
        expect(githubConnectionDefinition().fields.find((field) => field.key === 'privateKey')).toMatchObject({ multiline: true });
    });
});

describe('githubModule configuration', () => {
    it('two modules targeting one agent fail at startup', async () => {
        const agents = [agentNamed('triager')];

        await expect(setup([
            githubModule({
                name: 'one',
                agents: ['triager'],
                env: {},
            }),
            githubModule({
                name: 'two',
                agents: ['triager'],
                env: {},
            }),
        ], { agents })).rejects.toThrow(/triager/);
    });

    it('two modules without agents fail at startup', async () => {
        await expect(setup([
            githubModule({ name: 'one', env: {} }),
            githubModule({ name: 'two', env: {} }),
        ])).rejects.toThrow(InvalidAgentDefinitionError);
    });

    it('a name in agents matching no agent warns', async () => {
        const logger = createRecordingLogger();

        await setup([githubModule({
            name: 'acme',
            agents: ['ghost'],
            env: {},
        })], { logger, agents: [agentNamed('other')] });

        expect(logger.entries.find((entry) => entry.level === 'warn' && String(entry.msg).includes('ghost'))).toBeDefined();
    });

    it('a subscriber outside the module\'s agents is refused', async () => {
        const agents = [agentNamed('outsider', [github.on('issues.opened')])];

        await expect(setup([
            githubModule({ agents: ['triager'], env: envOf('GITHUB_') }),
        ], { agents })).rejects.toThrow(/outsider/);
    });

    it('a subscriber inside the module\'s agents is accepted', async () => {
        const agents = [agentNamed('triager', [github.on('issues.opened')])];

        await expect(setup([
            githubModule({ agents: ['triager'], env: envOf('GITHUB_') }),
        ], { agents })).resolves.toBeDefined();
    });

    it('a named module reads GITHUB_ACME_APP_ID', async () => {
        const module = githubModule({ name: 'acme', env: envOf('GITHUB_ACME_') });

        await setup([module]);

        expect(module.name).toBe('chamvi:github:acme');
        expect(module.app.appId).toBe('1');
    });

    it('a named module defaults its channel to its name', async () => {
        const harness = await setup([githubModule({ name: 'acme', env: envOf('GITHUB_ACME_') })]);

        expect(harness.container.resolveAll(AppToken.CHANNELS).map((channel) => channel.name)).toContain('acme');
    });

    it('channel.name wins over name', async () => {
        const harness = await setup([githubModule({
            name: 'acme',
            env: envOf('GITHUB_ACME_'),
            channel: { name: 'custom' },
        })]);
        const names = harness.container.resolveAll(AppToken.CHANNELS).map((channel) => channel.name);

        expect(names).toContain('custom');
        expect(names).not.toContain('acme');
    });

    it('the default reads GITHUB_APP_ID unchanged', async () => {
        const module = githubModule({ env: envOf('GITHUB_') });

        await setup([module]);

        expect(module.name).toBe('chamvi:github:github');
        expect(module.app.appId).toBe('1');
    });

    it('GITHUB_APP_ID set with no private key anywhere fails naming GITHUB_APP_PRIVATE_KEY', async () => {
        await expect(setup([githubModule({ env: { GITHUB_APP_ID: '1', GITHUB_WEBHOOK_SECRET: 'a' } })]))
            .rejects.toThrow(/GITHUB_APP_PRIVATE_KEY/);
    });

    it('nothing set starts idle and webhooks answer 503', async () => {
        const logger = createRecordingLogger();
        const port = await freePort();
        const harness = await createModuleHarness({
            env: {
                TOKENS,
                HOST: '127.0.0.1',
                PORT: String(port),
            },
            keyring,
            agents: [agentNamed('triage', [github.on('issues.opened')])],
            modules: [
                configModule({ logger }),
                storeModule(),
                staticTokensModule(),
                engineModule(),
                httpModule({
                    metrics: false,
                    rateLimit: false,
                    openapi: false,
                }),
                githubModule({ env: {} }),
            ],
        });

        harnesses.push(harness);

        expect(harness.reported).toEqual([]);
        expect(logger.entries.some((entry) => entry.level === 'warn' && String(entry.msg).includes('not configured'))).toBe(true);
        expect(connectionsOf(harness)[0]).toMatchObject({
            name: GITHUB_CONNECTION_TYPE,
            editable: true,
            deletable: false,
        });
        expect(connectionsOf(harness)[0]!.resolved.state).toBe('not_configured');

        const response = await fetch(`http://127.0.0.1:${port}/channels/github`, {
            method: 'POST',
            headers: {
                'content-type': 'application/json',
                'x-github-event': 'issues',
                'x-github-delivery': 'd-1',
                'x-hub-signature-256': 'sha256=00',
            },
            body: '{}',
        });

        expect(response.status).toBe(503);
    });

    it('.app before configuration throws ConnectionNotConfiguredError on use, not on access', async () => {
        const module = githubModule({ env: {} });
        const { app } = module;

        expect(() => app.appId).toThrow(ConnectionNotConfiguredError);
        expect(() => app.verifySignature(new Uint8Array(), null)).toThrow(ConnectionNotConfiguredError);
        await expect(app.botLogin()).rejects.toBeInstanceOf(ConnectionNotConfiguredError);
    });

    it('a stored connection configures the module and carries its revision', async () => {
        const store = storeOf();
        const configs = createConnectionConfigStore({
            connectionService: store.connectionService,
            lockService: createTestEngine({ agents: [] }).lockService,
            keyring: () => keyring,
        });

        await configs.create('github', GITHUB_CONNECTION_TYPE, {
            settings: { appId: '7' },
            secrets: { set: { privateKey: fake.privateKey, webhookSecret: 'stored' } },
        });

        const module = githubModule({ env: {} });
        const harness = await setup([module], { store });
        const [connection] = connectionsOf(harness);
        const row = await store.connectionService.findOne('github');

        expect(module.app.appId).toBe('7');
        expect(connection).toMatchObject({
            name: 'github',
            editable: true,
            deletable: false,
            loadedRevision: (await configs.read('github'))!.revision,
            loadedGeneration: row!.id,
        });
        expect(connection!.resolved.sources.appId).toEqual({ kind: 'store' });
    });

    it('a stored connection with a refused value stays idle and is listed incomplete', async () => {
        const store = storeOf();
        const configs = createConnectionConfigStore({
            connectionService: store.connectionService,
            lockService: createTestEngine({ agents: [] }).lockService,
            keyring: () => keyring,
        });

        await configs.create('github', GITHUB_CONNECTION_TYPE, {
            settings: { appId: '7' },
            secrets: { set: { privateKey: 'not-a-key', webhookSecret: 'stored' } },
        });

        const logger = createRecordingLogger();
        const module = githubModule({ env: {} });
        const harness = await setup([module], { store, logger });

        expect(() => module.app.appId).toThrow(ConnectionNotConfiguredError);
        expect(connectionsOf(harness)[0]!.resolved.state).toBe('incomplete');
        expect(logger.lines.join('\n')).not.toContain('not-a-key');
    });

    it('an unreadable stored row starts the app with the module idle, listed failed', async () => {
        const store = storeOf();

        // sealed under a key the app's keyring does not hold
        await createConnectionConfigStore({
            connectionService: store.connectionService,
            lockService: createTestEngine({ agents: [] }).lockService,
            keyring: () => createKeyring([{ id: 'k1', key: randomBytes(32) }]),
        }).create('github', GITHUB_CONNECTION_TYPE, {
            settings: { appId: '7' },
            secrets: { set: { privateKey: fake.privateKey, webhookSecret: 'stored-webhook-secret' } },
        });

        const logger = createRecordingLogger();
        const module = githubModule({ env: {} });
        const harness = await setup([module], { store, logger });

        expect(() => module.app.appId).toThrow(ConnectionNotConfiguredError);
        expect(connectionsOf(harness)[0]!.resolved).toMatchObject({
            state: 'failed',
            reason: expect.stringContaining('decryption_failed'),
        });
        expect(logger.lines.join('\n')).not.toContain('stored-webhook-secret');
    });

    it('a complete environment shadows an unreadable stored row', async () => {
        const store = storeOf();

        await createConnectionConfigStore({
            connectionService: store.connectionService,
            lockService: createTestEngine({ agents: [] }).lockService,
            keyring: () => createKeyring([{ id: 'k1', key: randomBytes(32) }]),
        }).create('github', GITHUB_CONNECTION_TYPE, {
            settings: { appId: '7' },
            secrets: { set: { privateKey: fake.privateKey, webhookSecret: 'stored' } },
        });

        const module = githubModule({ env: envOf('GITHUB_') });
        const harness = await setup([module], { store });

        expect(module.app.appId).toBe('1');
        expect(connectionsOf(harness)[0]!.resolved.state).toBe('configured');
    });

    it('a refused stored optional value is dropped: required stored values stay and the App starts', async () => {
        const store = storeOf();
        const configs = createConnectionConfigStore({
            connectionService: store.connectionService,
            lockService: createTestEngine({ agents: [] }).lockService,
            keyring: () => keyring,
        });

        await configs.create('github', GITHUB_CONNECTION_TYPE, {
            settings: { appId: '7', slug: 'Not A Slug' },
            secrets: { set: { privateKey: fake.privateKey, webhookSecret: 'stored' } },
        });

        const logger = createRecordingLogger();
        const module = githubModule({ env: { GITHUB_API_URL: 'https://ghe.example.com/api/v3' } });
        const harness = await setup([module], { store, logger });
        const { resolved } = connectionsOf(harness)[0]!;

        expect(module.app.appId).toBe('7');
        expect(resolved.state).toBe('incomplete');
        expect(resolved.missing).toEqual([]);
        expect(resolved.values.slug).toBeUndefined();
        expect(resolved.sources.slug).toEqual({ kind: 'unset' });
        expect(logger.lines.join('\n')).not.toContain('Not A Slug');
    });

    it('a refused stored required value with env set stays idle, listing only it as missing', async () => {
        const store = storeOf();
        const configs = createConnectionConfigStore({
            connectionService: store.connectionService,
            lockService: createTestEngine({ agents: [] }).lockService,
            keyring: () => keyring,
        });

        await configs.create('github', GITHUB_CONNECTION_TYPE, {
            settings: { appId: '7' },
            secrets: { set: { privateKey: 'not-a-key', webhookSecret: 'stored' } },
        });

        const module = githubModule({ env: { GITHUB_API_URL: 'https://ghe.example.com/api/v3' } });
        const harness = await setup([module], { store });
        const { resolved } = connectionsOf(harness)[0]!;

        expect(() => module.app.appId).toThrow(ConnectionNotConfiguredError);
        expect(resolved.state).toBe('incomplete');
        expect(resolved.missing).toEqual(['privateKey']);
        expect(resolved.values.appId).toBe('7');
    });

    it('several refused stored values are all dropped', async () => {
        const store = storeOf();
        const configs = createConnectionConfigStore({
            connectionService: store.connectionService,
            lockService: createTestEngine({ agents: [] }).lockService,
            keyring: () => keyring,
        });

        await configs.create('github', GITHUB_CONNECTION_TYPE, {
            settings: {
                appId: '7',
                slug: 'Not A Slug',
                baseUrl: 'https://ghe.example.com?tenant=1',
            },
            secrets: { set: { privateKey: fake.privateKey, webhookSecret: 'stored' } },
        });

        const module = githubModule({ env: {} });
        const harness = await setup([module], { store });

        expect(module.app.appId).toBe('7');
        expect(connectionsOf(harness)[0]!.resolved.missing).toEqual([]);
    });

    it('a refused value that did not come from the store fails the start, even with a stored row', async () => {
        const store = storeOf();
        const configs = createConnectionConfigStore({
            connectionService: store.connectionService,
            lockService: createTestEngine({ agents: [] }).lockService,
            keyring: () => keyring,
        });

        await configs.create('github', GITHUB_CONNECTION_TYPE, {
            settings: { appId: '7' },
            secrets: { set: { privateKey: fake.privateKey, webhookSecret: 'stored' } },
        });

        await expect(setup([githubModule({ slug: 'Not A Slug', env: {} })], { store })).rejects.toThrow(InvalidAgentDefinitionError);
    });

    it('a code value refused after a stored one is dropped fails the start instead of idling', async () => {
        const store = storeOf();
        const configs = createConnectionConfigStore({
            connectionService: store.connectionService,
            lockService: createTestEngine({ agents: [] }).lockService,
            keyring: () => keyring,
        });

        await configs.create('github', GITHUB_CONNECTION_TYPE, {
            settings: { appId: '7', slug: 'Not A Slug' },
            secrets: { set: { privateKey: fake.privateKey, webhookSecret: 'stored' } },
        });

        const error = await setup([githubModule({ baseUrl: 'http://plain.example', env: {} })], { store }).catch((e: unknown) => e);

        expect(error).toBeInstanceOf(InvalidAgentDefinitionError);
        expect((error as Error).message).toMatch(/^baseUrl must /);
    });

    it('a refusal that names no field fails the start, though another field is stored', () => {
        const load = (values: Record<string, string>) => loadGithubConnection({
            name: GITHUB_CONNECTION_TYPE,
            definition: githubConnectionDefinition(),
            env: { GITHUB_APP_ID: '1' },
            logger: createRecordingLogger(),
            row: {
                name: GITHUB_CONNECTION_TYPE,
                values,
                revision: 1,
                id: 'row-1',
            },
            // a code option createGithubApp refuses without naming a connection field
            options: { proposals: { repos: [] } as never },
        });

        expect(() => load({ privateKey: fake.privateKey, webhookSecret: 'stored' })).toThrow(/^proposals\.repos /);
        expect(() => load({
            privateKey: fake.privateKey,
            webhookSecret: 'stored',
            slug: 'acme',
        })).toThrow(/^proposals\.repos /);
    });

    it('an unreadable stored row of another name does not fail the module', async () => {
        const store = storeOf();
        const configs = createConnectionConfigStore({
            connectionService: store.connectionService,
            lockService: createTestEngine({ agents: [] }).lockService,
            keyring: () => createKeyring([{ id: 'k1', key: randomBytes(32) }]),
        });

        await configs.create('github-old', GITHUB_CONNECTION_TYPE, {
            settings: { appId: '9' },
            secrets: { set: { privateKey: fake.privateKey, webhookSecret: 'old' } },
        });
        await createConnectionConfigStore({
            connectionService: store.connectionService,
            lockService: createTestEngine({ agents: [] }).lockService,
            keyring: () => keyring,
        }).create('github-acme', GITHUB_CONNECTION_TYPE, {
            settings: { appId: '7' },
            secrets: { set: { privateKey: fake.privateKey, webhookSecret: 'stored' } },
        });

        const fromEnv = githubModule({ env: envOf('GITHUB_') });
        const fromStore = githubModule({
            name: 'github-acme',
            agents: ['acme'],
            env: {},
        });

        await setup([fromEnv, fromStore], { store, agents: [agentNamed('acme')] });

        expect(fromEnv.app.appId).toBe('1');
        expect(fromStore.app.appId).toBe('7');
    });

    it('a refused value from a variable file fails naming the variable, never the value', async () => {
        const file = path.join(mkdtempSync(path.join(tmpdir(), 'chamvi-github-')), 'slug');

        writeFileSync(file, 'Secret Slug');

        const error = await setup([githubModule({ env: { ...envOf('GITHUB_'), GITHUB_APP_SLUG_FILE: file } })]).catch((e: unknown) => e);

        expect(error).toBeInstanceOf(InvalidAgentDefinitionError);
        expect((error as Error).message).toContain('GITHUB_APP_SLUG');
        expect((error as Error).message).not.toContain('Secret Slug');
    });

    it('a named instance takes deliveries under its own webhook secret and refuses the default\'s', async () => {
        const { port } = await serve([
            githubModule({ env: { ...envOf('GITHUB_'), GITHUB_WEBHOOK_SECRET: 'default-secret' } }),
            githubModule({
                name: 'acme',
                agents: ['triager'],
                env: {
                    ...envOf('GITHUB_ACME_'),
                    GITHUB_ACME_WEBHOOK_SECRET: 'acme-secret',
                    GITHUB_ACME_APP_SLUG: 'acme',
                },
            }),
        ], [agentNamed('triager')]);

        expect((await deliver(port, 'acme', 'acme-secret', 'd-acme')).status).toBe(202);
        expect((await deliver(port, 'acme', 'default-secret', 'd-other')).status).toBe(401);
    });

    it('a run carrying another App\'s delivery uses its own App\'s installation', async () => {
        const fallbackFake = createFakeGithub({ appId: '1', clock });
        const acmeFake = createFakeGithub({ appId: '2', clock });

        acmeFake.installations.set('octo/demo', 77);
        acmeFake.issues.set('octo/demo#7', {
            number: 7,
            title: 'Hello',
            state: 'open',
        });

        const triager = defineModelAgent({
            name: 'triager',
            instructions: 'triage',
            model: mockModel([
                {
                    parts: [{
                        type: 'tool-call',
                        toolName: 'github_get_issue',
                        input: { repo: 'octo/demo', number: 7 },
                    }],
                },
                { parts: [{ type: 'text', text: 'done' }] },
            ]),
            tools: (ctx) => injectGithubContext(ctx).readTools(),
        });
        const { harness } = await serve([
            githubModule({
                env: {},
                appId: '1',
                privateKey: fallbackFake.privateKey,
                webhookSecret: 'fallback-secret',
                slug: 'fallback',
                clock,
                fetch: fallbackFake.fetch,
            }),
            githubModule({
                name: 'acme',
                agents: ['triager'],
                env: {
                    GITHUB_ACME_APP_ID: '2',
                    GITHUB_ACME_APP_PRIVATE_KEY: acmeFake.privateKey,
                    GITHUB_ACME_WEBHOOK_SECRET: 'acme-secret',
                },
                clock,
                fetch: acmeFake.fetch,
            }),
        ], [triager]);
        const engine = harness.container.resolve(AppToken.ENGINE);

        // a subscription is refused at startup: only a dispatch can name the fallback's channel for this agent
        await engine.dispatch({
            agent: 'triager',
            trigger: 'github',
            channel: 'github',
            payload: { installationId: 1, payload: { repository: { full_name: 'octo/demo' } } },
        });
        await engine.idle();

        const exchanges = (requests: { path: string }[]) => requests.map((r) => r.path).filter((p) => p.endsWith('/access_tokens'));

        expect(exchanges(acmeFake.requests)).toEqual(['/app/installations/77/access_tokens']);
        expect(exchanges(fallbackFake.requests)).toEqual([]);
    });

    it('app option: listed, not editable', async () => {
        const app = createGithubApp({
            appId: '9',
            privateKey: fake.privateKey,
            webhookSecret: 'a',
            clock,
            fetch: fake.fetch,
        });
        const harness = await setup([githubModule({ app, env: {} })]);
        const [connection] = connectionsOf(harness);

        expect(connection).toMatchObject({
            name: 'github',
            editable: false,
            deletable: false,
        });
        expect(connection!.resolved.state).toBe('configured');
        expect(connection!.resolved.values.privateKey).toBeUndefined();
    });

    it('only the fallback contributes git credentials unless credentials is set', async () => {
        const harness = await setup([
            githubModule({ env: envOf('GITHUB_') }),
            githubModule({
                name: 'acme',
                agents: ['triager'],
                env: envOf('GITHUB_ACME_'),
            }),
        ]);

        expect(harness.container.resolveAll(AppToken.GIT_CREDENTIALS)).toHaveLength(1);

        const optedIn = await setup([
            githubModule({ env: envOf('GITHUB_'), credentials: false }),
            githubModule({
                name: 'acme',
                agents: ['triager'],
                env: envOf('GITHUB_ACME_'),
                credentials: {},
            }),
        ]);

        expect(optedIn.container.resolveAll(AppToken.GIT_CREDENTIALS)).toHaveLength(1);
    });

    it('the git credentials of an unconfigured module answer nothing', async () => {
        const harness = await setup([githubModule({ env: {} })]);
        const [source] = harness.container.resolveAll(AppToken.GIT_CREDENTIALS);

        await expect(source!.get({
            url: 'https://github.com/octo/demo.git',
            host: 'github.com',
            path: 'octo/demo',
            access: 'read',
            runId: 'r1',
        })).resolves.toBeUndefined();
    });

    it('migrate mode reads nothing and contributes nothing', async () => {
        // only the context is read: a partial env must not fail a migration
        const container = { resolve: () => ({ mode: 'migrate' }) } as unknown as IContainer;

        await expect(githubModule({ env: { GITHUB_APP_ID: '1' } }).setup(container)).resolves.toBeUndefined();
    });

    it('a store without connections stays env-only and not editable', async () => {
        const store = storeOf({ connections: false });
        const module = githubModule({ env: envOf('GITHUB_') });
        const harness = await setup([module], { store });

        expect(connectionsOf(harness)[0]).toMatchObject({ name: 'github', editable: false });
        expect(module.app.appId).toBe('1');
    });

    it('lists one connection type for several modules', async () => {
        const harness = await setup([
            githubModule({ env: envOf('GITHUB_') }),
            githubModule({
                name: 'acme',
                agents: ['triager'],
                env: envOf('GITHUB_ACME_'),
            }),
        ]);
        const providers = harness.container.resolveAll(AppToken.CONNECTION_TYPES).filter(({ definition }) => definition.type === 'github');

        expect(providers).toHaveLength(1);
        expect(providers[0]!.definition.multiple).toBe(false);
        expect(connectionsOf(harness).map((connection) => connection.name)).toEqual(['github', 'acme']);
    });
});

describe('the API URL of a GitHub App (#239)', () => {
    const GHE = 'https://ghe.example.com/api/v3';

    async function seeded(baseUrl: string): Promise<TestStore> {
        const store = storeOf();

        await createConnectionConfigStore({
            connectionService: store.connectionService,
            lockService: createTestEngine({ agents: [] }).lockService,
            keyring: () => keyring,
        }).create('github', GITHUB_CONNECTION_TYPE, {
            settings: { appId: '1', baseUrl },
            secrets: { set: { privateKey: fake.privateKey, webhookSecret: 'stored' } },
        });

        return store;
    }

    /** One start with the default switch and the guard of `privateHosts`, the module's requests recorded by URL. */
    async function start(baseUrl: string, env: Record<string, string>, privateHosts: string[] = [], appEnv: Record<string, string> = {}) {
        const urls: string[] = [];
        const guard = createLookupGuard(privateHosts);
        const module = githubModule({
            env,
            clock,
            fetch: async (input, init) => {
                urls.push(String(input));

                return fake.fetch(String(input).replace(GHE, 'https://api.github.com'), init);
            },
        });
        const harness = await setup([
            {
                name: 'test:guard',
                setup: async (container) => {
                    container.register(AppToken.DESTINATION_GUARD, { useValue: guard });
                },
            },
            module,
        ], { store: await seeded(baseUrl), env: appEnv });

        return {
            guard,
            module,
            urls,
            resolved: connectionsOf(harness)[0]!.resolved,
        };
    }

    it('guards the fetch of an App whose baseUrl came from the store, and not one from GITHUB_API_URL', async () => {
        const stored = await start(GHE, {}, ['ghe.example.com']);

        // what every repository tool asks first
        await expect(stored.module.app.repositoryInstallation({ owner: 'octo', repo: 'demo' }))
            .rejects.toMatchObject({ code: 'destination_refused', reason: 'private' });
        await expect(stored.module.app.botLogin()).rejects.toThrow('The destination is not a public address.');
        expect(stored.urls).toEqual([]);

        const fromEnv = await start('https://other.example.com', { GITHUB_API_URL: GHE }, ['ghe.example.com']);

        await expect(fromEnv.module.app.botLogin()).resolves.toBe('chamvi-test[bot]');
        expect(fromEnv.urls).toEqual([`${GHE}/app`]);
        expect(fromEnv.guard.hosts).toEqual([]);
    });

    it('connects the App and its connection test to the checked address over the global fetch', async () => {
        const names: string[] = [];
        // no certificate: the handshake ends after the server saw which name the client asked for
        const server = createServer({
            SNICallback: (name, callback) => {
                names.push(name);
                callback(new Error('no certificate'));
            },
        });

        server.on('tlsClientError', () => undefined);
        await new Promise<void>((resolve) => {
            server.listen(0, '127.0.0.1', resolve);
        });

        const destinationGuard = {
            assertHost: async () => ['127.0.0.1'],
            assertUrl: async () => ['127.0.0.1'],
        };
        const values = {
            appId: '1',
            privateKey: fake.privateKey,
            webhookSecret: ['stored'],
            // a name nothing resolves: only a connection to the guard's address arrives
            baseUrl: `https://ghe.example.test:${(server.address() as AddressInfo).port}/api/v3`,
        };
        const definition = githubConnectionDefinition({ destinationGuard });
        const { app } = loadGithubConnection({
            name: GITHUB_CONNECTION_TYPE,
            definition,
            env: {},
            logger: createRecordingLogger(),
            row: {
                name: GITHUB_CONNECTION_TYPE,
                values,
                revision: 1,
                id: 'row-1',
            },
            options: {},
            destinationGuard,
        });

        try {
            await expect(app!.botLogin()).rejects.toThrow();
            expect(names).toEqual(['ghe.example.test']);

            await expect(definition.test!(values, new AbortController().signal, { stored: ['baseUrl'] })).rejects.toThrow();
            expect(names).toEqual(['ghe.example.test', 'ghe.example.test']);
        } finally {
            server.close();
        }
    });

    it.each([
        ['every value stored', {}, {}],
        ['the rest from a complete env', envOf('GITHUB_'), {}],
        ['every value stored, private destinations allowed', {}, ALLOW_PRIVATE_ENV],
        ['the rest from a complete env, private destinations allowed', envOf('GITHUB_'), ALLOW_PRIVATE_ENV],
    ])('leaves a connection with a stored http: baseUrl idle and incomplete with the cleartext sentence (%s)', async (_, env, appEnv) => {
        const {
            module, 
            resolved, 
            urls, 
        } = await start('http://ghe.example.com/api/v3', env, [], appEnv);

        expect(resolved).toMatchObject({
            state: 'incomplete',
            reason: 'baseUrl: A connection saved in the dashboard must use an encrypted transport.',
        });
        expect(() => module.app.appId).toThrow(ConnectionNotConfiguredError);
        expect(urls).toEqual([]);
    });
});
