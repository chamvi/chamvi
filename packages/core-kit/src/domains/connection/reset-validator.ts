/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { createValidator } from '@validup/zod';
import { Container } from 'validup';
import { opaqueStringSchema, revisionSchema } from '../../helpers/schemas/index.ts';
import { CONNECTION_GENERATION_MAX_LENGTH } from './constants.ts';
import type { ConnectionResetBody } from './types.ts';

/** A configuration reset (`POST /connections/{name}/config/reset`); settings and secrets sent with it are dropped. */
export class ConnectionResetValidator extends Container<ConnectionResetBody> {
    protected override initialize() {
        super.initialize();

        this.mount('revision', createValidator(revisionSchema()));
        this.mount(
            'generation',
            { optional: true },
            createValidator(opaqueStringSchema({ max: CONNECTION_GENERATION_MAX_LENGTH, allowNul: true })),
        );
    }
}
