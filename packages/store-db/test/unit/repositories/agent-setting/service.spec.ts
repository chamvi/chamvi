/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { DataSource } from 'typeorm';
import {
    afterAll,
    beforeAll,
    beforeEach,
    expect,
    it,
} from 'vitest';
import { AgentSettingChangedError, AgentSettingService, systemClock } from '@chamvi/core';
import type { IAgentSettingService } from '@chamvi/core';
import { DatabaseAgentSettingRepository } from '../../../../src/repositories/agent-setting/index.ts';
import { createTestDataSource, describePostgres, truncateRepository } from '../../../utils/database.ts';

describePostgres('AgentSettingService on PostgreSQL', () => {
    let dataSource: DataSource;
    let settings: IAgentSettingService;

    beforeAll(async () => {
        dataSource = await createTestDataSource();
    });

    beforeEach(async () => {
        await truncateRepository(dataSource);
        settings = new AgentSettingService({
            repository: new DatabaseAgentSettingRepository(dataSource),
            clock: systemClock,
        });
    });

    afterAll(async () => {
        await dataSource.destroy();
    });

    const expectOneWinner = (results: PromiseSettledResult<unknown>[]) => {
        const refused = results.filter((result) => result.status === 'rejected');

        expect(refused).toHaveLength(results.length - 1);

        for (const result of refused) {
            expect(result.reason).toBeInstanceOf(AgentSettingChangedError);
        }
    };

    it('resolves from save what the next read returns, each value with its type', async () => {
        const saved = await settings.save('triager', [
            { name: 'model', value: 'openai/gpt-5' },
            { name: 'maxTokens', value: false },
            { name: 'maxSteps', value: 40 },
        ], 'user:u1');

        expect(saved.map(({ name, value }) => [name, value])).toEqual([['maxSteps', 40], ['maxTokens', false], ['model', 'openai/gpt-5']]);
        expect(saved).toStrictEqual(await settings.find('triager'));

        const replaced = await settings.save('triager', [{
            name: 'maxTokens',
            value: 5,
            revision: saved[1]!.revision,
        }]);

        expect(replaced[1]).toMatchObject({ name: 'maxTokens', value: 5 });
        expect(replaced[1]).not.toHaveProperty('updatedBy');
        expect(await settings.find()).toStrictEqual(replaced);
    });

    it('applies none of several changes when one conflicts', async () => {
        const stored = await settings.save('triager', [{ name: 'model', value: 'p/m' }]);

        await expect(settings.save('triager', [
            { name: 'maxSteps', value: 3 },
            { name: 'model', value: 'p/n' },
        ])).rejects.toBeInstanceOf(AgentSettingChangedError);
        expect(await settings.find()).toStrictEqual(stored);
    });

    it('of concurrent first saves of one name exactly one wins, with its other changes', async () => {
        expectOneWinner(await Promise.allSettled(Array.from({ length: 8 }, (_, i) => settings.save('triager', [
            { name: 'model', value: `p/m${i}` },
            { name: 'maxSteps', value: i + 1 },
        ]))));

        const [steps, model] = await settings.find();

        expect(model!.value).toBe(`p/m${Number(steps!.value) - 1}`);
    });

    it('of concurrent saves and removals of one revision exactly one wins', async () => {
        const [stored] = await settings.save('*', [{ name: 'model', value: 'p/m' }]);

        expectOneWinner(await Promise.allSettled(Array.from({ length: 8 }, (_, i) => settings.save('*', [{
            name: 'model',
            value: i % 2 === 0 ? `p/m${i}` : null,
            revision: stored!.revision,
        }]))));
    });

    it('concurrent saves of two names both win', async () => {
        await Promise.all([
            settings.save('triager', [{ name: 'maxSteps', value: 3 }]),
            settings.save('triager', [{ name: 'timeoutMs', value: 5 }]),
        ]);

        expect(await settings.find('triager')).toHaveLength(2);
    });
});
