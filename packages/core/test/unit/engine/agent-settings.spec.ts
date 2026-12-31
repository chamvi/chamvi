/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { MockLanguageModelV4 } from 'ai/test';
import { jsonSchema } from 'ai';
import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import {
    approve,
    defineModelAgent,
    defineSimpleAgent,
    defineTool,
    resolveModel,
} from '@chamvi/core';
import type {
    Agent,
    AgentSettingChange,
    IEngine,
    IModelResolver,
    ModelAgentDefinition,
} from '@chamvi/core';
import { InvalidAgentDefinitionError } from '../../../src/errors/index.ts';
import { untilAborted } from '../../../src/run/helpers.ts';
import { approvalWait } from '../../utils/approvals.ts';
import { ControllableClock } from '../../utils/clock.ts';
import {
    callTurn,
    compactionEngine,
    compactionEnvelope,
    compactionSteps,
} from '../../utils/compaction.ts';
import { concurrencyHarness } from '../../utils/concurrency.ts';
import { createTestEngine, createTestServices } from '../../utils/engine.ts';
import type { TestEngineOptions } from '../../utils/engine.ts';
import { mockModel } from '../../utils/mock-model.ts';
import type { MockResponse } from '../../utils/mock-model.ts';

const envelope = {
    agent: 'ops',
    trigger: 'http',
    channel: 'http',
    payload: {},
};

const ask = defineTool({
    description: 'Asks a human.',
    inputSchema: jsonSchema<Record<string, never>>({ type: 'object', properties: {} }),
    execute: async (_input, { context }) => {
        const { approved } = await approve(context, { title: 'Go on?' });

        return `${approved}`;
    },
});
const toolCall = (toolName: string, usage?: MockResponse['usage']): MockResponse => ({
    parts: [{
        type: 'tool-call',
        toolName,
        input: {},
    }],
    ...(usage && { usage }),
});
const text = (value: string): MockResponse => ({ parts: [{ type: 'text', text: value }] });

const cleanups: (() => Promise<unknown>)[] = [];

afterEach(async () => {
    await Promise.all(cleanups.splice(0).map((cleanup) => cleanup()));
});

/** One store, and engines on it whose resolver knows `refs`: a model asks once, then answers its own ref. */
function setup(refs: string[] = ['code/m', 'set/m', 'star/m', 'env/m']) {
    const clock = new ControllableClock(1_000_000);
    const services = createTestServices({ clock });
    const errors: unknown[] = [];
    const calls: string[] = [];
    const resolverOf = (known: readonly string[]): IModelResolver => {
        const check = (ref: string) => {
            if (!known.includes(ref)) {
                throw new InvalidAgentDefinitionError(`Provider of "${ref}" is not configured.`);
            }
        };

        return {
            check,
            resolve: (ref) => {
                check(ref);

                // answers after one approval where the agent has the tool
                const asking = mockModel([toolCall('ask')]);
                const answering = mockModel([text(ref), text(ref)]);

                return new MockLanguageModelV4({
                    doStream: async (options) => {
                        calls.push(ref);

                        const asks = options.tools?.some((tool) => tool.name === 'ask') && options.prompt.every((message) => !(message.role === 'tool'));

                        return (asks ? asking : answering).doStream(options);
                    },
                });
            },
        };
    };
    const engine = (agents: Agent[], options: TestEngineOptions = {}): IEngine => {
        const instance = createTestEngine({
            services,
            clock,
            agents,
            models: resolverOf(refs),
            onError: (error) => {
                errors.push(error);
            },
            ...options,
        });

        cleanups.push(() => instance.drain({ timeoutMs: 0 }));

        return instance;
    };

    return {
        clock,
        services,
        errors,
        calls,
        engine,
        resolverOf,
        set: async (agent: string, changes: Record<string, AgentSettingChange['value']>) => {
            const stored = await services.agentSettingService.find(agent);

            return services.agentSettingService.save(agent, Object.entries(changes).map(([name, value]) => ({
                name,
                value,
                revision: stored.find((setting) => setting.name === name)?.revision,
            })));
        },
        run: async (instance: IEngine, options: { start?: boolean } = {}) => {
            if (options.start !== false) {
                await instance.start();
            }

            const { runId } = await instance.dispatch(envelope);

            await instance.idle();

            return services.runService.findOneOrFail(runId);
        },
        answer: async (instance: IEngine, runId: string) => {
            await instance.start();

            const { waiting } = await services.runService.findOneOrFail(runId);

            await instance.approve(runId, { approvalId: approvalWait({ waiting })!.approvalId, approved: true });
            await instance.idle();

            return services.runService.findOneOrFail(runId);
        },
    };
}

const modelAgent = (definition: Partial<ModelAgentDefinition> = {}) => defineModelAgent({
    name: 'ops',
    instructions: 'You operate.',
    ...definition,
});

describe('the model of a run', () => {
    it('is the agent\'s setting, then its code, then the stored default, then the configured one', async () => {
        const w = setup();
        const own = w.engine([modelAgent({ model: 'code/m' })], { model: 'env/m' });
        const none = w.engine([modelAgent()], { model: 'env/m' });
        // one engine at a time takes the run
        const only = async (instance: IEngine, other: IEngine) => {
            await other.stop();

            const { output, settings } = await w.run(instance);

            return { output, settings };
        };
        const kept = (model: string) => ({ output: model, settings: { model } });
        const followed = (model: string) => ({ output: model, settings: {} });

        expect(await only(none, own)).toEqual(followed('env/m'));
        expect(await only(own, none)).toEqual(followed('code/m'));

        await w.set('*', { model: 'star/m' });
        expect(await only(none, own)).toEqual(kept('star/m'));
        expect(await only(own, none)).toEqual(followed('code/m'));

        await w.set('ops', { model: 'set/m' });
        expect(await only(none, own)).toEqual(kept('set/m'));
        expect(await only(own, none)).toEqual(kept('set/m'));

        await w.set('ops', { model: null });
        expect(await only(own, none)).toEqual(followed('code/m'));
        expect(w.calls).toEqual(['env/m', 'code/m', 'star/m', 'code/m', 'set/m', 'set/m', 'code/m']);
    });

    it('stays the one the run started with over an approval, on another engine too; a new run takes the change', async () => {
        const w = setup();
        const agent = modelAgent({ tools: { ask } });
        const first = w.engine([agent], { model: 'env/m' });

        await w.set('ops', {
            model: 'set/m',
            maxSteps: 7,
            timeoutMs: 60_000,
        });

        const waiting = await w.run(first);

        expect(waiting).toMatchObject({
            status: 'waiting',
            settings: {
                model: 'set/m',
                maxSteps: 7,
                timeoutMs: 60_000,
            },
        });

        await first.stop();
        await w.set('ops', {
            model: 'star/m',
            maxSteps: null,
            timeoutMs: 5,
        });

        const second = w.engine([agent], { model: 'env/m' });
        const resumed = await w.answer(second, waiting.id);

        expect(resumed).toMatchObject({
            status: 'completed',
            output: 'set/m',
            settings: waiting.settings,
        });
        expect((await w.run(second)).settings).toEqual({ model: 'star/m', timeoutMs: 5 });
    });

    it.each([
        ['the code', { model: 'old/m' }, undefined, { model: 'new/m' }, undefined],
        ['the configured default', {}, 'old/m', {}, 'new/m'],
    ])('follows %s over a deploy when no setting gave it, and takes no later setting', async (_name, before, oldDefault, after, newDefault) => {
        const w = setup(['old/m']);
        const tools = { ask };
        const first = w.engine([modelAgent({ ...before, tools })], { model: oldDefault });
        const waiting = await w.run(first);

        expect(waiting).toMatchObject({ status: 'waiting', settings: {} });
        await first.stop();
        await w.set('ops', { model: 'set/m' });
        await w.set('*', { model: 'star/m' });

        // the deploy: another model, and the old provider is gone
        const second = w.engine([modelAgent({ ...after, tools })], { model: newDefault, models: w.resolverOf(['new/m', 'set/m', 'star/m']) });

        expect(await w.answer(second, waiting.id)).toMatchObject({
            status: 'completed',
            output: 'new/m',
            settings: {},
        });
        expect(w.calls).toEqual(['old/m', 'new/m']);
    });

    it('given as an object is not kept, and a later setting does not reach the resumed run', async () => {
        const w = setup();
        const object = mockModel([toolCall('ask'), text('object')]);
        const agent = modelAgent({ model: object, tools: { ask } });
        const first = w.engine([agent]);
        const waiting = await w.run(first);

        expect(waiting).toMatchObject({ status: 'waiting', settings: {} });

        await w.set('ops', { model: 'set/m' });
        expect(await w.answer(first, waiting.id)).toMatchObject({
            status: 'completed',
            output: 'object',
            settings: {},
        });
        expect(w.calls).toEqual([]);
    });

    it('is what resolveModel(ctx) gives a tool, and the stored default inside a simple agent', async () => {
        const w = setup();
        const seen: string[] = [];
        const models = w.resolverOf(['code/m', 'set/m', 'star/m', 'env/m']);
        const resolve = vi.spyOn(models, 'resolve');
        const look = defineTool({
            description: 'Resolves the model.',
            inputSchema: jsonSchema<Record<string, never>>({ type: 'object', properties: {} }),
            execute: (_input, { context }) => {
                resolveModel(context);
                seen.push(resolve.mock.lastCall![0]);

                return 'ok';
            },
        });

        await w.set('*', { model: 'star/m' });

        const simple = w.engine([defineSimpleAgent({
            name: 'ops',
            run: (_payload, ctx) => {
                resolveModel(ctx);
                seen.push(resolve.mock.lastCall![0]);
            },
        })], { model: 'env/m', models });

        expect(await w.run(simple)).toMatchObject({ status: 'completed', settings: { model: 'star/m' } });
        await simple.stop();

        await w.set('ops', { model: 'set/m' });
        resolve.mockImplementation(() => mockModel([toolCall('look'), text('done')]));

        const agent = modelAgent({ model: 'code/m', tools: { look } });
        const engine = w.engine([agent], { models });

        expect((await w.run(engine)).status).toBe('completed');

        // nothing kept: the code's
        await w.set('ops', { model: null });
        expect(await w.run(engine)).toMatchObject({ status: 'completed', settings: {} });
        expect(seen).toEqual(['star/m', 'set/m', 'code/m']);
    });

    it('that does not resolve is refreshed once, then fails the run without a call to another model', async () => {
        const w = setup();
        const known = ['code/m'];
        const refresh = vi.fn(async (ref: string) => {
            if (ref === 'late/a/b') {
                known.push(ref);
            }
        });
        const engine = w.engine([modelAgent({ model: 'code/m' })], { models: { ...w.resolverOf(known), refresh } });

        await w.set('ops', { model: 'late/a/b' });
        expect(await w.run(engine)).toMatchObject({ status: 'completed', output: 'late/a/b' });

        await w.run(engine);
        expect(refresh.mock.calls).toEqual([['late/a/b']]);

        await w.set('ops', { model: 'gone/m' });

        const failed = await w.run(engine);

        expect(failed).toMatchObject({
            status: 'failed',
            settings: { model: 'gone/m' },
            error: { code: 'invalid_agent_definition' },
        });
        expect(failed.error!.message).toContain('Provider of "gone/m" is not configured.');
        expect(refresh).toHaveBeenCalledTimes(2);
        expect(w.calls).toEqual(['late/a/b', 'late/a/b']);
    });

    it('is not waited for past the timeout of the run, nor past a cancel', async () => {
        const w = setup();
        const pending = Promise.withResolvers<void>();
        const refresh = vi.fn(() => pending.promise);
        const body = vi.fn(async () => 'done');
        const agents = [
            modelAgent({ model: 'gone/m' }),
            defineSimpleAgent({ name: 'job', run: body }),
        ];
        const engine = w.engine(agents, {
            model: 'gone/m',
            models: {
                ...w.resolverOf([]), 
                check() {}, 
                refresh, 
            }, 
        });

        await w.set('ops', { timeoutMs: 50 });
        await w.set('job', { timeoutMs: 50 });
        await engine.start();

        for (const [index, agent] of ['ops', 'job'].entries()) {
            const late = await engine.dispatch({ ...envelope, agent });

            await vi.waitFor(() => expect(refresh).toHaveBeenCalledTimes(2 * index + 1));
            await w.clock.advance(50);
            await engine.idle();
            expect(await engine.getRun(late.runId)).toMatchObject({ status: 'failed', error: { code: 'Timeout' } });

            const cancelled = await engine.dispatch({ ...envelope, agent });

            await vi.waitFor(() => expect(refresh).toHaveBeenCalledTimes(2 * index + 2));
            await engine.cancel(cancelled.runId);
            expect(await engine.getRun(cancelled.runId)).toMatchObject({ status: 'cancelled' });
        }

        expect(body).not.toHaveBeenCalled();
        expect(w.calls).toEqual([]);
        pending.resolve();
    });

    it.each([
        ['its own window over the code\'s context.contextWindow', 'code/m', 'set/m', 10_000, 1],
        ['the same without a model in the code', undefined, 'set/m', 10_000, 1],
        ['the code\'s context.contextWindow where the known one is larger', 'code/m', 'set/large', 10_000_000, 1],
        ['no setting: the code\'s context.contextWindow alone', 'code/m', undefined, 10_000, 0],
        ['a setting that names the default model: the code\'s context.contextWindow alone', undefined, 'env/m', 10_000, 0],
    ])('sets the window compaction works with: %s', async (_name, own, model, known, compactions) => {
        // a compaction is due at 9000 tokens of a 10 000 token window, and never of the declared one but in the second case
        const declared = known === 10_000 ? 1_000_000 : 10_000;
        const { engine, services } = compactionEngine({ model: own, context: { contextWindow: declared, keepRecent: 2 } }, {
            model: 'env/m',
            models: {
                check() {},
                resolve: () => mockModel([callTurn('big', 100), callTurn('small', 9000), text('done')]),
                contextWindow: () => known,
            },
        });

        cleanups.push(() => engine.drain({ timeoutMs: 0 }));

        if (model) {
            await services.agentSettingService.save(compactionEnvelope.agent, [{ name: 'model', value: model }]);
        }

        await engine.start();

        const { runId } = await engine.dispatch(compactionEnvelope);

        await engine.idle();
        expect((await services.runService.findOneOrFail(runId)).status).toBe('completed');
        expect(compactionSteps(await services.stepService.find(runId))).toHaveLength(compactions);
    });
});

describe('the limits of a run', () => {
    const look = defineTool({
        description: 'Looks.',
        inputSchema: jsonSchema<Record<string, never>>({ type: 'object', properties: {} }),
        execute: () => 'ok',
    });
    const looping = () => mockModel(Array.from({ length: 10 }, (_, i) => (i < 4 ?
        toolCall('look', { inputTokens: 10, outputTokens: 0 }) :
        text('done'))));

    it('maxSteps and maxTokens follow the setting, and the error names it; false lifts the code\'s maxTokens', async () => {
        const w = setup();
        const runOnce = async () => {
            const engine = w.engine([modelAgent({
                model: looping(),
                tools: { look },
                budget: { maxSteps: 3, maxTokens: 25 },
            })]);
            const run = await w.run(engine);

            await engine.stop();

            return run;
        };

        expect((await runOnce()).error).toMatchObject({ code: 'BudgetExceeded', message: 'The run reached its 3 step limit.' });

        await w.set('ops', { maxSteps: 2 });
        expect((await runOnce()).error).toMatchObject({ code: 'BudgetExceeded', message: 'The run reached its 2 step limit.' });

        await w.set('ops', { maxSteps: 20, maxTokens: 15 });
        expect((await runOnce()).error).toMatchObject({ code: 'BudgetExceeded', message: 'The run reached its 15 token limit.' });

        await w.set('ops', { maxTokens: null });
        expect((await runOnce()).error).toMatchObject({ code: 'BudgetExceeded', message: 'The run reached its 25 token limit.' });

        await w.set('ops', { maxTokens: false });
        expect(await runOnce()).toMatchObject({
            status: 'completed',
            output: 'done',
            settings: { maxSteps: 20, maxTokens: false },
        });
    });

    it.each(['model', 'simple'] as const)('timeoutMs follows the setting for a %s agent, which takes no setting of another kind', async (kind) => {
        const w = setup();
        const hang = (signal: AbortSignal) => untilAborted(new Promise<never>(() => {}), signal);
        const agent = kind === 'model' ?
            modelAgent({ model: new MockLanguageModelV4({ doStream: ({ abortSignal }) => hang(abortSignal!) }) }) :
            defineSimpleAgent({ name: 'ops', run: (_payload, ctx) => hang(ctx.run.signal) });

        await w.set('ops', { timeoutMs: 50, maxSteps: 3 });

        const engine = w.engine([agent]);

        await engine.start();

        const { runId } = await engine.dispatch(envelope);

        await vi.waitFor(async () => expect((await w.services.runService.findOne(runId))?.settings).toBeDefined());
        await new Promise<void>((resolve) => {
            setImmediate(resolve);
        });
        w.clock.advance(50);
        await engine.idle();

        const run = await w.services.runService.findOneOrFail(runId);

        expect(run).toMatchObject({ status: 'failed', error: { code: 'Timeout' } });
        expect(run.settings).toEqual({ timeoutMs: 50, ...(kind === 'model' && { maxSteps: 3 }) });
    });
});

describe('the run cap of an agent', () => {
    const harness = () => {
        const h = concurrencyHarness();

        cleanups.push(() => h.close());

        return h;
    };
    const poll = async (h: ReturnType<typeof concurrencyHarness>) => {
        h.clock.advance(20_000);
        await h.settle();
    };

    it('follows the setting at once, raised and lowered while runs are queued, over two engines', async () => {
        const h = harness();
        const a = h.engine([h.agent('worker', 1)]);
        const b = h.engine([h.agent('worker', 1)]);

        for (let i = 0; i < 6; i++) {
            await h.dispatch(a);
        }

        await a.start();
        await b.start();
        await h.settle();
        expect(h.entered).toHaveLength(1);

        const [raised] = await h.store.agentSettingService.save('worker', [{ name: 'concurrencyMaxRuns', value: 3 }]);

        await poll(h);
        await poll(h);
        expect(h.entered).toHaveLength(3);

        const [lowered] = await h.store.agentSettingService.save('worker', [{
            name: 'concurrencyMaxRuns',
            value: 1,
            revision: raised!.revision,
        }]);

        h.releases.get(h.entered[0]!)!();
        await poll(h);
        expect(h.entered).toHaveLength(3);

        await h.store.agentSettingService.save('worker', [{
            name: 'concurrencyMaxRuns',
            value: false,
            revision: lowered!.revision,
        }]);
        await poll(h);
        await poll(h);
        expect(h.entered).toHaveLength(6);
    });

    it('is read once per pass, and only while runs are queued', async () => {
        const h = harness();
        const find = vi.spyOn(h.store.agentSettingService, 'find');
        const engine = h.engine([h.agent('worker', 1), h.agent('other')]);

        await engine.start();
        await poll(h);
        expect(find).not.toHaveBeenCalled();

        await h.dispatch(engine);
        await h.settle();
        find.mockClear();
        await h.dispatch(engine);
        await h.dispatch(engine);
        await h.settle();
        find.mockClear();
        await poll(h);
        expect(find).toHaveBeenCalledTimes(1);
    });
});

describe('pinning', () => {
    it('writes the settings once: an engine that lost the run writes none, the next one takes what is stored', async () => {
        const w = setup();
        const agent = modelAgent({ model: 'code/m' });
        const { runService, agentSettingService } = w.services;
        const update = vi.spyOn(runService, 'update');
        const lost = w.engine([agent], { owner: 'lost' });
        const find = agentSettingService.find.bind(agentSettingService);
        let reads = 0;

        // between the read of the settings and their write another owner takes the run over
        vi.spyOn(agentSettingService, 'find').mockImplementation(async (...args) => {
            const settings = await find(...args);
            const { data: [run] } = await runService.find({ status: ['running'] });

            if (run && ++reads === 1) {
                await runService.update(run.id, { claim: undefined, status: 'queued' });
                await w.set('ops', { model: 'set/m' });
            }

            return settings;
        });
        await lost.start();

        const { runId } = await lost.dispatch(envelope);

        await lost.idle();

        const run = await runService.findOneOrFail(runId);
        const pins = update.mock.calls.filter(([, patch]) => patch.settings !== undefined);
        const landed = update.mock.settledResults.filter((result, i) => update.mock.calls[i]![1].settings && result.type === 'fulfilled');

        expect(run).toMatchObject({
            status: 'completed',
            output: 'set/m',
            settings: { model: 'set/m' },
        });
        expect(pins).toHaveLength(2);
        expect(landed).toHaveLength(1);
        expect(w.calls).toEqual(['set/m']);
    });

    it('a run recovered after its first execution keeps what it stored', async () => {
        const w = setup();
        const agent = modelAgent({ model: 'code/m' });
        const engine = w.engine([agent]);
        const { runId } = await engine.dispatch(envelope);

        await w.services.runService.update(runId, { settings: { model: 'star/m' } });
        await w.set('ops', { model: 'set/m' });
        await engine.start();
        await engine.idle();

        expect((await w.services.runService.findOneOrFail(runId)).output).toBe('star/m');
    });

    it('without the service nothing is read or stored', async () => {
        const w = setup();
        const engine = w.engine([modelAgent({ model: 'code/m' })], { services: { ...w.services, agentSettingService: undefined } });
        const find = vi.spyOn(w.services.agentSettingService, 'find');

        await w.set('ops', { model: 'set/m' });
        find.mockClear();

        const run = await w.run(engine);

        expect(run).toMatchObject({ status: 'completed', output: 'code/m' });
        expect(run).not.toHaveProperty('settings');
        expect((await engine.effectiveSettings()).get('ops')!.model).toEqual({ value: 'code/m', source: 'code' });
        expect(find).not.toHaveBeenCalled();
    });
});

describe('an agent without any model', () => {
    it('is refused, unless the engine takes one an operator can still set', async () => {
        const w = setup();

        expect(() => w.engine([modelAgent()])).toThrow('Agent "ops" has no model');

        const engine = w.engine([modelAgent()], { modelRequired: false });

        engine.checkAgent(modelAgent());
        expect(() => engine.checkAgent(modelAgent({ model: 'gone/m' }))).toThrow('gone/m');

        const failed = await w.run(engine);

        expect(failed).toMatchObject({ status: 'failed', error: { code: 'invalid_agent_definition' } });
        expect(failed.error!.message).toContain('Agent "ops" has no model');

        await w.set('ops', { model: 'set/m' });
        expect(await w.run(engine)).toMatchObject({ status: 'completed', output: 'set/m' });
    });
});

describe('effectiveSettings()', () => {
    it('gives each setting of the agent\'s kind with its source and what it overrides, in one read', async () => {
        const w = setup();
        const engine = w.engine([
            modelAgent({ model: 'code/m', budget: { maxSteps: 5, maxTokens: 100 } }),
            modelAgent({ name: 'plain' }),
            defineSimpleAgent({
                name: 'fan',
                run: () => 'ok',
                concurrencyMaxRuns: 2,
            }),
        ], { model: 'env/m' });

        await w.set('*', { model: 'star/m' });
        await w.set('ops', {
            model: 'set/m',
            maxTokens: false,
            concurrencyMaxRuns: 4,
        });
        await w.set('fan', { model: 'set/m', concurrencyMaxRuns: 1 });
        // no agent of this name: kept for one that comes later
        await w.set('gone', { model: 'set/m' });

        const find = vi.spyOn(w.services.agentSettingService, 'find');
        const effective = await engine.effectiveSettings();

        expect(find).toHaveBeenCalledTimes(1);
        expect(Object.fromEntries(effective)).toEqual({
            ops: {
                model: {
                    value: 'set/m',
                    source: 'setting',
                    overridden: 'code/m',
                },
                maxSteps: { value: 5, source: 'code' },
                maxTokens: {
                    value: false,
                    source: 'setting',
                    overridden: 100,
                },
                timeoutMs: { value: 900_000, source: 'default' },
                concurrencyMaxRuns: {
                    value: 4,
                    source: 'setting',
                    overridden: false,
                },
            },
            plain: {
                model: {
                    value: 'star/m',
                    source: 'default-setting',
                    overridden: 'env/m',
                },
                maxSteps: { value: 20, source: 'default' },
                maxTokens: { value: false, source: 'default' },
                timeoutMs: { value: 900_000, source: 'default' },
                concurrencyMaxRuns: { value: false, source: 'default' },
            },
            fan: {
                timeoutMs: { value: 900_000, source: 'default' },
                concurrencyMaxRuns: {
                    value: 1,
                    source: 'setting',
                    overridden: 2,
                },
            },
        });
        expect(Array.from((await engine.effectiveSettings([engine.getAgent('fan')!])).keys())).toEqual(['fan']);
    });

    it('settings do not touch the registry: a save cancels no run and an agent added later uses its settings', async () => {
        const w = setup();
        const agent = modelAgent({ model: 'code/m', tools: { ask } });
        const engine = w.engine([agent]);
        const waiting = await w.run(engine);

        await w.set('ops', { model: 'set/m' });
        await w.set('later', { model: 'star/m' });
        expect((await w.services.runService.findOneOrFail(waiting.id)).status).toBe('waiting');

        await engine.putAgent(modelAgent({ name: 'later', model: 'code/m' }));

        const { runId } = await engine.dispatch({ ...envelope, agent: 'later' });

        await engine.idle();
        expect((await w.services.runService.findOneOrFail(runId)).output).toBe('star/m');
    });
});
