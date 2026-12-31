/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { describe, expect, it } from 'vitest';
import * as pkg from '@chamvi/coding-claude-code';

describe('public api', () => {
    it('is the backend and its defaults', () => {
        expect(Object.keys(pkg).sort()).toEqual([
            'CLAUDE_CODE_MAX_TOKENS',
            'CLAUDE_CODE_MAX_TURNS',
            'ClaudeCodeBackend',
            'claudeCode',
        ]);
    });
});
