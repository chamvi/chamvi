/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    mkdtemp,
    rm,
    writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineModelAgent, defineSimpleAgent } from '@chamvi/core';
import type { Agent, ModelAgentDefinition } from '@chamvi/core';
import { ControllableClock, textModel } from '@chamvi/test-kit';
import { customProvider } from 'ai';
import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
} from 'vitest';
import { AppToken, configModule, engineModule } from '@chamvi/app';
import type { AppMode } from '@chamvi/app';
import { unknownContextWindowMessage } from '../../../../src/modules/engine/module.ts';
import { buildHarness } from '../../../utils/harness.ts';
import type { Harness } from '../../../utils/harness.ts';
import { createRecordingLogger } from '../../../utils/logger.ts';
import { createTestStore, storeModuleOf } from '../../../utils/store.ts';

const REF = 'fake/m';

function agentOf(name: string, extra: Partial<ModelAgentDefinition> = {}): Agent {
    return defineModelAgent({
        name,
        instructions: name,
        model: REF,
        ...extra,
    });
}

describe('context window warning', () => {
    let harnesses: Harness[] = [];
    let dir: string;

    beforeEach(async () => {
        dir = await mkdtemp(join(tmpdir(), 'chamvi-window-'));
    });

    afterEach(async () => {
        await Promise.all(harnesses.map((harness) => harness.stop()));
        harnesses = [];
        await rm(dir, { recursive: true, force: true });
    });

    async function boot(agents: Agent[], options: {
        mode?: AppMode,
        check?: boolean,
        model?: string,
        file?: unknown
    } = {}) {
        const clock = new ControllableClock(new Date('2026-12-24T00:00:00Z'));
        const logger = createRecordingLogger(clock);
        const env: Record<string, string> = {};

        if (options.file !== undefined) {
            env.CONFIG_FILE = join(dir, 'chamvi.json');
            await writeFile(env.CONFIG_FILE, JSON.stringify(options.file));
        }

        const harness = buildHarness({
            ...(options.mode !== undefined && { mode: options.mode }),
            ...(options.check !== undefined && { check: options.check }),
            ...(options.model !== undefined && { model: options.model }),
            env,
            agents,
            models: { fake: customProvider({ languageModels: { m: textModel(), known: textModel() } }) },
            modules: [
                configModule({ clock, logger }),
                storeModuleOf(createTestStore()),
                engineModule(),
            ],
        });

        harnesses.push(harness);
        await harness.setup();

        return {
            harness,
            engine: harness.container.resolve(AppToken.ENGINE),
            warnings: () => logger.entries.filter((entry) => entry.level === 'warn').map((entry) => entry.msg),
        };
    }

    it('names the config file setting and the agent option, or the agent option alone without a model string', () => {
        expect(unknownContextWindowMessage('ops', 'anthropic/m')).toBe(
            'Agent "ops": no context window is known for its model, so its runs are compacted only after a call overflowed it. ' +
            'Set modelSettings["anthropic/m"].contextWindow in chamvi.json or context.contextWindow on the agent.',
        );
        expect(unknownContextWindowMessage('ops')).toBe(
            'Agent "ops": no context window is known for its model, so its runs are compacted only after a call overflowed it. ' +
            'Set context.contextWindow on the agent.',
        );
    });

    it('warns once per agent without a known context window', async () => {
        const { engine, warnings } = await boot([
            agentOf('unknown'),
            agentOf('default', { model: undefined }),
            agentOf('object', { model: textModel() }),
            agentOf('off', { context: false }),
            agentOf('own', { context: { contextWindow: 1_000 } }),
            agentOf('known', { model: 'fake/known' }),
            defineSimpleAgent({ name: 'simple', run: () => 'ok' }),
        ], { model: REF, file: { modelSettings: { 'fake/known': { contextWindow: 1_000 } } } });
        const expected = [
            unknownContextWindowMessage('unknown', REF),
            unknownContextWindowMessage('default', REF),
            unknownContextWindowMessage('object'),
        ];

        expect(warnings()).toEqual(expected);

        // a new agent warns, a known one does not, a replaced one that warned stays quiet
        await engine.putAgent(agentOf('later'));
        await engine.putAgent(agentOf('later-known', { model: 'fake/known' }));
        await engine.putAgent(agentOf('unknown'));
        expected.push(unknownContextWindowMessage('later', REF));
        expect(warnings()).toEqual(expected);

        // a replacement that loses its window warns, a removal does not
        await engine.putAgent(agentOf('own'));
        await engine.removeAgent('later');
        expected.push(unknownContextWindowMessage('own', REF));
        expect(warnings()).toEqual(expected);
    });

    it.each([
        ['a job', { mode: 'job' }],
        ['a check', { check: true }],
    ] as const)('stays quiet in %s', async (_, options) => {
        const { warnings } = await boot([agentOf('unknown')], options);

        expect(warnings()).toEqual([]);
    });

    it('stops listening on teardown', async () => {
        const {
            harness,
            engine,
            warnings,
        } = await boot([]);

        await harness.stop();
        await engine.putAgent(agentOf('later'));

        expect(warnings()).toEqual([]);
    });
});
