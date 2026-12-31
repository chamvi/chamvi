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
import type { ActorContext, ConnectionConfigUpdate, IDestinationGuard } from '@chamvi/core';
import { MemoryRegistry } from '@chamvi/store-memory';
import { ControllableClock, textModel } from '@chamvi/test-kit';
import { customProvider } from 'ai';
import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
} from 'vitest';
import {
    AppToken,
    configModule,
    engineModule,
} from '@chamvi/app';
import type { Env } from '@chamvi/app';
import { createTestConnectionConfigStore, memoryStoreModule } from '@chamvi/app/testing';
import { HTTP_MODELS } from '../../../src/models/connection/index.ts';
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
    guard?: IDestinationGuard;
};

async function start(options: StartOptions = {}) {
    const {
        registry = new MemoryRegistry(),
        agentModel = 'code/m',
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

    it('lose against an object, code and env of the same name, which are listed read-only', async () => {
        const app = await start({
            env: {
                ...ALLOW_PRIVATE, 
                PROVIDER_TEAM_TYPE: 'openai-compatible', 
                PROVIDER_TEAM_BASE_URL: endpoint.url, 
            },
            providers: { file: { type: 'openai-compatible', baseURL: endpoint.url } },
            agentModel: 'team/m',
        });

        for (const name of ['team', 'file', 'code']) {
            await app.store(name, provider({ baseUrl: 'http://127.0.0.1:1/v1' }));
        }

        await app.reload();
        expect(await app.run()).toMatchObject({ output: 'from m' });
        expect(endpoint.requests[0]!.headers.authorization).toBeUndefined();

        for (const name of ['team', 'file', 'code']) {
            expect(app.connection(name)).toMatchObject({
                editable: false, 
                deletable: false, 
                resolved: { state: 'configured' }, 
            });
            expect(app.logger.lines.some((line) => line.includes(`\\"model-provider-${name}\\" is ignored`))).toBe(true);
        }

        await expect(app.service.create('model-provider', {
            account: 'team',
            settings: { type: 'anthropic' },
            secrets: { apiKey: KEY },
        }, admin)).rejects.toMatchObject({ code: 'conflict' });
        expect(await app.service.test('model-provider-code', new AbortController().signal, admin))
            .toEqual({ ok: false, message: 'A provider given as an object cannot be tested.' });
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
        expect(app.connection('broken')).toMatchObject({ resolved: { state: 'incomplete', reason: 'The API key holds a character no request header can carry.' } });
    });

    it('never show their key in a view', async () => {
        const app = await start();

        await app.store('team');
        await app.reload();

        expect(JSON.stringify([await app.service.list(admin), await app.service.getOne('model-provider-team', admin)])).not.toContain(KEY);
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

        const models = harnesses[0]!.container.resolve(HTTP_MODELS);

        expect(models.providers()).toEqual([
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
        ]);
        expect(models.default).toEqual({ ref: 'team/m', source: 'env' });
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
        endpoint.redirect = 'http://127.0.0.1:1/';
        expect(await testOf({})).toEqual({ ok: false, message: 'The provider answered 307 to the request for its model list.' });
        expect(await testOf({ baseUrl: 'http://127.0.0.1:1/v1' })).toEqual({ ok: false, message: 'The provider cannot be reached.' });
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
