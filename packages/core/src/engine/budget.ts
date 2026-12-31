/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { StepResult, ToolSet } from 'ai';
import { DEFAULT_MAX_STEPS } from '../agent/constants.ts';
import type { ModelAgent, SimpleAgent } from '../agent/types.ts';
import type { IClock } from '../clock/index.ts';
import { TimeoutError } from '../errors/index.ts';
import type { Budget, RunSettings, Usage } from '@chamvi/core-kit';

/** The limits of a run: those it keeps (`Run.settings`), else its agent's. */
export function resolveBudget(agent: ModelAgent | SimpleAgent, settings: RunSettings = {}): Budget {
    const { budget } = agent.definition;
    const maxTokens = settings.maxTokens ?? budget.maxTokens;

    return {
        maxSteps: settings.maxSteps ?? budget.maxSteps ?? DEFAULT_MAX_STEPS,
        maxTokens: maxTokens === false ? undefined : maxTokens,
        timeoutMs: settings.timeoutMs ?? budget.timeoutMs,
    };
}

export function stepTokens(step: Pick<StepResult<ToolSet>, 'usage'>): Usage {
    return {
        inputTokens: step.usage.inputTokens ?? 0,
        outputTokens: step.usage.outputTokens ?? 0,
    };
}

/** Whether the run's usage reached its token budget. */
export function isOutOfTokens({ maxTokens }: Budget, { inputTokens, outputTokens }: Usage): boolean {
    return maxTokens !== undefined && inputTokens + outputTokens >= maxTokens;
}

/** Aborts after `ms` on the given clock (so tests can drive it); call `clear` when done. */
export function timeoutSignal(clock: IClock, ms: number): {
    signal: AbortSignal; 
    expiresAt: Date; 
    clear(): void 
} {
    const controller = new AbortController();
    const expiresAt = new Date(clock.now() + ms);
    const timer = clock.setTimeout(() => controller.abort(new TimeoutError(ms)), ms);

    timer.unref?.();

    return {
        signal: controller.signal,
        expiresAt,
        clear: () => timer.clear(),
    };
}
