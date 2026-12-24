/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { tool } from 'ai';
import type { ToolSet } from 'ai';
import {
    describe,
    expect,
    it,
} from 'vitest';
import { z } from 'zod';
import { InvalidAgentDefinitionError, defineEffectTool, defineTool } from '@chamvi/core';
import type { ToolContext } from '@chamvi/core';
import { wrapToolsForRun } from '../../../src/effect/wrap.ts';
import { retainedToolNames } from '../../../src/tool/helpers.ts';
import { createTestServices } from '../../utils/engine.ts';

const def = { inputSchema: z.object({}), execute: async () => 'ok' };

describe('retain', () => {
    it('keeps retain on the defined tool and through wrapToolsForRun', () => {
        const tools: ToolSet = {
            keep: defineTool({ ...def, retain: true }),
            plain: defineTool(def),
            off: defineTool({ ...def, retain: false }),
            effect: defineEffectTool({ ...def, retain: true }),
        };
        const ctx = { run: { runId: 'r1' } } as unknown as ToolContext;

        expect(retainedToolNames(tools)).toEqual(new Set(['keep', 'effect']));
        expect(retainedToolNames(wrapToolsForRun(tools, ctx, createTestServices().effectService, {}))).toEqual(new Set(['keep', 'effect']));
    });

    it('ignores a retain field on a tool that is not a chamvi tool', () => {
        const foreign = { ...tool(def), retain: true };

        expect(retainedToolNames({ foreign })).toEqual(new Set());
    });

    it.each(['yes', 1, null])('refuses a non-boolean retain: %j', (retain) => {
        for (const define of [defineTool, defineEffectTool]) {
            expect(() => define({ ...def, retain: retain as never })).toThrow(InvalidAgentDefinitionError);
            expect(() => define({ ...def, retain: retain as never })).toThrow('A tool\'s retain must be a boolean.');
        }
    });
});
