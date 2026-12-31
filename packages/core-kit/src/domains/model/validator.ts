/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { createValidator } from '@validup/zod';
import { Container } from 'validup';
import { z } from 'zod';
import { NO_NUL_PATTERN } from '../../helpers/schemas/constants.ts';
import { reportInvalid, stringSchema } from '../../helpers/schemas/index.ts';
import { AGENT_SETTING_REVISION_MAX_LENGTH, MODEL_STRING_MAX_LENGTH } from '../agent-setting/constants.ts';
import { isModelString } from '../agent-setting/helpers.ts';
import type { ModelDefaultBody } from './types.ts';

function modelStringSchema() {
    return z.custom<string>().check((ctx) => {
        if (!isModelString(ctx.value)) {
            reportInvalid(ctx, `must be a model string "<provider>/<model id>" of at most ${MODEL_STRING_MAX_LENGTH} characters`);
        }
    }).meta({
        type: 'string',
        maxLength: MODEL_STRING_MAX_LENGTH,
        pattern: NO_NUL_PATTERN,
    });
}

/** The stored default model (`PUT /models/default`). */
export class ModelDefaultValidator extends Container<ModelDefaultBody> {
    protected override initialize() {
        super.initialize();

        this.mount('model', createValidator(modelStringSchema()));
        this.mount('revision', { optional: true }, createValidator(stringSchema({ min: 1, max: AGENT_SETTING_REVISION_MAX_LENGTH })));
    }
}
