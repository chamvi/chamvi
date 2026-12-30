/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ChamviError, ErrorCode } from '@chamvi/errors';

/** The process executing the run died, or lost its lease, too often: recovery fails the run instead of requeueing it. */
export class CrashLimitError extends ChamviError {
    constructor(crashes: number) {
        super({ message: `The run crashed ${crashes} times and is not started again.`, code: ErrorCode.CRASH_LIMIT });
    }
}
