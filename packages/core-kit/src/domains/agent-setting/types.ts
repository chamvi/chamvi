/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { AgentSettingName } from './constants.ts';

/** The values operators set of one agent; an absent one follows the code. */
export type AgentSettings = {
    /** `<provider>/<model id>`. */
    model?: string;
    maxSteps?: number;
    /** `false`: no limit. */
    maxTokens?: number | false;
    timeoutMs?: number;
    /** `false`: no limit. */
    concurrencyMaxRuns?: number | false;
};

/** One value an operator set of an agent, over the one its code gives. */
export type AgentSetting = {
    /** An agent name, or `AGENT_SETTING_DEFAULT` for the default of every agent. */
    agent: string;
    name: `${AgentSettingName}`;
    value: string | number | false;
    /** A new uuid per write: what a writer read and sends back. */
    revision: string;
    updatedAt: Date;
    /** Who wrote it (`<kind>:<id>` of the invoker). */
    updatedBy?: string;
};

export type AgentSettingRecord = AgentSetting & {
    /** The row's storage id (a uuid). */
    id: string;
};

/** The settings a run keeps from its first execution on. */
export type RunSettings = Pick<AgentSettings, 'model' | 'maxSteps' | 'maxTokens' | 'timeoutMs'>;
