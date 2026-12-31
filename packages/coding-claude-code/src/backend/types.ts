/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { IClock } from '@chamvi/core';

export type ClaudeCodeOptions = {
    /** `<provider>/<model id>`, of a provider of type `anthropic`. */
    model: string;
    /** The model turns of one task; default `CLAUDE_CODE_MAX_TURNS`. */
    maxTurns?: number;
    /** The input (cached included) and output tokens of one task; default `CLAUDE_CODE_MAX_TOKENS`. */
    maxTokens?: number;
    /** Measures what is left of the run's timeout; default `systemClock`. */
    clock?: IClock;
};

/** What a run of the CLI came to. */
export type ClaudeCodeOutcome = {
    status: 'done' | 'stuck';
    summary: string;
};
