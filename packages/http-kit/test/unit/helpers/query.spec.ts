/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { and, eq, gte } from '@rapiq/core';
import { describe, expect, it } from 'vitest';
import { buildQueryString } from '@chamvi/http-kit';

describe('buildQueryString', () => {
    it('is empty without input', () => {
        expect(buildQueryString()).toBe('');
        expect(buildQueryString({})).toBe('');
    });

    it('encodes one createdAt bound in the bracket form', () => {
        const text = buildQueryString({ filters: and(eq('agent', 'a'), gte('createdAt', '2026-11-01T00:00:00.000Z')) });

        expect(decodeURIComponent(text)).toContain('filter[createdAt]=>=2026-11-01T00:00:00.000Z');
    });
});
