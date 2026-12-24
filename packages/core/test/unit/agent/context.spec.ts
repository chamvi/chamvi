/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    describe,
    expect,
    expectTypeOf,
    it,
} from 'vitest';
import {
    InvalidAgentDefinitionError,
    defineModelAgent,
    defineRemoteAgent,
    defineSimpleAgent,
} from '@chamvi/core';
import type {
    AgentContextOptions,
    ModelAgentDefinition,
    RemoteAgentDefinition,
    SimpleAgentDefinition,
} from '@chamvi/core';
import { mockModel } from '../../utils/mock-model.ts';

const base = { name: 'ops', instructions: 'You operate.' };

describe('agent context options', () => {
    it('accepts context false, an empty object and every field', () => {
        const contexts: (AgentContextOptions | false)[] = [
            false,
            {},
            {
                contextWindow: 200_000,
                thresholdPercent: 1,
                keepRecent: 1,
                summaryModel: 'anthropic/m',
            },
            { summaryModel: mockModel([]) },
        ];

        for (const context of contexts) {
            expect(defineModelAgent({ ...base, context }).definition.context).toBe(context);
        }

        expect(defineModelAgent(base).definition).not.toHaveProperty('context');
    });

    it.each([
        [{ contextWindow: 0 }, 'context.contextWindow must be a positive integer'],
        [{ contextWindow: 1.5 }, 'context.contextWindow must be a positive integer'],
        [{ thresholdPercent: 90 }, 'context.thresholdPercent must be a number above 0 and at most 1'],
        [{ thresholdPercent: 0 }, 'context.thresholdPercent must be a number above 0 and at most 1'],
        [{ thresholdPercent: NaN }, 'context.thresholdPercent must be a number above 0 and at most 1'],
        [{ keepRecent: 0 }, 'context.keepRecent must be an integer of at least 1'],
        [{ summaryModel: '' }, 'context.summaryModel must be a non-empty model string or a LanguageModel'],
        [{ window: 1 }, 'context.window is no context option'],
        [true, 'context must be an object or false'],
        [null, 'context must be an object or false'],
        [[], 'context must be an object or false'],
    ])('refuses context %j', (context, message) => {
        expect(() => defineModelAgent({ ...base, context: context as never })).toThrow(InvalidAgentDefinitionError);
        expect(() => defineModelAgent({ ...base, context: context as never })).toThrow(message);
    });

    it('keeps a boolean promptCache and refuses any other value', () => {
        expect(defineModelAgent({ ...base, promptCache: false }).definition.promptCache).toBe(false);
        expect(defineModelAgent({ ...base, promptCache: true }).definition.promptCache).toBe(true);
        expect(() => defineModelAgent({ ...base, promptCache: 'yes' as never })).toThrow(InvalidAgentDefinitionError);
        expect(() => defineModelAgent({ ...base, promptCache: 'yes' as never })).toThrow('promptCache must be a boolean');
    });

    it.each([
        ['context', {}],
        ['context', false],
        ['promptCache', true],
        ['promptCache', false],
    ])('refuses %s: %j on a simple and a remote agent', (field, value) => {
        const simple = {
            name: 'fan',
            run: () => 'ok',
            [field]: value,
        } as unknown as SimpleAgentDefinition;
        const remote = {
            name: 'developer',
            peer: 'dev',
            [field]: value,
        } as unknown as RemoteAgentDefinition;

        expect(() => defineSimpleAgent(simple)).toThrow(InvalidAgentDefinitionError);
        expect(() => defineSimpleAgent(simple)).toThrow(`"${field}" is not allowed on a simple agent`);
        expect(() => defineRemoteAgent(remote)).toThrow(InvalidAgentDefinitionError);
        expect(() => defineRemoteAgent(remote)).toThrow(`"${field}" is not allowed on a remote agent`);
    });

    it('types the options on a model agent only', () => {
        expectTypeOf<ModelAgentDefinition['context']>().toEqualTypeOf<AgentContextOptions | false | undefined>();
        expectTypeOf<ModelAgentDefinition['promptCache']>().toEqualTypeOf<boolean | undefined>();
        expectTypeOf<SimpleAgentDefinition['context']>().toEqualTypeOf<undefined>();
        expectTypeOf<RemoteAgentDefinition['context']>().toEqualTypeOf<undefined>();
    });
});
