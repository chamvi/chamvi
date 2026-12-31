/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { IAgentSettingRepository } from '@chamvi/store';
import type { AgentSettingRecord } from '@chamvi/core-kit';
import { MemoryEntityRepository } from '../../entity/module.ts';
import type { MemoryRepositoryOptions } from '../../entity/types.ts';

/** Agent settings in memory, one per agent and name. */
export class MemoryAgentSettingRepository extends MemoryEntityRepository<AgentSettingRecord> implements IAgentSettingRepository {
    constructor(options: MemoryRepositoryOptions) {
        super({
            entity: 'agent_setting',
            registry: options.registry,
            key: ['id'],
            unique: [['agent', 'name']],
            dates: ['updatedAt'],
        });
    }
}
