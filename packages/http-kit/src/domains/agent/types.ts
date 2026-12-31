/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type {
    AgentIssue,
    AgentListView,
    AgentSettingsBody,
    AgentSettingsView,
    AgentSummary,
    StartRunRequestBody,
    StartRunView,
} from '@chamvi/core-kit';
import type { APIRequestOptions, Wire } from '../types.ts';

export type AgentWire = AgentSummary;

export type AgentIssueWire = Wire<AgentIssue>;

/** `GET /agents`: the loaded agents and the ones that failed to load. */
export type AgentList = Wire<AgentListView>;

/** What a new run of an agent gets, per setting. */
export type AgentSettingsWire = Wire<AgentSettingsView>;

export interface IAgentAPI {
    getMany(options?: APIRequestOptions): Promise<AgentList>;
    /** `GET /agents/:name/settings`; needs `chamvi_agent_write`. */
    getSettings(name: string, options?: APIRequestOptions): Promise<AgentSettingsWire>;
    /** `PATCH /agents/:name/settings`: every change or none; 409 `agent_setting_changed` when one was changed since it was read. */
    saveSettings(name: string, body: AgentSettingsBody, options?: APIRequestOptions): Promise<AgentSettingsWire>;
    /** `POST /agents/:name/runs`: a run through the agent's `http.on()` subscription. */
    startRun(name: string, body: StartRunRequestBody, options?: APIRequestOptions): Promise<StartRunView>;
}
