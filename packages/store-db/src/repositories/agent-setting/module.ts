/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { decodeAttributeValue, encodeAttributeValue } from 'repoly';
import type { DataSource, DeepPartial, EntityManager } from 'typeorm';
import type { IAgentSettingRepository } from '@chamvi/store';
import type { AgentSettingRecord } from '@chamvi/core-kit';
import { AgentSettingEntity } from '../../entities/index.ts';
import { EntityRepositoryAdapter } from '../../entity/module.ts';

function toAgentSettingEntity({ value, ...rest }: Partial<AgentSettingRecord>): DeepPartial<AgentSettingEntity> {
    return { ...rest, ...(value !== undefined && encodeAttributeValue(value)) } as DeepPartial<AgentSettingEntity>;
}

/** The setting of a row: its decoded value, whatever it is (the service checks it); a NULL `updated_by` is absent. */
function fromAgentSettingEntity({
    value,
    valueType,
    updatedBy,
    ...rest
}: AgentSettingEntity): AgentSettingRecord {
    return {
        ...rest,
        value: decodeAttributeValue(valueType, value),
        ...(updatedBy !== null && updatedBy !== undefined && { updatedBy }),
    } as AgentSettingRecord;
}

/** Agent settings in PostgreSQL, one row per agent and name. */
export class DatabaseAgentSettingRepository
    extends EntityRepositoryAdapter<AgentSettingRecord, AgentSettingEntity>
    implements IAgentSettingRepository {
    constructor(source: DataSource | EntityManager) {
        super(source.getRepository(AgentSettingEntity), {
            entity: 'agent_setting',
            alias: 'agentSetting',
            target: AgentSettingEntity,
            toEntity: toAgentSettingEntity,
            fromEntity: fromAgentSettingEntity,
        });
    }

    withManager(manager: EntityManager): this {
        return new DatabaseAgentSettingRepository(manager) as this;
    }
}
