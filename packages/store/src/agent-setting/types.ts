/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { AgentSettingRecord } from '@chamvi/core-kit';
import type { IEntityRepository } from '../entity/types.ts';

/** The stored agent settings, one row per agent and name. */
export interface IAgentSettingRepository extends IEntityRepository<AgentSettingRecord> {}
