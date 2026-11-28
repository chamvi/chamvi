/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { describe, expect, it } from 'vitest';
import * as theme from '@chamvi/ui-kit-theme';

const EXPORTS = [
    'default',
];

describe('public api', () => {
    it('exports exactly the documented names', () => {
        expect(Object.keys(theme).sort()).toEqual([...EXPORTS].sort());
    });
});
