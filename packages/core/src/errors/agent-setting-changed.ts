/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ChamviError, ErrorCode } from '@chamvi/errors';

/** A save of agent settings found another stored state than the one the caller read; nothing was written. */
export class AgentSettingChangedError extends ChamviError {
    constructor(agent: string) {
        super({ message: `The settings of "${agent}" were changed since they were read.`, code: ErrorCode.AGENT_SETTING_CHANGED });
    }
}
