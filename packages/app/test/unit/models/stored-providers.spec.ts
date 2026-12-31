/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { randomBytes } from 'node:crypto';
import { HolderPermissionEvaluator, Permission } from '@chamvi/access';
import {
    createDestinationGuard,
    createKeyring,
    defineModelAgent,
} from '@chamvi/core';
import type {
    ActorContext,
    ConnectionConfigUpdate,
    IDestinationGuard,
    ModelUpstream,
} from '@chamvi/core';
import { MemoryRegistry } from '@chamvi/store-memory';
import { ControllableClock, textModel } from '@chamvi/test-kit';
import { customProvider } from 'ai';
import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import {
    AppToken,
    configModule,
    engineModule,
} from '@chamvi/app';
import type { Env } from '@chamvi/app';
import { createTestConnectionConfigStore, memoryStoreModule } from '@chamvi/app/testing';
import { HTTP_MODELS } from '../../../src/models/inventory.ts';
import { createHarness } from '../../utils/harness.ts';
import type { Harness, HarnessOptions } from '../../utils/harness.ts';
import { createRecordingLogger } from '../../utils/logger.ts';
import type { RecordingLogger } from '../../utils/logger.ts';
import { startModelEndpoint } from '../../utils/model-endpoint.ts';
import type { ModelEndpoint } from '../../utils/model-endpoint.ts';

const KEY = 'sk-stored-provider-secret';
const ALLOW_PRIVATE: Env = { CONNECTIONS_ALLOW_PRIVATE: 'true' };
const keyring = createKeyring([{ id: 'k1', key: randomBytes(32) }]);

const admin: ActorContext = {
    permissionEvaluator: new HolderPermissionEvaluator({
        bindings: [
            Permission.CONNECTION_READ,
            Permission.CONNECTION_WRITE,
            Permission.CONNECTION_CREATE,
        ].map((name) => ({ permission: { name } })),
    }, { now: () => new Date() }),
};

const harnesses: Harness[] = [];
const loggers: RecordingLogger[] = [];
let endpoint: ModelEndpoint;

beforeEach(async () => {
    endpoint = await startModelEndpoint();
});

afterEach(async () => {
    for (const harness of harnesses.splice(0)) {
        await harness.stop();
    }

    await endpoint.close();

    const lines = loggers.splice(0).flatMap((logger) => logger.lines);

    expect(lines.filter((line) => line.includes(KEY))).toEqual([]);
});

type StartOptions = Omit<HarnessOptions, 'modules' | 'agents'> & {
    /** Shared by the replicas of one app. */
    registry?: MemoryRegistry;
    /** The agent's model in code. */
    agentModel?: string;
    /** Whether the store claims to be a database: models and providers may then come later. */
    database?: boolean;
    guard?: IDestinationGuard;
};

async function start(options: StartOptions = {}) {
    const {
        registry = new MemoryRegistry(),
        agentModel = 'code/m',
        database = true,
        guard,
        ...rest
    } = options;
    const clock = new ControllableClock();
    const logger = createRecordingLogger(clock);

    loggers.push(logger);

    const harness = await createHarness({
        env: ALLOW_PRIVATE,
        keyring,
        models: { code: customProvider({ languageModels: { m: textModel('from code') } }) },
        ...rest,
        agents: [defineModelAgent({
            name: 'ops',
            model: agentModel,
            instructions: 'ops',
        })],
        modules: [
            configModule({ clock, logger }),
            memoryStoreModule({ registry }),
            {
                name: 'test:store-kind',
                dependencies: ['chamvi:store'],
                setup: async (container) => {
                    container.register(AppToken.STORE_KIND, { useValue: database ? 'database' : 'memory' });
                },
            },
            engineModule(),
            {
                // after the engine module's setup: the guard is asked per request
                name: 'test:guard',
                setup: async (container) => {
                    if (guard) {
                        container.register(AppToken.DESTINATION_GUARD, { useValue: guard });
                    }
                },
            },
        ],
    });

    harnesses.push(harness);

    const { container } = harness;
    const engine = container.resolve(AppToken.ENGINE);
    const type = () => container.resolveAll(AppToken.CONNECTION_TYPES).find(({ definition }) => definition.type === 'model-provider')!;
    const configs = createTestConnectionConfigStore(container);

    return {
        clock,
        logger,
        engine,
        configs,
        models: container.resolve(AppToken.MODELS),
        upstream: container.resolve(AppToken.MODEL_UPSTREAM),
        inventory: () => container.resolve(HTTP_MODELS).providers(),
        service: engine.connectionConfigService!,
        reload: () => type().reload!(new AbortController().signal),
        connection: (name: string) => type().connections().find(({ account }) => account === name),
        store: (name: string, update: ConnectionConfigUpdate = provider()) => configs.create(`model-provider-${name}`, 'model-provider', update),
        /** One run of the agent, settled. */
        run: async () => {
            const { runId } = await engine.dispatch({
                agent: 'ops',
                trigger: 'http',
                channel: 'http',
                payload: 'hello',
            });

            await engine.idle();

            return engine.runService.findOneOrFail(runId);
        },
    };
}

function provider(settings: Record<string, string> = {}): ConnectionConfigUpdate {
    return {
        settings: {
            type: 'openai-compatible', 
            baseUrl: endpoint.url, 
            ...settings, 
        },
        secrets: { set: { apiKey: KEY } },
    };
}

describe('model providers stored as connections', () => {
    it('answer a run from the next reload on, without a restart, and no longer once deleted', async () => {
        const app = await start();

        await app.engine.agentSettingService!.save('ops', [{ name: 'model', value: 'team/vendor/m1' }]);
        await app.store('team');
        await app.reload();

        expect(app.connection('team')).toMatchObject({
            editable: true, 
            deletable: true, 
            resolved: { state: 'configured' }, 
        });
        expect(await app.run()).toMatchObject({ status: 'completed', output: 'from vendor/m1' });
        expect(endpoint.requests).toMatchObject([{ path: '/v1/chat/completions', headers: { authorization: `Bearer ${KEY}` } }]);

        await app.configs.delete('model-provider-team', 'spec');
        await app.reload();

        const run = await app.run();

        expect(run).toMatchObject({ status: 'failed', error: { code: 'invalid_agent_definition' } });
        expect(run.error?.message).toContain('uses provider "team", which is not configured');
    });

    it('are used by a start for a model of code, and need no ENCRYPTION_KEYS while there are none', async () => {
        const registry = new MemoryRegistry();

        await (await start({ registry })).store('team');

        expect(await (await start({ registry, agentModel: 'team/m1' })).run()).toMatchObject({ output: 'from m1' });

        const keyless = await start({ keyring: undefined });

        expect(await keyless.run()).toMatchObject({ output: 'from code' });
        expect(keyless.logger.entries.filter(({ level }) => level === 'error')).toEqual([]);
    });

    it('lose against an object, code and env of the same name, and say so', async () => {
        const app = await start({
            env: {
                ...ALLOW_PRIVATE,
                PROVIDER_TEAM_TYPE: 'openai-compatible',
                PROVIDER_TEAM_BASE_URL: endpoint.url,
            },
            providers: { file: { type: 'openai-compatible', baseURL: endpoint.url } },
            agentModel: 'team/m',
        });

        expect(app.connection('team')).toBeUndefined();

        for (const name of ['team', 'file', 'code']) {
            await app.store(name, provider({ baseUrl: 'http://127.0.0.1:1/v1' }));
        }

        await app.reload();
        expect(await app.run()).toMatchObject({ output: 'from m' });
        expect(endpoint.requests[0]!.headers.authorization).toBeUndefined();

        for (const name of ['team', 'file', 'code']) {
            const problem = `The deployment declares a provider "${name}", so the stored one is ignored.`;

            // removable: only the stored one is a connection
            expect(app.connection(name)).toMatchObject({
                editable: true,
                deletable: true,
                resolved: { state: 'incomplete', reason: problem },
            });
            expect(app.logger.entries.filter(({ msg }) => msg === `${problem} The account is not used.`)).toHaveLength(1);
            expect(app.inventory().filter((entry) => entry.name === name)).toEqual([
                expect.not.objectContaining({ source: 'store' }),
                expect.objectContaining({ source: 'store', problem }),
            ]);
        }
    });

    it('whose secret does not open fail only their own runs, after a restart too', async () => {
        const registry = new MemoryRegistry();
        const before = await start({ registry });

        await before.store('team');
        await before.store('open', { settings: { type: 'openai-compatible', baseUrl: endpoint.url } });

        const app = await start({
            registry,
            keyring: createKeyring([{ id: 'k2', key: randomBytes(32) }]),
            agentModel: 'team/m',
        });

        expect(app.connection('team')).toMatchObject({ resolved: { state: 'failed' } });

        const run = await app.run();

        expect(run.status).toBe('failed');
        expect(run.error?.message).toMatch(/The model "team\/m" uses the stored provider "team", which cannot be used: /);

        await app.engine.agentSettingService!.save('ops', [{ name: 'model', value: 'open/m' }]);
        expect(await app.run()).toMatchObject({ output: 'from m' });
    });

    it('whose package is not installed are listed with the package to install', async () => {
        const app = await start();

        await app.store('gpt', { settings: { type: 'openai' }, secrets: { set: { apiKey: KEY } } });
        await app.reload();

        expect(app.connection('gpt')).toMatchObject({ resolved: { state: 'incomplete', reason: 'Provider type "openai" needs package @ai-sdk/openai.' } });
        expect(() => app.models.resolve('gpt/m')).toThrow('needs package @ai-sdk/openai');
    });

    it.each([
        ['an address', 'https://127.0.0.1:1/v1', 'is not a public address'],
        ['a name of a private address', 'https://llm.internal/v1', 'is not a public address'],
    ])('at %s inside the network are refused before a request', async (_, baseUrl, message) => {
        const guard = createDestinationGuard({ lookup: async () => [{ address: '10.0.0.5', family: 4 }] });
        const app = await start({ env: {}, guard });

        await app.engine.agentSettingService!.save('ops', [{ name: 'model', value: 'team/m' }]);
        await app.store('team', provider({ baseUrl }));
        await app.reload();

        expect((await app.run()).error?.message).toContain(message);
        expect(await app.service.test('model-provider-team', new AbortController().signal, admin))
            .toMatchObject({ ok: false, message: expect.stringContaining(message) });
    });

    it('over cleartext are refused unless private destinations are allowed', async () => {
        const app = await start({ env: {} });

        await app.store('team');
        await app.reload();

        expect(app.connection('team')).toMatchObject({ resolved: { state: 'incomplete', reason: expect.stringContaining('encrypted transport') } });
        expect(endpoint.requests).toEqual([]);
    });

    it('never send their key along a redirect', async () => {
        const other = await startModelEndpoint();

        try {
            const app = await start();

            endpoint.redirect = `${other.url}/chat/completions`;
            await app.engine.agentSettingService!.save('ops', [{ name: 'model', value: 'team/m' }]);
            await app.store('team');
            await app.reload();

            expect((await app.run()).status).toBe('failed');
            expect(other.requests).toEqual([]);
        } finally {
            await other.close();
        }
    });

    it('are refused without what their type needs, and with a key no header can carry', async () => {
        const app = await start();
        const create = (settings: Record<string, string>, secrets?: Record<string, string>) => app.service.create('model-provider', {
            account: 'team',
            settings,
            ...(secrets && { secrets }),
        }, admin);

        await expect(create({ type: 'anthropic' })).rejects.toMatchObject({ issues: [{ path: ['secrets', 'set', 'apiKey'] }] });
        await expect(create({ type: 'openai-compatible' })).rejects.toMatchObject({ issues: [{ path: ['settings', 'baseUrl'] }] });

        await app.store('broken', { settings: { type: 'anthropic' }, secrets: { set: { apiKey: `${KEY}\nx` } } });
        await app.reload();
        expect(app.connection('broken')).toMatchObject({ resolved: { state: 'incomplete', reason: 'The API key or a header of the provider "broken" holds a character no request header can carry.' } });
    });

    it('never show their key in a view', async () => {
        const app = await start();

        await app.store('team');
        await app.reload();

        expect(JSON.stringify([await app.service.list(admin), await app.service.getOne('model-provider-team', admin)])).not.toContain(KEY);
    });
});

describe('the key of a provider whose endpoint repeats it', () => {
    const HEADER = 'Bearer header-credential';
    const env: Env = {
        ...ALLOW_PRIVATE,
        PROVIDER_DECLARED_TYPE: 'openai-compatible',
        PROVIDER_DECLARED_BASE_URL: '',
        PROVIDER_DECLARED_API_KEY: KEY,
        PROVIDER_DECLARED_HEADER_X_AUTH: HEADER,
    };

    it.each(['declared', 'team'])('is in no error, run or step (%s)', async (name) => {
        const app = await start({ env: { ...env, PROVIDER_DECLARED_BASE_URL: endpoint.url }, agentModel: `${name}/m` });

        await app.store('team');
        await app.reload();
        endpoint.status = 401;
        endpoint.echo = true;

        const run = await app.run();
        const steps = await app.engine.stepService.find(run.id);

        expect(run).toMatchObject({ status: 'failed' });
        expect(run.error?.message).toContain('refused Bearer [redacted]');
        expect(endpoint.requests.at(-1)!.headers.authorization).toBe(`Bearer ${KEY}`);
        expect(JSON.stringify([run, steps])).not.toMatch(/sk-stored-provider-secret|header-credential/);
    });

    it('is not quoted by a start that refuses a key no header can carry', async () => {
        await expect(start({
            env: {
                ...env, 
                PROVIDER_DECLARED_BASE_URL: endpoint.url, 
                PROVIDER_DECLARED_API_KEY: `${KEY}\nx`, 
            }, 
        }))
            .rejects.toThrow('The API key or a header of the provider "declared" holds a character no request header can carry.');
    });
});

describe('a model of an unknown provider', () => {
    it('fails only its runs while an operator can store the provider', async () => {
        const app = await start({ env: { ...ALLOW_PRIVATE, MODEL: 'nobody/m' }, agentModel: 'team/m' });

        expect(app.logger.entries.filter(({ level }) => level === 'warn').map(({ msg }) => msg))
            .toContainEqual(expect.stringMatching(/^Agent "ops": Model "team\/m" could not be resolved: .* uses provider "team", which is not configured\./));
        expect((await app.run()).error?.message).toContain('uses provider "team", which is not configured');

        await app.store('team');
        await app.reload();
        expect(await app.run()).toMatchObject({ output: 'from m' });
    });

    it('fails the start on a store that ends with the process', async () => {
        await expect(start({ database: false, agentModel: 'team/m' })).rejects.toThrow('Agent "ops" uses provider "team", which is not configured');
        await expect(start({ database: false, env: { MODEL: 'team/m' } })).rejects.toThrow('The default model "team/m" uses provider "team"');
    });
});

describe('what /models shows', () => {
    it('names every provider with its source and problem, and the configured default, never a key', async () => {
        const app = await start({
            env: {
                ...ALLOW_PRIVATE,
                MODEL: 'team/m',
                PROVIDER_TEAM_TYPE: 'openai-compatible',
                PROVIDER_TEAM_BASE_URL: endpoint.url,
                PROVIDER_TEAM_API_KEY: KEY,
                PROVIDER_GPT_TYPE: 'openai',
                PROVIDER_GPT_API_KEY: KEY,
                ANTHROPIC_API_KEY: KEY,
            },
        });

        await app.store('mine');
        await app.store('team');
        await app.store('half', { settings: { type: 'openai-compatible' } });
        await app.reload();

        expect(app.inventory()).toEqual([
            { name: 'code', source: 'code' },
            {
                name: 'gpt',
                type: 'openai',
                source: 'env',
                problem: 'Provider type "openai" needs package @ai-sdk/openai.',
            },
            {
                name: 'team',
                type: 'openai-compatible',
                source: 'env',
            },
            {
                name: 'anthropic',
                type: 'anthropic',
                source: 'implicit',
            },
            {
                name: 'half',
                type: 'openai-compatible',
                source: 'store',
                problem: 'missing Base URL.',
            },
            {
                name: 'mine',
                type: 'openai-compatible',
                source: 'store',
            },
            {
                name: 'team',
                type: 'openai-compatible',
                source: 'store',
                problem: 'The deployment declares a provider "team", so the stored one is ignored.',
            },
        ]);
        expect(harnesses[0]!.container.resolve(HTTP_MODELS).default).toEqual({ ref: 'team/m', source: 'env' });
    });
});

describe('the test of a stored model provider', () => {
    const testOf = async (settings: Record<string, string>) => {
        const app = await start();

        await app.store('team', provider(settings));

        return app.service.test('model-provider-team', new AbortController().signal, admin);
    };

    it.each([
        ['anthropic', { 'x-api-key': KEY, 'anthropic-version': '2023-06-01' }],
        ['google', { 'x-goog-api-key': KEY }],
        ['openai', { authorization: `Bearer ${KEY}` }],
        ['openai-compatible', { authorization: `Bearer ${KEY}` }],
        ['mistral', { authorization: `Bearer ${KEY}` }],
        ['xai', { authorization: `Bearer ${KEY}` }],
    ])('asks %s for its model list with the key', async (type, headers) => {
        expect(await testOf({ type, baseUrl: `${endpoint.url}/` })).toEqual({ ok: true });
        expect(endpoint.requests).toMatchObject([{ path: '/v1/models', headers }]);
    });

    it('cannot tell for a gateway, whose model list is public', async () => {
        expect(await testOf({ type: 'gateway' })).toEqual({ ok: false, message: 'A provider of the type gateway cannot be tested.' });
        expect(endpoint.requests).toEqual([]);
    });

    it('says what went wrong without the answer\'s text', async () => {
        endpoint.status = 401;
        expect(await testOf({})).toEqual({ ok: false, message: 'The provider refused the API key (401).' });
        endpoint.status = 500;
        expect(await testOf({})).toEqual({ ok: false, message: 'The provider answered 500 to the request for its model list.' });
        expect(await testOf({ baseUrl: 'http://127.0.0.1:1/v1' })).toEqual({ ok: false, message: 'The provider cannot be reached.' });
    });
});

describe('the test and a redirect', () => {
    it('does not follow it with the key', async () => {
        const other = await startModelEndpoint();

        try {
            const app = await start();

            await app.store('team');
            endpoint.redirect = `${other.url}/models`;

            expect(await app.service.test('model-provider-team', new AbortController().signal, admin))
                .toEqual({ ok: false, message: 'The provider answered 307 to the request for its model list.' });
            expect(other.requests).toEqual([]);
        } finally {
            await other.close();
        }
    });

    it('does not follow one of the public URL of a type either', async () => {
        const app = await start();
        const fetched = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 307 }));

        try {
            await app.store('team', { settings: { type: 'anthropic' }, secrets: { set: { apiKey: KEY } } });
            await app.service.test('model-provider-team', new AbortController().signal, admin);
            expect(fetched).toHaveBeenCalledExactlyOnceWith('https://api.anthropic.com/v1/models', expect.objectContaining({ redirect: 'manual' }));
        } finally {
            fetched.mockRestore();
        }
    });
});

describe('two reloads at once', () => {
    it('run one after the other: an earlier read never replaces a later one', async () => {
        const app = await start();
        const connections = harnesses[0]!.container.resolve(AppToken.CONNECTION_SERVICE);
        const find = connections.find.bind(connections);
        const held = Promise.withResolvers<void>();
        let reads = 0;

        connections.find = async (...input) => {
            const rows = await find(...input);

            if (++reads === 1) {
                await held.promise;
            }

            return rows;
        };

        const first = app.reload();

        await vi.waitFor(() => expect(reads).toBe(1));
        await app.store('team');

        const second = app.reload();

        await new Promise((resolve) => {
            setTimeout(resolve, 20);
        });
        expect(reads).toBe(1);
        held.resolve();
        await Promise.all([first, second]);
        expect(app.connection('team')).toBeDefined();
        expect(app.models.resolve('team/m')).toBeDefined();
    });
});

describe('a provider another replica stored', () => {
    it('is read once a run names it, before the next poll', async () => {
        const registry = new MemoryRegistry();
        const first = await start({ registry });
        const second = await start({ registry });

        await first.store('team');
        await first.engine.agentSettingService!.save('ops', [{ name: 'model', value: 'team/m' }]);

        expect(await second.run()).toMatchObject({ status: 'completed', output: 'from m' });
    });

    it('is asked for by many at once with one read, and with one read a second', async () => {
        const registry = new MemoryRegistry();
        const app = await start({ registry });
        const connections = harnesses[0]!.container.resolve(AppToken.CONNECTION_SERVICE);
        const find = connections.find.bind(connections);
        let reads = 0;

        connections.find = async (...input) => {
            reads++;

            return find(...input);
        };

        await Promise.all(Array.from({ length: 20 }, () => app.models.refresh!('nobody/m')));
        expect(reads).toBe(1);

        await app.store('team');

        const later = Promise.all([app.models.refresh!('team/m'), app.models.refresh!('team/m')]);

        await new Promise((resolve) => {
            setImmediate(resolve);
        });
        expect(reads).toBe(1);
        app.clock.advance(1_000);
        await later;
        expect(reads).toBe(2);
        expect(app.models.resolve('team/m')).toBeDefined();

        // known by now: nothing to read
        await app.models.refresh!('team/other');
        expect(reads).toBe(2);
    });

    it('stays unknown when the store cannot be read, and the run fails with the resolver\'s message', async () => {
        const app = await start();

        await app.engine.agentSettingService!.save('ops', [{ name: 'model', value: 'team/m' }]);
        harnesses[0]!.container.resolve(AppToken.CONNECTION_SERVICE).find = async () => {
            throw new Error(`down ${KEY}`);
        };

        expect((await app.run()).error?.message).toContain('"team", which is not configured');
        expect(app.logger.entries.filter(({ msg }) => msg === 'model provider refresh failed')).toHaveLength(1);
    });
});

describe('the upstream of a provider', () => {
    const send = async (upstream: ModelUpstream) => upstream.send('/messages', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer of the caller' },
        body: '{"model":"m"}',
    });

    it('adds the key of a stored provider, saved after the start too', async () => {
        const app = await start();

        await app.store('team');

        const upstream = await app.upstream('team');

        expect(upstream.type).toBe('openai-compatible');
        expect((await send(upstream)).status).toBe(200);
        expect(endpoint.requests).toMatchObject([{
            path: '/v1/messages', 
            headers: { authorization: `Bearer ${KEY}` }, 
            model: 'm', 
        }]);
    });

    it('adds the key and the headers of a declared provider, in the way of its type', async () => {
        const app = await start({
            providers: {
                claude: {
                    type: 'anthropic',
                    apiKey: KEY,
                    baseURL: endpoint.url,
                    headers: { 'x-team': 'ops' },
                },
            },
        });

        await send(await app.upstream('claude'));

        expect(endpoint.requests[0]!.headers).toMatchObject({ 'x-api-key': KEY, 'x-team': 'ops' });
    });

    it('names neither the key nor the base URL in a refused answer, and follows no redirect', async () => {
        const app = await start({
            providers: {
                local: {
                    type: 'openai-compatible', 
                    apiKey: KEY, 
                    baseURL: endpoint.url, 
                }, 
            }, 
        });
        const upstream = await app.upstream('local');

        endpoint.status = 400;
        endpoint.echo = true;

        const refused = await upstream.send('/messages', {
            method: 'POST', 
            headers: { 'x-auth': `at ${endpoint.url}` }, 
            body: '{}', 
        });

        expect((await refused.json()).error.message).toBe('refused Bearer [redacted] at [redacted]');

        endpoint.redirect = 'http://127.0.0.1:1/elsewhere';
        expect((await send(upstream)).status).toBe(307);
    });

    it('goes through the destination guard for a stored provider', async () => {
        const guard = createDestinationGuard({ lookup: async () => [{ address: '10.0.0.5', family: 4 }] });
        const app = await start({ env: {}, guard });

        await app.store('team', provider({ baseUrl: 'https://llm.internal/v1' }));

        await expect((async () => send(await app.upstream('team')))()).rejects.toThrow('is not a public address');
    });

    it('is refused for an unknown provider, one given as an object and a stored one with a problem', async () => {
        const app = await start();

        await app.store('gpt', { settings: { type: 'openai' }, secrets: { set: { apiKey: KEY } } });
        await app.reload();

        await expect(app.upstream('code')).rejects.toThrow('is given as an object in code');
        await expect(app.upstream('gpt')).rejects.toThrow('cannot be used: Provider type "openai" needs package');

        let refusal: string | undefined;

        app.upstream('nobody').catch((error: Error) => {
            refusal = error.message;
        });

        await vi.waitFor(() => {
            app.clock.advance(60_000);
            expect(refusal).toBe('The provider "nobody" is not configured.');
        });
    });
});
