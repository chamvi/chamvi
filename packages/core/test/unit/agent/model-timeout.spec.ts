/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { describe, expect, it } from 'vitest';
import {
    InvalidAgentDefinitionError,
    defineModelAgent,
    defineRemoteAgent,
    defineSimpleAgent,
} from '@chamvi/core';
import type { AgentModelTimeout } from '@chamvi/core';

const base = { name: 'ops', instructions: 'You operate.' };

describe('agent modelTimeout', () => {
    it('accepts false, an empty object and every limit', () => {
        const values: (AgentModelTimeout | false)[] = [
            false,
            {},
            { firstChunkMs: false },
            { firstChunkMs: 1, chunkMs: 2 ** 31 - 1 },
        ];

        for (const modelTimeout of values) {
            expect(defineModelAgent({ ...base, modelTimeout }).definition.modelTimeout).toBe(modelTimeout);
        }
    });

    it.each([
        [{ firstChunkMs: 0 }, 'modelTimeout.firstChunkMs must be false or an integer from 1 to 2147483647'],
        [{ chunkMs: 1.5 }, 'modelTimeout.chunkMs must be false or an integer from 1 to 2147483647'],
        // a larger Node timer fires after 1 ms
        [{ chunkMs: 2 ** 31 }, 'modelTimeout.chunkMs must be false or an integer from 1 to 2147483647'],
        [{ chunkMs: true }, 'modelTimeout.chunkMs must be false or an integer from 1 to 2147483647'],
        [{ stepMs: 1 }, 'modelTimeout.stepMs is no modelTimeout option'],
        [true, 'modelTimeout must be an object or false'],
        [1000, 'modelTimeout must be an object or false'],
        [null, 'modelTimeout must be an object or false'],
    ])('refuses %j', (modelTimeout, message) => {
        const define = () => defineModelAgent({ ...base, modelTimeout: modelTimeout as never });

        expect(define).toThrow(InvalidAgentDefinitionError);
        expect(define).toThrow(message);
    });

    it('refuses it on a simple and a remote agent', () => {
        expect(() => defineSimpleAgent({
            name: 'fan',
            run: () => 'ok',
            modelTimeout: false as never,
        })).toThrow('"modelTimeout" is not allowed on a simple agent');
        expect(() => defineRemoteAgent({
            name: 'developer',
            peer: 'dev',
            modelTimeout: false as never,
        })).toThrow('"modelTimeout" is not allowed on a remote agent');
    });
});
