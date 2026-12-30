/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { Usage } from '../run/types.ts';

export type CompactionStage = 'trim' | 'summary';

/** `Step.output` of a `compaction` step; token counts are estimates (characters / 4). */
export type CompactionStepOutput = {
    stage: CompactionStage;
    messages: { before: number; after: number };
    tokens: { before: number; after: number };
    /** The context window it compacted for, in tokens; absent when none was known, after an overflow the provider reported. */
    contextWindow?: number;
    /** The summary call's usage, also of a failed one (a trim with an `error`) that reported it; absent without a call. */
    usage?: Usage;
};

export type Step = {
    runId: string;
    index: number;
    /** A `compaction` step: `name` is its stage, `output` a CompactionStepOutput, `error` only a failed summary's. */
    kind: 'llm' | 'tool' | 'wait' | 'compaction';
    name?: string;
    input?: unknown;
    output?: unknown;
    error?: unknown;
    startedAt: Date;
    finishedAt: Date;
};

/** A stored step: the step and the row's id (a uuid v7 the step service assigns when it appends the step). */
export type StepRecord = Step & {
    id: string;
};
