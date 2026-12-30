/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ChamviError, ErrorCode } from '@chamvi/errors';

/**
 * The model's provider sent nothing for longer than a limit of the agent's
 * `modelTimeout`, which the message names. Fails the run.
 */
export class ModelStalledError extends ChamviError {
    constructor(limit: 'firstChunkMs' | 'chunkMs', ms: number) {
        super({ message: `The model sent no output for ${ms}ms (modelTimeout.${limit}).`, code: ErrorCode.MODEL_STALLED });
    }
}
