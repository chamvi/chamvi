/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { randomUUID } from 'node:crypto';
import { EntityConflictError, ValidationError } from '@chamvi/errors';
import { defineQuery } from '@rapiq/core';
import { uuidv7 } from 'uuidv7';
import type { IAgentSettingRepository } from '@chamvi/store';
import type { AgentSetting, AgentSettingRecord } from '@chamvi/core-kit';
import type { IClock } from '../clock/index.ts';
import { AgentSettingChangedError } from '../errors/index.ts';
import { assertAgentSettingChanges } from './asserts.ts';
import { UNREADABLE_SETTINGS_MAX } from './constants.ts';
import { readAgentSetting } from './helpers.ts';
import type { AgentSettingChange, AgentSettingServiceContext, IAgentSettingService } from './types.ts';

/**
 * What operators set of agents, over an `IAgentSettingRepository`. The
 * revision is random, never a counter: one would start again after a delete
 * and create, and a stale writer would match it.
 */
export class AgentSettingService implements IAgentSettingService {
    protected repository: IAgentSettingRepository;

    protected clock: IClock;

    protected onError: (error: unknown) => void;

    /** The revisions of the unreadable settings already reported. */
    protected unreadable = new Set<string>();

    constructor(ctx: AgentSettingServiceContext) {
        this.repository = ctx.repository;
        this.clock = ctx.clock;
        this.onError = ctx.onError ?? (() => {});
    }

    async find(agent?: string): Promise<AgentSetting[]> {
        const { data } = await this.repository.findMany(defineQuery<AgentSettingRecord>({
            ...(agent !== undefined && { filters: { agent } }),
            sorts: { agent: 'ASC', name: 'ASC' },
        }));

        return data.flatMap((record) => {
            const setting = readAgentSetting(record);

            if (!setting) {
                this.reportUnreadable(record);
            }

            return setting ?? [];
        });
    }

    async save(agent: string, changes: AgentSettingChange[], updatedBy?: string): Promise<AgentSetting[]> {
        assertAgentSettingChanges(agent, changes);

        // one lock order for every writer
        const ordered = changes.toSorted((a, b) => (a.name < b.name ? -1 : 1));

        try {
            await this.repository.transaction((repository) => this.apply(repository, agent, ordered, updatedBy));
        } catch (error) {
            // another first save of one of the names
            if (error instanceof EntityConflictError) {
                throw new AgentSettingChangedError(agent);
            }

            throw error;
        }

        return this.find(agent);
    }

    /** Locks and checks every row before the first write. */
    protected async apply(
        repository: IAgentSettingRepository,
        agent: string,
        changes: AgentSettingChange[],
        updatedBy: string | undefined,
    ): Promise<void> {
        const stored: (AgentSettingRecord | null)[] = [];

        for (const { name, revision } of changes) {
            const record = await repository.findOneBy({ agent, name: name as AgentSetting['name'] });

            // an unreadable one counts as absent, as find() shows it, so an operator can replace it
            if ((record && readAgentSetting(record))?.revision !== revision) {
                throw new AgentSettingChangedError(agent);
            }

            stored.push(record);
        }

        const updatedAt = new Date(this.clock.now());

        for (const [index, { name, value }] of changes.entries()) {
            const record = stored[index];

            if (value === null) {
                if (record) {
                    await repository.remove(record);
                }

                continue;
            }

            const values = {
                value,
                revision: randomUUID(),
                updatedAt,
                updatedBy,
            };

            await repository.save(record ?
                repository.merge(record, values) :
                repository.create({
                    id: uuidv7(),
                    agent,
                    name: name as AgentSetting['name'],
                    ...values,
                }));
        }
    }

    protected reportUnreadable({
        agent,
        name,
        revision,
    }: AgentSettingRecord): void {
        if (this.unreadable.has(revision)) {
            return;
        }

        if (this.unreadable.size >= UNREADABLE_SETTINGS_MAX) {
            this.unreadable.clear();
        }

        this.unreadable.add(revision);
        this.onError(new ValidationError(`The stored setting "${name}" of "${agent}" is ignored: this version cannot read it.`));
    }
}
