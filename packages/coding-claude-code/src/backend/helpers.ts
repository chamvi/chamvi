/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { InvalidAgentDefinitionError } from '@chamvi/core';
import type { ExecResult } from '@chamvi/sandbox';
import { isObject } from 'smob';
import { REASON_MAX_CHARS } from './constants.ts';
import type { ClaudeCodeOutcome } from './types.ts';

/** The provider and the model id of `model`, split at the first `/` like every model string. */
export function splitModel(model: unknown): { provider: string; id: string } {
    const [, provider, id] = /^([^/]+)\/(.+)$/.exec(String(model)) ?? [];

    if (provider === undefined || id === undefined) {
        throw new InvalidAgentDefinitionError('claudeCode() model must be "<provider>/<model id>".');
    }

    return { provider, id };
}

export function assertCount(value: number, name: string): number {
    if (!Number.isSafeInteger(value) || value < 1) {
        throw new InvalidAgentDefinitionError(`claudeCode() ${name} must be a positive integer.`);
    }

    return value;
}

function parseResult(stdout: string): Record<string, unknown> | undefined {
    try {
        const result: unknown = JSON.parse(stdout);

        return isObject(result) ? result : undefined;
    } catch {
        return undefined;
    }
}

function stuck(summary: string): ClaudeCodeOutcome {
    return { status: 'stuck', summary };
}

/** `done` only for a CLI that ended well and said so in the asked form; anything else is `stuck`, with the reason. */
export function readOutcome(exec: ExecResult, timeoutMs: number): ClaudeCodeOutcome {
    if (exec.timedOut) {
        return stuck(`Claude Code did not finish within ${Math.round(timeoutMs / 60_000)} minutes. Its changes so far are in the workspace.`);
    }

    if (exec.exitCode === 127) {
        return stuck('The workspace image has no Claude Code: use ghcr.io/chamvi/sandbox-claude-code.');
    }

    const result = parseResult(exec.stdout);
    const output = result?.structured_output;

    if (
        exec.exitCode === 0 &&
        result?.is_error === false &&
        isObject(output) &&
        (output.status === 'done' || output.status === 'stuck') &&
        typeof output.summary === 'string'
    ) {
        return { status: output.status, summary: output.summary };
    }

    // an API error is a "success" whose text is the error
    const kind = typeof result?.subtype === 'string' && result.subtype !== 'success' ? ` (${result.subtype})` : '';
    const text = typeof result?.result === 'string' ? result.result : exec.stderr;

    return stuck(`Claude Code ended without a result, exit code ${exec.exitCode}${kind}: ${text.trim().slice(0, REASON_MAX_CHARS) || 'no message'}`);
}
