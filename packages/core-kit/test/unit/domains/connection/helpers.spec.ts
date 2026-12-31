/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { describe, expect, it } from 'vitest';
import { isConnectionFieldRequired } from '@chamvi/core-kit';

describe('isConnectionFieldRequired', () => {
    const requiredWhen = { field: 'type', in: ['openai', 'xai'] };

    it.each([
        ['always', { required: true }, {}, true],
        ['never', {}, { type: 'openai' }, false],
        ['for a listed value', { requiredWhen }, { type: 'xai' }, true],
        ['not for another', { requiredWhen }, { type: 'gateway' }, false],
        ['not without the value', { requiredWhen }, {}, false],
        ['also with a condition that does not hold', { required: true, requiredWhen }, {}, true],
    ])('%s', (_, field, values, expected) => {
        expect(isConnectionFieldRequired(field, values)).toBe(expected);
    });
});
