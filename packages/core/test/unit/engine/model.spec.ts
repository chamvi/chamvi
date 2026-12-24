/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';
import {
    InvalidAgentDefinitionError,
    defineModelAgent,
    defineSimpleAgent,
    resolveContextWindow,
} from '@chamvi/core';
import type {
    IEngine,
    IModelResolver,
    ModelAgentDefinition,
    ModelRef,
} from '@chamvi/core';
import { ControllableClock } from '../../utils/clock.ts';
import { mockModel } from '../../utils/mock-model.ts';
import type { MockResponse } from '../../utils/mock-model.ts';
import { createTestEngine, createTestServices } from '../../utils/engine.ts';

const engines: IEngine[] = [];

afterEach(() => {
    for (const e of engines) {
        e.stop();
    }

    engines.length = 0;
});

const text = (t: string): MockResponse => ({ parts: [{ type: 'text', text: t }] });

function resolver(resolve: (ref: string) => ReturnType<IModelResolver['resolve']>) {
    const resolved: string[] = [];
    const models: IModelResolver = {
        check: () => {},
        resolve: (ref) => {
            resolved.push(ref);

            return resolve(ref);
        },
    };

    return { models, resolved };
}

async function runAgent(options: {
    model?: ModelRef,
    default?: ModelRef,
    models?: IModelResolver
}) {
    const clock = new ControllableClock(new Date(1_000_000));
    const store = createTestServices({ clock });
    const agent = defineModelAgent({
        name: 'ops',
        instructions: 'You operate.',
        ...(options.model === undefined ? {} : { model: options.model }),
    });
    const engine = createTestEngine({
        services: store,
        agents: [agent],
        clock,
        claimTtlMs: 30,
        model: options.default,
        models: options.models,
        onError: () => {},
    });

    engines.push(engine);
    await engine.start();

    const { runId } = await engine.dispatch({
        agent: 'ops',
        trigger: 'http',
        channel: 'http',
        payload: {},
    });

    await engine.idle();

    return {
        run: await store.runService.findOne(runId),
        steps: await store.stepService.find(runId),
    };
}

describe('model resolution at execution start', () => {
    it('a string ref runs what the resolver returns', async () => {
        const { models, resolved } = resolver(() => mockModel([text('ok')]));
        const { run } = await runAgent({ model: 'router/cc/claude-opus-4-6', models });

        expect(run?.status).toBe('completed');
        expect(run?.output).toBe('ok');
        expect(resolved).toEqual(['router/cc/claude-opus-4-6']);
    });

    it('an agent without model runs the default', async () => {
        const { models, resolved } = resolver(() => mockModel([text('default')]));
        const { run } = await runAgent({ default: 'openai/gpt-5', models });

        expect(run?.status).toBe('completed');
        expect(run?.output).toBe('default');
        expect(resolved).toEqual(['openai/gpt-5']);
    });

    it('an agent without model runs a default model object', async () => {
        const { run } = await runAgent({ default: mockModel([text('object')]) });

        expect(run?.status).toBe('completed');
        expect(run?.output).toBe('object');
    });

    it('a throwing resolve() fails the run before any model call', async () => {
        const { models } = resolver(() => {
            throw new Error('No such model: router/missing');
        });
        const { run, steps } = await runAgent({ model: 'router/missing', models });

        expect(run?.status).toBe('failed');
        expect(run?.error?.code).toBe('invalid_agent_definition');
        expect(run?.error?.message).toBe('Model "router/missing" could not be resolved: No such model: router/missing');
        expect(steps.filter((s) => s.kind === 'llm')).toHaveLength(0);
    });

    it('an object ref never reaches the resolver', async () => {
        const { models, resolved } = resolver(() => mockModel([text('wrong')]));
        const { run } = await runAgent({
            model: mockModel([text('own')]),
            default: 'openai/gpt-5',
            models,
        });

        expect(run?.status).toBe('completed');
        expect(run?.output).toBe('own');
        expect(resolved).toEqual([]);
    });

    it('without a resolver an object runs and a string never reaches a run', async () => {
        const { run } = await runAgent({ model: mockModel([text('plain')]) });

        expect(run?.status).toBe('completed');
        expect(run?.output).toBe('plain');
        await expect(runAgent({ model: 'anthropic/m' })).rejects.toThrow(
            'Agent "ops" uses the model string "anthropic/m", but the engine has no model resolver (EngineOptions.models); pass a LanguageModel object.',
        );
    });
});

describe('context window', () => {
    const agentOf = (extra: Partial<ModelAgentDefinition>) => defineModelAgent({
        name: 'ops',
        instructions: 'You operate.',
        ...extra,
    });

    it('resolves the window: agent option, then the resolver by the effective model string', () => {
        const models: IModelResolver = {
            check: () => {},
            resolve: () => mockModel([]),
            contextWindow: (ref) => (ref === 'p/default' ? 1_000 : undefined),
        };
        const options = { model: 'p/default', models };

        expect(resolveContextWindow(agentOf({ context: { contextWindow: 500 } }), options)).toBe(500);
        expect(resolveContextWindow(agentOf({}), options)).toBe(1_000);
        expect(resolveContextWindow(agentOf({ context: {} }), options)).toBe(1_000);
        expect(resolveContextWindow(agentOf({ model: 'p/other' }), options)).toBeUndefined();
        expect(resolveContextWindow(agentOf({ context: false }), options)).toBeUndefined();
        // an object has a window only through the agent option
        expect(resolveContextWindow(agentOf({ model: mockModel([]) }), options)).toBeUndefined();
        expect(resolveContextWindow(agentOf({ model: mockModel([]), context: { contextWindow: 500 } }), options)).toBe(500);
        expect(resolveContextWindow(defineSimpleAgent({ name: 'fan', run: () => 'ok' }), options)).toBeUndefined();
        // no resolver, or one that knows no window
        expect(resolveContextWindow(agentOf({}), { model: 'p/default' })).toBeUndefined();
        expect(resolveContextWindow(agentOf({}), { model: 'p/default', models: resolver(() => mockModel([])).models })).toBeUndefined();
    });

    it('checks a string summaryModel through the resolver at registration', () => {
        const models: IModelResolver = {
            check: (ref, agent) => {
                if (ref.startsWith('unknown/')) {
                    throw new InvalidAgentDefinitionError(`Agent "${agent}" uses an unknown provider.`);
                }
            },
            resolve: () => mockModel([]),
        };
        const register = (summaryModel: ModelRef, resolved?: IModelResolver) => createTestEngine({
            services: createTestServices({ clock: new ControllableClock(new Date(0)) }),
            agents: [agentOf({ model: mockModel([]), context: { summaryModel } })],
            models: resolved,
        });

        expect(() => register('unknown/x', models)).toThrow(InvalidAgentDefinitionError);
        expect(() => register('unknown/x', models)).toThrow('Agent "ops" uses an unknown provider.');
        expect(() => register('known/x', models)).not.toThrow();
        expect(() => register(mockModel([]))).not.toThrow();
        expect(() => register('known/x')).toThrow(
            'Agent "ops" uses the model string "known/x", but the engine has no model resolver (EngineOptions.models); pass a LanguageModel object.',
        );
    });
});
