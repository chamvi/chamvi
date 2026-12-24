/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type {
    AgentIssue,
    AgentListView,
    AgentSummary,
    StartRunRequestBody,
    StartRunView,
} from '@chamvi/core-kit';
import type { APIRequestOptions, Wire } from '../types.ts';

export type AgentWire = AgentSummary;

export type AgentIssueWire = Wire<AgentIssue>;

/** `GET /agents`: the loaded agents and the ones that failed to load. */
export type AgentList = Wire<AgentListView>;

export interface IAgentAPI {
    getMany(options?: APIRequestOptions): Promise<AgentList>;
    /** `POST /agents/:name/runs`: a run through the agent's `http.on()` subscription. */
    startRun(name: string, body: StartRunRequestBody, options?: APIRequestOptions): Promise<StartRunView>;
}
