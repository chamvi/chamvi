/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { AgentSettingSource } from '../agent-setting/types.ts';
import type { Budget } from '../run/types.ts';

/** What a cron tick does while a run of the same subscription is active (as `@chamvi/channel-cron` defines it). */
export type ScheduleOverlap = 'skip' | 'queue-one' | 'allow';

/** An agent as `GET /agents` lists it. */
export type AgentSummary = {
    name: string;
    /**
     * The agent's `kind`: `simple` for a simple agent (defineSimpleAgent()),
     * `remote` for one a peer runs (defineRemoteAgent()), else `model`.
     */
    kind: 'model' | 'simple' | 'remote';
    /**
     * The agent's subscriptions: the channel name and the subscription id;
     * `hook` is the ready-made path of a subscription to a webhook channel
     * this app mounts.
     */
    channels: Array<{
        channel: string;
        id: string;
        hook?: string;
    }>;
    /** What a new run gets, the settings operators stored included. */
    budget: Budget;
    /** The runs it may have at once, a stored setting included; absent without a limit. */
    concurrencyMaxRuns?: number;
    /** The model a new run gets; absent for an agent without one (another kind, or nothing sets one). */
    model?: {
        /** `<provider>/<model id>`; for a model object of the code a label. */
        ref: string;
        /** `ref` is only a label: the code gives a model object. */
        object?: true;
        source: AgentSettingSource;
        /** What applies after a reset (a label like `ref`); only while a stored model applies. */
        overridden?: string;
    };
    /** Declared state collections. */
    state: string[];
    /** A private agent: reading its runs and state needs `chamvi_agent_read` for it. */
    private: boolean;
    /** A remote agent only: the peer that runs it and the agent's name there. */
    remote?: {
        peer: string;
        agent: string;
    };
};

/** An agent that failed to load, as `GET /agents` lists it next to the agents. */
export type AgentIssue = {
    agent: string;
    message: string;
    at: Date;
};

/** `GET /agents`: the agents, and their load issues, whose runs the caller may read. */
export type AgentListView = {
    data: AgentSummary[];
    issues: AgentIssue[];
};

/** A cron subscription as `GET /schedules` lists it (definitions only, not scheduler health). */
export type ScheduleSummary = {
    agent: string;
    /** The cron channel's name. */
    channel: string;
    /** The subscription id. */
    trigger: string;
    expression: string;
    timezone?: string;
    overlap: ScheduleOverlap;
    /** ISO time of the next fire after now. */
    nextAt: string;
};
