/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { createHmac, randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { jsonSchema } from 'ai';
import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';
import {
    ConnectionNotConfiguredError,
    createKeyring,
    defineSimpleAgent,
    defineTool,
} from '@chamvi/core';
import type {
    ChannelContext,
    ChannelDispatchEnvelope,
    ChannelMessage,
    ChannelRequest,
    ChannelSendOptions,
    ConnectionConfigUpdate,
    IDestinationGuard,
} from '@chamvi/core';
import {
    AppToken,
    componentsModule,
    configModule,
    connectionsModule,
    engineModule,
} from '@chamvi/app';
import type { ModuleHarness } from '@chamvi/app/testing';
import { 
    createModuleHarness, 
    createTestConnectionConfigStore, 
    memoryStoreModule, 
    resolveTestConnectionConfigReader, 
} from '@chamvi/app/testing';
import { createGithubApp, github, injectGithubContext } from '@chamvi/github';
import type { IGithubApp } from '@chamvi/github';
import { GITHUB_CONNECTION_TYPE, githubModule } from '@chamvi/github/module';
import type { GithubModuleOptions } from '@chamvi/github/module';
import { ControllableClock, createFakeGithub } from '@chamvi/test-kit';
import type { FakeGithub } from '@chamvi/test-kit';
import { ALLOW_PRIVATE_ENV, createLookupGuard, createRecordingLogger } from '../../utils/module.ts';

const clock = new ControllableClock(new Date('2026-10-20T10:00:00Z'));
const keyring = createKeyring([{ id: 'k1', key: randomBytes(32) }]);
const harnesses: ModuleHarness[] = [];
const dirs: string[] = [];

afterEach(async () => {
    for (const harness of harnesses.splice(0)) {
        await harness.stop();
    }

    for (const dir of dirs.splice(0)) {
        rmSync(dir, { recursive: true, force: true });
    }
});

/** A GitHub that knows the App `appId`, installed as `installation` on `octo/demo` with issue 7. */
function githubOf(appId: string, installation: number): FakeGithub {
    const fake = createFakeGithub({ appId, clock });

    fake.installations.set('octo/demo', installation);
    fake.issues.set('octo/demo#7', {
        number: 7,
        title: `Seen by ${appId}`,
        state: 'open',
        labels: [],
        comments: 0,
    });

    return fake;
}

type StartOptions = {
    module?: GithubModuleOptions;
    /** Saved before the start. */
    stored?: ConnectionConfigUpdate;
    appEnv?: Record<string, string>;
    guard?: IDestinationGuard;
    /** Runs the app's connections watcher on this clock. */
    watch?: ControllableClock;
};

/** The app with one GitHub module on `fetch` and an agent that calls the tool its payload names. */
async function start(options: StartOptions = {}) {
    /** Runs inside the tool call `probe`. */
    const probe: { run: (app: IGithubApp) => Promise<unknown> } = { run: async () => null };
    const logger = createRecordingLogger();
    const module = githubModule({
        env: {}, 
        clock, 
        ...options.module, 
    });
    const harness = await createModuleHarness({
        env: options.appEnv ?? ALLOW_PRIVATE_ENV,
        keyring,
        agents: [defineSimpleAgent({
            name: 'triager',
            tools: {
                ...module.app.readTools(),
                probe: defineTool<Record<string, never>, unknown>({
                    inputSchema: jsonSchema<Record<string, never>>({ type: 'object' }),
                    execute: async (_input, { context }) => probe.run(injectGithubContext(context)),
                }),
            },
            run: async (payload, ctx) => {
                const { tool, input } = payload as { tool: string; input: unknown };

                return ctx.tools[tool]!(input);
            },
        })],
        modules: [
            configModule({ logger, ...(options.watch && { clock: options.watch }) }),
            memoryStoreModule(),
            {
                name: 'test:seed',
                dependencies: ['chamvi:store'],
                setup: async (container) => {
                    if (options.guard) {
                        container.register(AppToken.DESTINATION_GUARD, { useValue: options.guard });
                    }

                    if (options.stored) {
                        await createTestConnectionConfigStore(container).create('github', GITHUB_CONNECTION_TYPE, options.stored);
                    }
                },
            },
            engineModule(),
            ...(options.watch ? [connectionsModule(), componentsModule()] : []),
            module,
        ],
    });

    harnesses.push(harness);

    const { container } = harness;
    const engine = container.resolve(AppToken.ENGINE);
    const configs = createTestConnectionConfigStore(container);
    const connection = () => container.resolveAll(AppToken.CONNECTION_TYPES).find(({ definition }) => definition.type === 'github')!.connections()[0]!;

    return {
        container,
        engine,
        channel: () => container.resolveAll(AppToken.CHANNELS).find((entry) => entry.name === 'github')!,
        module,
        logger,
        probe,
        configs,
        service: engine.connectionConfigService!,
        reader: resolveTestConnectionConfigReader(container),
        connection,
        create: (update: ConnectionConfigUpdate) => configs.create('github', GITHUB_CONNECTION_TYPE, update),
        update: (update: ConnectionConfigUpdate) => configs.update('github', update),
        reload: () => connection().reload!(new AbortController().signal),
        /** One run calling `tool`; the settled run. */
        call: async (tool: string, input: unknown = {}) => {
            const { runId } = await engine.dispatch({
                agent: 'triager',
                trigger: 'http',
                channel: 'http',
                payload: { tool, input },
            });

            await engine.idle();

            return engine.runService.findOneOrFail(runId);
        },
    };
}

const storedOf = (fake: FakeGithub, appId: string): ConnectionConfigUpdate => ({
    settings: { appId },
    secrets: { set: { privateKey: fake.privateKey, webhookSecret: 'stored-secret' } },
});

const ISSUE = { repo: 'octo/demo', number: 7 };
const CREDENTIAL_REQUEST = {
    url: 'https://github.com/octo/demo.git',
    host: 'github.com',
    path: 'octo/demo',
    access: 'read' as const,
    runId: 'r1',
};
const exchangesOf = (fake: FakeGithub) => fake.requests.map((request) => request.path).filter((entry) => entry.endsWith('/access_tokens'));

describe('a stored GitHub connection changed while the app runs', () => {
    it('a connection not configured at the start serves its agents after its first save', async () => {
        const fake = githubOf('1', 42);
        const app = await start({ module: { fetch: fake.fetch } });

        expect(app.connection().resolved.state).toBe('not_configured');
        expect((await app.call('github_get_issue', ISSUE)).error).toMatchObject({ code: 'connection_not_configured' });

        await app.create(storedOf(fake, '1'));
        await app.reload();
        app.probe.run = async (github) => {
            const octokit = await github.octokit(42);

            return (await octokit.request('GET /repos/{owner}/{repo}/issues/{issue_number}', {
                owner: 'octo',
                repo: 'demo',
                issue_number: 7,
            })).data.title;
        };

        expect((await app.call('probe')).output).toBe('Seen by 1');
        expect((await app.call('github_get_issue', ISSUE)).error).toBeUndefined();
        expect(app.connection().resolved.state).toBe('configured');
    });

    it('a changed stored private key is used by the next token; the channel object and the resolver are the same', async () => {
        const old = githubOf('1', 42);
        const next = githubOf('2', 77);
        let fake = old;
        const app = await start({ module: { fetch: (...args) => fake.fetch(...args) }, stored: storedOf(old, '1') });
        const channel = app.channel();
        const seen: unknown[] = [];

        app.probe.run = async (github) => {
            seen.push(github);

            return null;
        };
        await app.call('probe');
        expect((await app.call('github_get_issue', ISSUE)).error).toBeUndefined();

        fake = next;
        await app.update(storedOf(next, '2'));
        await app.reload();
        await app.call('probe');

        expect((await app.call('github_get_issue', ISSUE)).error).toBeUndefined();
        expect(exchangesOf(old)).toEqual(['/app/installations/42/access_tokens']);
        expect(exchangesOf(next)).toEqual(['/app/installations/77/access_tokens']);
        expect(app.channel()).toBe(channel);
        expect(seen[1]).toBe(seen[0]);
        expect(seen[0]).toBe(app.module.app);
    });

    it('a tool call that started before the change finishes on the old App', async () => {
        const old = githubOf('1', 42);
        const app = await start({ module: { fetch: old.fetch }, stored: storedOf(old, '1') });

        app.probe.run = async (github) => {
            const before = github.appId;

            await app.update({ settings: { appId: '2' } });
            await app.reload();

            return [before, github.appId, app.connection().resolved.values.appId];
        };

        expect((await app.call('probe')).output).toEqual(['1', '1', '2']);
        expect(app.module.app.appId).toBe('2');
    });

    it('a comment sent outside a tool call finishes on the App it started with', async () => {
        const old = githubOf('1', 42);
        let onLookup: (() => Promise<void>) | undefined;
        const app = await start({
            module: {
                fetch: async (...args) => {
                    if (String(args[0]).endsWith('/installation')) {
                        await onLookup?.();
                    }

                    // knows the App 1 only: a request of the App 2 is refused
                    return old.fetch(...args);
                },
            },
            stored: storedOf(old, '1'),
        });
        const channel = app.channel();

        onLookup = async () => {
            onLookup = undefined;
            await app.update({ settings: { appId: '2' } });
            await app.reload();
        };
        await channel.out!({
            kind: 'message',
            key: 'k1',
            body: 'Hello',
            agent: 'triager',
            runId: 'r1',
        } as ChannelMessage, 'octo/demo#7', {
            trigger: {
                id: 't1',
                agent: 'triager',
                trigger: 'http',
                channel: 'http',
                payload: {},
                receivedAt: new Date(clock.now()),
            },
        } as ChannelSendOptions);

        expect(app.module.app.appId).toBe('2');
        expect(exchangesOf(old)).toEqual(['/app/installations/42/access_tokens']);
        expect(old.comments.get('octo/demo#7')).toHaveLength(1);
    });

    it('a delivery is checked by the App it arrived at', async () => {
        const old = githubOf('1', 42);
        const app = await start({ module: { fetch: old.fetch }, stored: storedOf(old, '1') });
        const channel = app.channel();
        const body = Buffer.from(JSON.stringify({ action: 'opened', repository: { full_name: 'octo/demo' } }));
        const signature = createHmac('sha256', 'stored-secret').update(body).digest('hex');
        const request = new Request('http://localhost/channels/github', {
            method: 'POST',
            headers: {
                'content-type': 'application/json',
                'x-github-event': 'issues',
                'x-github-delivery': 'd1',
                'x-hub-signature-256': `sha256=${signature}`,
            },
            body: new ReadableStream({
                // the change lands while the body arrives
                async pull(controller) {
                    await app.update({ secrets: { set: { webhookSecret: 'another-secret' } } });
                    await app.reload();
                    controller.enqueue(new Uint8Array(body));
                    controller.close();
                },
            }, { highWaterMark: 0 }),
            duplex: 'half',
        } as RequestInit);
        const response = await channel.in!({ request, subpath: '' } as ChannelRequest, { engine: app.engine } as ChannelContext);

        expect(response.status).toBeLessThan(300);
        expect(app.module.app.verifySignature(new Uint8Array(body), `sha256=${signature}`)).toBe(false);
    });

    it.each([
        ['on its repository', 'octo/demo'],
        ['on another repository', 'octo/other'],
    ])('a run of a delivery to the replaced App acts as the new App\'s own installation %s', async (_title, repository) => {
        const old = githubOf('1', 42);
        const next = githubOf('2', 77);
        let current = old;
        const app = await start({
            module: { fetch: (...args) => current.fetch(...args) },
            stored: storedOf(old, '1'),
        });
        const channel = app.channel();
        const dispatched: ChannelDispatchEnvelope[] = [];
        const body = Buffer.from(JSON.stringify({
            action: 'opened',
            installation: { id: 42 },
            repository: { full_name: repository },
        }));
        const response = await channel.in!({
            request: new Request('http://localhost/channels/github', {
                method: 'POST',
                headers: {
                    'content-type': 'application/json',
                    'x-github-event': 'issues',
                    'x-github-delivery': 'd1',
                    'x-hub-signature-256': `sha256=${createHmac('sha256', 'stored-secret').update(body).digest('hex')}`,
                },
                body,
            }),
            subpath: '',
        } as ChannelRequest, {
            engine: {
                listAgents: () => [{
                    name: 'triager',
                    definition: { channels: [github.on('issues')] },
                }],
            },
            dispatch: async (envelope: ChannelDispatchEnvelope) => {
                dispatched.push(envelope);

                return { runId: 'r1', deduplicated: false };
            },
        } as unknown as ChannelContext);

        expect(response.status).toBe(202);

        const trigger = {
            id: 't1',
            agent: 'triager',
            trigger: 'github',
            channel: 'github',
            payload: dispatched[0]!.payload,
            receivedAt: new Date(clock.now()),
        };
        const comment = (key: string) => channel.out!({
            kind: 'message',
            key,
            body: 'Hello',
            agent: 'triager',
            runId: 'r1',
        } as ChannelMessage, 'octo/demo#7', { trigger } as ChannelSendOptions);
        const readIssue = () => app.module.app.readTools().github_get_issue!.execute!(ISSUE, {
            toolCallId: 'c1',
            messages: [],
            context: {
                run: {
                    runId: 'r1', 
                    agent: 'triager', 
                    trigger, 
                    signal: new AbortController().signal, 
                }, 
            },
        } as never);

        await comment('k1');
        await readIssue();
        expect(new Set(exchangesOf(old))).toEqual(new Set(['/app/installations/42/access_tokens']));
        // the App the delivery came from needs no lookup on the delivery's repository
        expect(old.requests.some((request) => request.path.endsWith('/installation'))).toBe(repository !== 'octo/demo');

        current = next;
        await app.update({ settings: { appId: '2' }, secrets: { set: { privateKey: next.privateKey } } });
        await app.reload();
        await comment('k2');
        await readIssue();

        expect(new Set(exchangesOf(next))).toEqual(new Set(['/app/installations/77/access_tokens']));
        expect(next.comments.get('octo/demo#7')).toHaveLength(1);

        // not installed there: the old App's installation is no fallback either
        next.installations.delete('octo/demo');
        await app.update({ settings: { appId: '2', slug: 'next' } });
        await app.reload();
        await expect(comment('k3')).rejects.toThrow('has no GitHub installation');
        await expect(readIssue()).rejects.toThrow('is not installed on octo/demo');
        expect(exchangesOf(next)).not.toContain('/app/installations/42/access_tokens');
    });

    it('a stored value the App refuses unbinds it: incomplete with the reason, tools fail with connection_not_configured', async () => {
        const fake = githubOf('1', 42);
        const app = await start({ module: { fetch: fake.fetch }, stored: storedOf(fake, '1') });

        await app.update({ secrets: { set: { privateKey: 'not-a-key' } } });
        await app.reload();

        expect(app.connection().resolved).toMatchObject({ state: 'incomplete', reason: expect.stringContaining('privateKey') });
        expect((await app.call('github_get_issue', ISSUE)).error).toMatchObject({ code: 'connection_not_configured' });
        expect(app.logger.lines.join('\n')).not.toContain('not-a-key');

        await app.update({ secrets: { set: { privateKey: fake.privateKey } } });
        await app.reload();
        expect((await app.call('github_get_issue', ISSUE)).error).toBeUndefined();
    });

    it('git credentials answer undefined while not configured and a token once configured', async () => {
        const fake = githubOf('1', 42);
        const app = await start({ module: { fetch: fake.fetch } });
        const [source] = app.container.resolveAll(AppToken.GIT_CREDENTIALS);

        expect(await source!.get(CREDENTIAL_REQUEST)).toBeUndefined();

        await app.create(storedOf(fake, '1'));
        await app.reload();

        expect(await source!.get(CREDENTIAL_REQUEST)).toMatchObject({ username: 'x-access-token' });
    });

    it('an env baseUrl stays while a stored installationId changes', async () => {
        const fake = githubOf('1', 42);
        const urls: string[] = [];
        const app = await start({
            module: {
                env: { GITHUB_API_URL: 'https://ghe.example.org/api/v3' },
                fetch: async (input, init) => {
                    urls.push(String(input instanceof Request ? input.url : input));

                    return fake.fetch(String(input).replace('ghe.example.org/api/v3', 'api.github.com'), init);
                },
            },
            stored: storedOf(fake, '1'),
        });

        await app.update({
            settings: {
                appId: '1', 
                installationId: 9, 
                baseUrl: 'https://stored.example.org', 
            }, 
        });
        await app.reload();

        expect(app.module.app.installationId).toBe(9);
        expect(app.connection().resolved.values.baseUrl).toBe('https://ghe.example.org/api/v3');
        expect((await app.call('github_get_issue', ISSUE)).error).toBeUndefined();
        expect(urls.length).toBeGreaterThan(0);
        expect(urls.every((url) => url.startsWith('https://ghe.example.org/api/v3/'))).toBe(true);
    });

    it('a variable read from a file keeps its value: a rotated file waits for the restart', async () => {
        const fake = githubOf('1', 42);
        const dir = mkdtempSync(path.join(tmpdir(), 'chamvi-github-reload-'));
        const file = path.join(dir, 'key.pem');

        dirs.push(dir);
        writeFileSync(file, fake.privateKey);

        const app = await start({
            module: { env: { GITHUB_APP_PRIVATE_KEY_FILE: file }, fetch: fake.fetch },
            stored: { settings: { appId: '1' }, secrets: { set: { webhookSecret: 'stored-secret' } } },
        });

        writeFileSync(file, 'rotated-to-no-key');
        await app.update({ settings: { appId: '1', installationId: 9 } });
        await app.reload();

        expect(app.connection().resolved.state).toBe('configured');
        expect(app.module.app.installationId).toBe(9);
        expect((await app.call('github_get_issue', ISSUE)).error).toBeUndefined();
    });

    it('a stored field an env connection needs, removed: listed incomplete and idle instead of rejecting', async () => {
        const fake = githubOf('1', 42);
        const app = await start({
            module: { env: { GITHUB_APP_ID: '1' }, fetch: fake.fetch },
            stored: { settings: {}, secrets: { set: { privateKey: fake.privateKey, webhookSecret: 'stored-secret' } } },
        });

        expect(app.module.app.appId).toBe('1');
        await app.update({ secrets: { clear: ['webhookSecret'] } });
        await app.reload();

        expect(app.connection().resolved).toMatchObject({
            state: 'incomplete',
            missing: ['webhookSecret'],
            reason: expect.stringContaining('GITHUB_WEBHOOK_SECRET'),
        });
        expect(app.connection().loadedRevision).toBe((await app.configs.describe('github'))!.revision);
        expect(() => app.module.app.appId).toThrow(ConnectionNotConfiguredError);
    });

    it('an unexpected error, also one that repeats while listing, leaves the connection incomplete and idle', async () => {
        const fake = githubOf('1', 42);
        const options: GithubModuleOptions = { fetch: fake.fetch };
        const app = await start({ module: options, stored: storedOf(fake, '1') });
        const { read } = app.reader;

        await app.update({ settings: { appId: '1', slug: 'changed' } });
        app.reader.read = async (name) => {
            const row = await read(name);

            // the resolved values are read on every resolve
            return row && {
                ...row,
                values: Object.defineProperty({ ...row.values }, 'slug', {
                    enumerable: true,
                    get: () => {
                        // the name is settable, so it may quote a value too
                        throw Object.assign(new TypeError('quotes a value'), { name: 'quotes a value' });
                    },
                }),
            };
        };
        await app.reload();

        expect(app.connection().resolved).toMatchObject({
            state: 'incomplete',
            reason: 'The connection could not be loaded: an unexpected error (TypeError).',
        });
        expect(() => app.module.app.appId).toThrow(ConnectionNotConfiguredError);
        expect(app.logger.lines.join('\n')).not.toContain('quotes a value');

        app.reader.read = read;
        await app.reload();
        expect(app.module.app.appId).toBe('1');
    });

    it('a deleted row returns the connection to not configured, without a loaded revision', async () => {
        const fake = githubOf('1', 42);
        const app = await start({ module: { fetch: fake.fetch }, stored: storedOf(fake, '1') });

        await app.configs.delete('github', 'spec');
        await app.reload();

        expect(app.connection().resolved.state).toBe('not_configured');
        expect(app.connection().loadedRevision).toBeUndefined();
        expect(app.connection().loadedGeneration).toBeUndefined();
        expect(() => app.module.app.appId).toThrow(ConnectionNotConfiguredError);
    });

    it('still refuses a stored private API URL and a stored http: one after a reload', async () => {
        const fake = githubOf('1', 42);
        const guard = createLookupGuard(['ghe.internal.test']);
        const app = await start({
            module: { fetch: fake.fetch },
            stored: storedOf(fake, '1'),
            appEnv: {},
            guard,
        });

        await app.update({ settings: { appId: '1', baseUrl: 'https://ghe.internal.test' } });
        await app.reload();

        expect((await app.call('github_get_issue', ISSUE)).error).toMatchObject({ code: 'destination_refused' });
        expect(guard.hosts).toContain('ghe.internal.test');
        expect(fake.requests).toEqual([]);

        await app.update({ settings: { appId: '1', baseUrl: 'http://ghe.example.org' } });
        await app.reload();

        expect(app.connection().resolved).toMatchObject({ state: 'incomplete', reason: expect.stringContaining('must use an encrypted transport') });
        expect((await app.call('github_get_issue', ISSUE)).error).toMatchObject({ code: 'connection_not_configured' });
    });

    it('an aborted reload rejects and changes nothing', async () => {
        const fake = githubOf('1', 42);
        const app = await start({ module: { fetch: fake.fetch }, stored: storedOf(fake, '1') });
        const before = app.connection();

        await app.update({ settings: { appId: '2' } });
        await expect(before.reload!(AbortSignal.abort(new Error('stopped')))).rejects.toThrow('stopped');

        expect(app.connection()).toBe(before);
        expect(app.module.app.appId).toBe('1');
    });

    it('a reload stuck in a store read that never answers rejects once its signal aborts, so it can be tried again', async () => {
        const fake = githubOf('1', 42);
        const app = await start({ module: { fetch: fake.fetch }, stored: storedOf(fake, '1') });
        const { read } = app.reader;
        const controller = new AbortController();
        const entered = Promise.withResolvers<void>();

        await app.update({ settings: { appId: '2' } });
        app.reader.read = () => {
            entered.resolve();

            return new Promise(() => {});
        };

        const reloading = app.connection().reload!(controller.signal);

        await entered.promise;
        controller.abort(new Error('timed out'));
        await expect(reloading).rejects.toThrow('timed out');
        expect(app.module.app.appId).toBe('1');

        app.reader.read = read;
        await app.connection().reload!(new AbortController().signal);
        expect(app.module.app.appId).toBe('2');
    });

    it('a module given a built app offers no reload', async () => {
        const fake = githubOf('1', 42);
        const app = await start({
            module: {
                app: createGithubApp({
                    appId: '1',
                    privateKey: fake.privateKey,
                    webhookSecret: 'a',
                    clock,
                    fetch: fake.fetch,
                }),
            },
        });

        expect(app.connection()).toMatchObject({ editable: false });
        expect(app.connection().reload).toBeUndefined();
    });

    it('connections() carries the stored revision and generation after reload, and the module\'s own test', async () => {
        const fake = githubOf('1', 42);
        const app = await start({ module: { fetch: fake.fetch } });

        await app.create(storedOf(fake, '1'));
        await app.reload();

        const view = await app.configs.describe('github');

        expect(app.connection()).toMatchObject({
            name: 'github',
            editable: true,
            deletable: false,
            loadedRevision: view!.revision,
            loadedGeneration: view!.generation,
            reload: expect.any(Function),
        });
        await app.connection().test!(app.connection().resolved.values, new AbortController().signal, { stored: [] });
        // sent through this module's fetch
        expect(fake.requests.map((request) => request.path)).toContain('/app');
    });

    it('the app\'s watcher applies a save, a change and a delete within one poll', async () => {
        const fake = githubOf('1', 42);
        const watch = new ControllableClock(new Date('2026-10-20T10:00:00Z'));
        const app = await start({
            module: { fetch: fake.fetch }, 
            appEnv: { ...ALLOW_PRIVATE_ENV, CONNECTIONS_POLL_MS: '1000' }, 
            watch, 
        });
        const poll = async () => {
            watch.advance(1000);
            await app.container.resolve(AppToken.COMPONENT_LIST).find((entry) => entry.name === 'connections-watcher')!.component.settled?.();
        };

        await app.create(storedOf(fake, '1'));
        await poll();
        expect(app.module.app.appId).toBe('1');

        await app.update({ settings: { appId: '2' } });
        await poll();
        expect(app.module.app.appId).toBe('2');

        await app.configs.delete('github', 'spec');
        await poll();
        expect(() => app.module.app.appId).toThrow(ConnectionNotConfiguredError);
    });
});
