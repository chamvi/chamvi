/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { InvalidAgentDefinitionError, defineModelAgent } from '@chamvi/core';
import { textModel } from '@chamvi/test-kit';
import { customProvider } from 'ai';
import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';
import {
    AppToken,
    configModule,
    createApp,
} from '@chamvi/app';
import type { IApp, IEngine } from '@chamvi/app';
import { TOKENS } from '../../utils/app.ts';
import { createTestDatabaseUrl, describePostgres } from '../../utils/database.ts';
import { createTempDir, writeTree } from '../../utils/folder.ts';
import { createRecordingLogger } from '../../utils/logger.ts';
import { freePort } from '../../utils/port.ts';

const MESSAGE = 'Agent "ops" has no model, so its runs fail: set one in the dashboard, on the agent or as the default (MODEL).';

const apps: IApp[] = [];

afterEach(async () => {
    await Promise.all(apps.splice(0).map((app) => app.stop()));
});

/** An app with one agent whose code names no model. */
function build() {
    const logger = createRecordingLogger();
    let engine: IEngine | undefined;
    const app = createApp({
        agents: [defineModelAgent({ name: 'ops', instructions: 'You operate.' })],
        models: { fake: customProvider({ languageModels: { m: textModel('from the setting') } }) },
        modules: [
            configModule({ logger }),
            {
                name: 'test:engine',
                async setup(container) {
                    container.registerMany(AppToken.LIFECYCLE_HOOKS, {
                        useValue: {
                            name: 'test:engine',
                            engineCreated(created: IEngine) {
                                engine = created;
                            },
                        },
                    });
                },
            },
        ],
    });

    apps.push(app);

    return {
        app,
        engine: () => engine!,
        warnings: () => logger.entries.filter((entry) => entry.level === 'warn').map((entry) => entry.msg),
    };
}

describe('an agent without a model on the memory store', () => {
    it('refuses the start and the check', async () => {
        const env = { TOKENS, DATABASE_URL: '' };

        await expect(build().app.start({ env, dev: true })).rejects.toBeInstanceOf(InvalidAgentDefinitionError);
        await expect(build().app.check({ env, dev: true })).rejects.toThrow('Agent "ops" has no model');
    });
});

describePostgres('an agent without a model on a database', () => {
    it('names a folder agent in the check and in the start', async () => {
        const dir = await createTempDir();

        try {
            await writeTree(dir.path, { 'folder/agent.ts': "export default { name: 'folder', definition: { instructions: 'v1' } };\n" });

            const env = {
                TOKENS,
                DATABASE_URL: await createTestDatabaseUrl(),
                PORT: String(await freePort()),
                READINESS_DELAY_MS: '0',
                AGENTS_DIR: dir.path,
            };
            const message = MESSAGE.replace('"ops"', '"folder"');
            const { app, warnings } = build();

            await app.start({ env });
            expect(warnings()).toEqual(expect.arrayContaining([MESSAGE, message]));
            expect((await build().app.check({ env })).issues.map((issue) => issue.message).toSorted()).toEqual([message, MESSAGE]);
            await app.stop();
        } finally {
            await dir.remove();
        }
    });

    it('starts with a warning and is a check issue until an operator sets one', async () => {
        const env = {
            TOKENS,
            DATABASE_URL: await createTestDatabaseUrl(),
            PORT: String(await freePort()),
            READINESS_DELAY_MS: '0',
        };

        // nothing is migrated yet, so nothing can be set either
        expect((await build().app.check({ env })).issues).toMatchObject([{ agent: 'ops', message: MESSAGE }]);
        expect(await build().app.check({ env: { ...env, MODEL: 'fake/m' } })).toEqual({ issues: [] });
        expect((await build().app.check({ env: { ...env, MODEL: 'gone/m' } })).issues).toMatchObject([{ agent: 'ops' }]);

        const first = build();

        await first.app.start({ env });
        expect(first.warnings()).toContain(MESSAGE);
        expect((await build().app.check({ env })).issues).toMatchObject([{ agent: 'ops', message: MESSAGE }]);

        await first.engine().agentSettingService!.save('ops', [{ name: 'model', value: 'fake/m' }]);

        const { runId } = await first.engine().dispatch({
            agent: 'ops',
            trigger: 'http',
            channel: 'http',
            payload: {},
        });

        await first.engine().idle();
        expect(await first.engine().getRun(runId)).toMatchObject({
            status: 'completed',
            output: 'from the setting',
            settings: { model: 'fake/m' },
        });
        expect(await build().app.check({ env })).toEqual({ issues: [] });
        await first.app.stop();

        const second = build();

        await second.app.start({ env });
        expect(second.warnings()).not.toContain(MESSAGE);
    });
});
