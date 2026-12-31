/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { IssueCode } from '@ebec/core';
import { createValidupError, defineValidator } from 'validup';
import type { Validator } from 'validup';
import { isModelString } from '@chamvi/core-kit';
import { parsePayload } from '../agents/helpers/index.ts';
import { trimModel } from '../models/helpers.ts';

/** A string with more than whitespace in it; returns it trimmed. Never echoes the value (a token goes through here). */
export function isFilled(): Validator {
    return defineValidator({
        run: ({ value }) => {
            if (typeof value !== 'string' || value.trim() === '') {
                throw createValidupError(undefined, IssueCode.REQUIRED, 'is required');
            }

            return value.trim();
        },
    });
}

/** A run payload as `parsePayload` reads it: JSON, or empty for `{}`. Returns the parsed value. */
export function isPayload(): Validator {
    return defineValidator({
        run: ({ value }) => {
            const parsed = parsePayload(typeof value === 'string' ? value : '');

            if (!parsed.ok) {
                throw createValidupError(undefined, IssueCode.JSON, parsed.message);
            }

            return parsed.value;
        },
    });
}

/** A `<provider>/<model id>` string; returns it with both parts trimmed. `message` is the translated text of a malformed one. */
export function isModel(message: string): Validator {
    return defineValidator({
        run: ({ value }) => {
            const model = typeof value === 'string' ? trimModel(value) : '';

            if (model === '') {
                throw createValidupError(undefined, IssueCode.REQUIRED, 'is required');
            }

            if (!isModelString(model)) {
                // no code of the validation catalog: the message shows as it is
                throw createValidupError(undefined, 'model', message);
            }

            return model;
        },
    });
}
