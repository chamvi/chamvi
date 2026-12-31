/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { EntityConflictError } from '@chamvi/errors';
import { defineQuery } from '@rapiq/core';
import {
    beforeEach,
    describe,
    expect,
    it,
} from 'vitest';
import type { IAgentSettingRepository } from '@chamvi/store';
import type { AgentSetting, AgentSettingRecord } from '@chamvi/core-kit';
import { testUuid } from '../fixture/helpers.ts';
import type { AgentSettingRepositoryContractInput } from './types.ts';

function record(agent: string, name: AgentSetting['name'] = 'model', overrides: Partial<AgentSettingRecord> = {}): AgentSettingRecord {
    return {
        id: testUuid(`${agent.slice(0, 3)}:${name.slice(0, 12)}`),
        agent,
        name,
        value: 'openai/gpt-5',
        revision: testUuid(`rev:${agent.slice(0, 11)}`),
        updatedAt: new Date(1_000),
        updatedBy: 'user:u1',
        ...overrides,
    };
}

async function insert(settings: IAgentSettingRepository, value: AgentSettingRecord): Promise<AgentSettingRecord> {
    return settings.save(settings.create(value));
}

/**
 * The storage behaviour of an `IAgentSettingRepository`: settings stored
 * as given with the type of their value, one row per agent and name, an
 * absent `updatedBy`, code-point order, copies, and concurrent first saves.
 */
export function describeAgentSettingRepositoryContract(input: AgentSettingRepositoryContractInput): void {
    describe(`agent setting repository contract: ${input.name}`, () => {
        let settings: IAgentSettingRepository;

        beforeEach(async () => {
            settings = await input.create();
        });

        it.each<[AgentSetting['name'], AgentSetting['value']]>([
            ['model', 'litellm/anthropic/claude-opus-5-6'],
            ['model', `p/${'m'.repeat(253)}`],
            ['model', 'false/1'],
            ['maxTokens', false],
            ['maxTokens', 1],
            ['timeoutMs', 2_147_483_647],
        ])('stores %s with the type of its value (%j); save resolves the next read', async (name, value) => {
            const saved = await insert(settings, record('*', name, { value }));

            expect(saved).toStrictEqual(record('*', name, { value }));
            expect(await settings.findOneBy({ agent: '*', name })).toStrictEqual(saved);
            expect(await settings.findOneById(saved.id)).toStrictEqual(saved);
        });

        it('changes the type of a stored value', async () => {
            await insert(settings, record('a', 'maxTokens', { value: 5 }));
            await settings.transaction(async (repository) => {
                const stored = (await repository.findOneBy({ agent: 'a', name: 'maxTokens' }))!;

                await repository.save(repository.merge(stored, { value: false }));
            });

            expect((await settings.findOneBy({ agent: 'a', name: 'maxTokens' }))!.value).toBe(false);
        });

        it('holds the longest agent name, and reads an unknown one or a malformed id as null', async () => {
            const value = record('a'.repeat(64));

            expect(await insert(settings, value)).toStrictEqual(value);
            expect(await settings.findOneBy({ agent: 'missing' })).toBeNull();
            expect(await settings.findOneById(testUuid('missing'))).toBeNull();
            expect(await settings.findOneById('not-a-uuid')).toBeNull();
        });

        it('leaves out an absent updatedBy, and clears a stored one', async () => {
            const anonymous = record('a');

            delete anonymous.updatedBy;

            expect(await insert(settings, anonymous)).toStrictEqual(anonymous);
            expect(await settings.findOneBy({ agent: 'a' })).toStrictEqual(anonymous);

            await insert(settings, record('b'));
            await settings.transaction(async (repository) => {
                const stored = (await repository.findOneBy({ agent: 'b' }))!;

                await repository.save(repository.merge(stored, { updatedBy: undefined }));
            });

            const cleared = record('b');

            delete cleared.updatedBy;

            expect(await settings.findOneBy({ agent: 'b' })).toEqual(cleared);
        });

        it('a second row of an agent and name is EntityConflictError and leaves the stored one; another name or agent is its own row', async () => {
            await insert(settings, record('a'));

            await expect(insert(settings, record('a', 'model', { id: testUuid('other'), value: 'xai/grok' })))
                .rejects.toBeInstanceOf(EntityConflictError);
            await insert(settings, record('a', 'maxSteps', { value: 3 }));
            await insert(settings, record('b'));

            expect(await settings.findOneBy({ agent: 'a', name: 'model' })).toStrictEqual(record('a'));
            expect(await settings.findManyBy({ agent: 'a' })).toHaveLength(2);
        });

        it('remove deletes the row; the other rows stay', async () => {
            await insert(settings, record('a'));
            await insert(settings, record('a', 'maxSteps', { value: 3 }));

            await settings.remove((await settings.findOneBy({ agent: 'a', name: 'model' }))!);

            expect(await settings.findManyBy({ agent: 'a' })).toStrictEqual([record('a', 'maxSteps', { value: 3 })]);
        });

        it('sorts by agent and name in code-point order', async () => {
            for (const agent of ['b', 'a-b', 'a', '*', 'a1']) {
                await insert(settings, record(agent));
            }

            await insert(settings, record('a', 'maxSteps', { value: 3 }));

            const { data, meta } = await settings.findMany(defineQuery({ sorts: { agent: 'ASC', name: 'ASC' } }));

            expect(data.map(({ agent, name }) => `${agent}:${name}`))
                .toEqual(['*:model', 'a:maxSteps', 'a:model', 'a-b:model', 'a1:model', 'b:model']);
            expect(meta.total).toBe(6);
        });

        it('copies values in and out', async () => {
            const value = record('a');

            await insert(settings, value);
            value.updatedAt.setTime(0);

            const read = (await settings.findOneBy({ agent: 'a' }))!;

            expect(read).toStrictEqual(record('a'));
            read.value = 'evil';
            read.updatedAt.setTime(0);
            expect(await settings.findOneBy({ agent: 'a' })).toStrictEqual(record('a'));
        });

        it('of concurrent first saves of one agent and name exactly one lands, the others are EntityConflictError', async () => {
            const results = await Promise.allSettled(Array.from({ length: 10 }, (_, i) => insert(settings, record('a', 'model', {
                id: testUuid(`a${i}`),
                value: `p/m${i}`,
            }))));
            const refused = results.filter((result) => result.status === 'rejected');

            expect(refused).toHaveLength(9);

            for (const result of refused) {
                expect(result.reason).toBeInstanceOf(EntityConflictError);
            }

            expect(await settings.findManyBy({ agent: 'a' })).toHaveLength(1);
        });
    });
}
