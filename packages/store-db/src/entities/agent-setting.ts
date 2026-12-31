/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    Column,
    Entity,
    Index,
    PrimaryColumn,
} from 'typeorm';
import { TableName } from './constants.ts';

/** One value per row, stored as text with its type, as an authup attribute. */
@Entity({ name: TableName.AGENT_SETTINGS })
@Index(['agent', 'name'], { unique: true })
export class AgentSettingEntity {
    @PrimaryColumn({ type: 'uuid', update: false })
    id!: string;

    /** An agent name or `*`; no foreign key: agents live in code. */
    @Column({
        name: 'agent',
        type: 'varchar',
        length: 64,
        collation: 'C',
    })
    agent!: string;

    @Column({
        name: 'name',
        type: 'varchar',
        length: 64,
        collation: 'C',
    })
    name!: string;

    @Column({ name: 'value', type: 'text' })
    value!: string;

    @Column({
        name: 'value_type',
        type: 'varchar',
        length: 16,
    })
    valueType!: string;

    @Column({ name: 'revision', type: 'uuid' })
    revision!: string;

    @Column({ name: 'updated_at', type: 'timestamp with time zone' })
    updatedAt!: Date;

    /** Unbounded: an invoker's id has no length limit. */
    @Column({
        name: 'updated_by',
        type: 'text',
        nullable: true,
    })
    updatedBy!: string | null;
}
