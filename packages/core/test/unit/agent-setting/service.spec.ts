/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { AGENT_SETTING_DEFAULT } from '@chamvi/core-kit';
import type { AgentSettingRecord } from '@chamvi/core-kit';
import { ErrorCode, ValidationError, httpStatusOf } from '@chamvi/errors';
import { MemoryAgentSettingRepository, MemoryRegistry } from '@chamvi/store-memory';
import {
    beforeEach,
    describe,
    expect,
    it,
} from 'vitest';
import { AgentSettingChangedError, AgentSettingService } from '../../../src/index.ts';
import type { AgentSettingChange, IAgentSettingService } from '../../../src/index.ts';
import { ControllableClock } from '../../utils/clock.ts';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

describe('AgentSettingService', () => {
    let clock: ControllableClock;
    let repository: MemoryAgentSettingRepository;
    let settings: IAgentSettingService;
    let errors: unknown[];

    beforeEach(() => {
        clock = new ControllableClock(1_000);
        errors = [];
        repository = new MemoryAgentSettingRepository({ registry: new MemoryRegistry() });
        settings = new AgentSettingService({
            repository,
            clock,
            onError: (error) => {
                errors.push(error);
            },
        });
    });

    it('stores settings with a fresh revision and the clock\'s time, and resolves the agent\'s settings by name', async () => {
        const saved = await settings.save('triager', [
            { name: 'model', value: 'openai/gpt-5' },
            { name: 'maxTokens', value: false },
        ], 'user:u1');

        const common = {
            agent: 'triager',
            updatedAt: new Date(1_000),
            updatedBy: 'user:u1',
        };

        expect(saved).toStrictEqual([
            {
                ...common,
                name: 'maxTokens',
                value: false,
                revision: expect.stringMatching(UUID),
            },
            {
                ...common,
                name: 'model',
                value: 'openai/gpt-5',
                revision: expect.stringMatching(UUID),
            },
        ]);
        expect(saved[0]!.revision).not.toBe(saved[1]!.revision);
        expect(await settings.find('triager')).toStrictEqual(saved);
    });

    it('finds the settings of one agent, or of every one by agent and name', async () => {
        expect(await settings.find()).toEqual([]);
        expect(await settings.find('triager')).toEqual([]);

        for (const agent of ['b', 'a-b', AGENT_SETTING_DEFAULT, 'a']) {
            await settings.save(agent, [{ name: 'model', value: 'p/m' }]);
        }

        await settings.save('a', [{ name: 'maxSteps', value: 3 }]);

        expect((await settings.find()).map(({ agent, name }) => `${agent}:${name}`))
            .toEqual(['*:model', 'a:maxSteps', 'a:model', 'a-b:model', 'b:model']);
        expect((await settings.find('a')).map(({ name }) => name)).toEqual(['maxSteps', 'model']);
    });

    it('replaces the setting that holds the revision, moves the revision and drops an absent updatedBy', async () => {
        const [first] = await settings.save('triager', [{ name: 'model', value: 'openai/gpt-5' }], 'user:u1');
        const { id } = (await repository.findOneBy({ agent: 'triager' }))!;

        clock.advance(500);

        const [second] = await settings.save('triager', [{
            name: 'model',
            value: 'xai/grok',
            revision: first!.revision,
        }]);

        expect(second).toStrictEqual({
            agent: 'triager',
            name: 'model',
            value: 'xai/grok',
            revision: expect.stringMatching(UUID),
            updatedAt: new Date(1_500),
        });
        expect(second!.revision).not.toBe(first!.revision);
        expect((await repository.findOneBy({ agent: 'triager' }))!.id).toBe(id);
    });

    it('null removes the setting that holds the revision; an absent one without a revision is no change', async () => {
        const [stored] = await settings.save('triager', [{ name: 'model', value: 'openai/gpt-5' }]);

        expect(await settings.save('triager', [
            {
                name: 'model',
                value: null,
                revision: stored!.revision,
            },
            { name: 'maxSteps', value: null },
        ])).toEqual([]);
    });

    it('refuses a change without a revision over a stored setting', async () => {
        const stored = await settings.save('triager', [{ name: 'model', value: 'openai/gpt-5' }]);

        for (const value of ['xai/grok', null]) {
            await expect(settings.save('triager', [{ name: 'model', value }])).rejects.toBeInstanceOf(AgentSettingChangedError);
        }

        expect(await settings.find('triager')).toStrictEqual(stored);
    });

    it('refuses a revision of a missing, a changed and a re-created setting', async () => {
        const change = (revision: string, value: string | null = 'xai/grok') => settings.save('triager', [{
            name: 'model',
            value,
            revision,
        }]);

        await expect(change('r0')).rejects.toBeInstanceOf(AgentSettingChangedError);
        await expect(change('r0', null)).rejects.toBeInstanceOf(AgentSettingChangedError);

        const [first] = await settings.save('triager', [{ name: 'model', value: 'openai/gpt-5' }]);
        const [second] = await change(first!.revision);

        await expect(change(first!.revision)).rejects.toBeInstanceOf(AgentSettingChangedError);
        await change(second!.revision, null);

        const recreated = await settings.save('triager', [{ name: 'model', value: 'xai/grok' }]);

        await expect(change(second!.revision)).rejects.toBeInstanceOf(AgentSettingChangedError);
        await expect(change(second!.revision, null)).rejects.toBeInstanceOf(AgentSettingChangedError);
        expect(await settings.find('triager')).toStrictEqual(recreated);
    });

    it('applies none of several changes when one conflicts', async () => {
        const stored = await settings.save('triager', [{ name: 'model', value: 'openai/gpt-5' }]);

        await expect(settings.save('triager', [
            { name: 'maxSteps', value: 3 },
            { name: 'model', value: 'xai/grok' },
            { name: 'timeoutMs', value: 5 },
        ])).rejects.toBeInstanceOf(AgentSettingChangedError);
        expect(await settings.find()).toStrictEqual(stored);
    });

    it('of concurrent saves of one name exactly one wins, of two names both do', async () => {
        const results = await Promise.allSettled(Array.from({ length: 8 }, (_, i) => settings.save('triager', [{ name: 'model', value: `p/m${i}` }])));
        const refused = results.filter((result) => result.status === 'rejected');

        expect(refused).toHaveLength(7);
        expect(refused.every((result) => result.reason instanceof AgentSettingChangedError)).toBe(true);

        await Promise.all([
            settings.save('triager', [{ name: 'maxSteps', value: 3 }]),
            settings.save('triager', [{ name: 'timeoutMs', value: 5 }]),
        ]);
        expect(await settings.find('triager')).toHaveLength(3);
    });

    it.each(['', 'Triager', 'a_b', '**', 'a'.repeat(65), undefined])('refuses the agent %j', async (agent) => {
        await expect(settings.save(agent as string, [{ name: 'model', value: 'p/m' }])).rejects.toBeInstanceOf(ValidationError);
    });

    it.each<[string, AgentSettingChange[]]>([
        ['triager', [{ name: 'instructions', value: 'x' }]],
        ['triager', [{ name: 'toString', value: 'x' }]],
        ['triager', [{ name: 'model', value: 'p/m' }, { name: 'model', value: 'p/n' }]],
        ['triager', [{ name: 'maxSteps', value: 3 }, { name: 'model', value: 'gpt-5' }]],
        [AGENT_SETTING_DEFAULT, [{ name: 'maxSteps', value: 3 }]],
    ])('refuses the changes of %s: %j', async (agent, changes) => {
        await expect(settings.save(agent, changes)).rejects.toBeInstanceOf(ValidationError);
        expect(await settings.find()).toEqual([]);
    });

    it('leaves out a stored setting this version cannot read, reports it once and lets a save replace or reset it', async () => {
        const insert = (record: Record<string, unknown>) => repository.save(repository.create({
            agent: 'triager',
            updatedAt: new Date(0),
            ...record,
        } as unknown as AgentSettingRecord));

        await insert({
            id: '1',
            name: 'temperature',
            value: 1,
            revision: 'r1',
        });
        await insert({
            id: '2',
            name: 'maxSteps',
            value: 'many',
            revision: 'r2',
        });

        expect(await settings.find()).toEqual([]);
        expect(await settings.find('triager')).toEqual([]);
        expect(errors).toHaveLength(2);
        expect(String(errors[0])).toContain('maxSteps');
        expect(String(errors[0])).not.toContain('many');

        expect(await settings.save('triager', [{ name: 'maxSteps', value: 3 }])).toMatchObject([{ name: 'maxSteps', value: 3 }]);

        // a name this version does not know can only be reset
        await expect(settings.save('triager', [{ name: 'temperature', value: 2 }])).rejects.toBeInstanceOf(ValidationError);
        await settings.save('triager', [{ name: 'temperature', value: null }]);
        expect(await repository.findOneBy({ id: '1' })).toBeNull();
    });

    it('a conflict is agent_setting_changed, answered 409', () => {
        const error = new AgentSettingChangedError('triager');

        expect(error.code).toBe(ErrorCode.AGENT_SETTING_CHANGED);
        expect(error.code).toBe('agent_setting_changed');
        expect(httpStatusOf(error)).toBe(409);
        expect(error.message).toContain('triager');
    });
});
