/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ValidationError } from '@chamvi/errors';
import type { Usage } from '@chamvi/core-kit';
import { assertFrameActive, currentToolCall } from '../effect/frame.ts';
import { InvalidRunStateError } from '../errors/index.ts';
import type { ToolContext } from '../tool/types.ts';
import type { RunContext } from './types.ts';

// the usage an execution counts in and stores with its steps
const usages = new WeakMap<RunContext, Usage>();

/** Lets reportUsage() count into `usage`, the execution's own object (internal). */
export function bindRunUsage(run: RunContext, usage: Usage): void {
    usages.set(run, usage);
}

/**
 * Adds tokens a tool spent on models outside the run's own calls (e.g. a
 * coding CLI) to the usage of the run, so its `maxTokens` and whoever reads
 * the run count them. Not recorded per call: a call that runs again reports
 * only what it spent since. Throws InvalidRunStateError outside an executing
 * tool call of this run, ValidationError for a count that is no non-negative integer.
 */
export function reportUsage(ctx: Pick<ToolContext, 'run'>, { inputTokens, outputTokens }: Usage): void {
    const frame = currentToolCall();
    const usage = usages.get(ctx.run);

    if (!frame || !usage || frame.runId !== ctx.run.runId) {
        throw new InvalidRunStateError('reportUsage() needs an executing tool call of this run.');
    }

    assertFrameActive(frame, 'reportUsage()');

    const isCount = [inputTokens, outputTokens].every((count) => Number.isSafeInteger(count) && count >= 0);

    if (!isCount) {
        throw new ValidationError('reportUsage() needs non-negative integers.');
    }

    usage.inputTokens += inputTokens;
    usage.outputTokens += outputTokens;
}
