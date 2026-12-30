/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { CompactionStage, Step, Usage } from '@chamvi/core-kit';
import type { LanguageModel, ModelMessage } from 'ai';

/** What both stages leave alone. */
export type CompactionScope = {
    /** The trailing messages neither stage touches. */
    keepRecent: number;
    /** The tools whose results neither stage touches (`retain`). */
    retained: ReadonlySet<string>;
};

export type CompactionSettings = CompactionScope & {
    /** The model's context window in tokens; undefined when unknown: only an overflow starts a pass then. */
    contextWindow: number | undefined;
    /** The fraction of the window at which a compaction starts. */
    thresholdPercent: number;
    summaryModel: LanguageModel;
    /**
     * Whether the run's model is named as one that refuses reasoning whose earlier history
     * changed (Anthropic's); signed reasoning in the history drops it for any model.
     */
    dropReasoning: boolean;
};

/** What the stages came to, before anything is written. */
export type CompactionPass = {
    stage: CompactionStage;
    messages: ModelMessage[];
    /** False for a failed summary the trim had nothing for: only the attempt is recorded. */
    changed: boolean;
    counts: { before: number; after: number };
    tokens: { before: number; after: number };
    /** What the summary call spent, also a refused one. */
    usage?: Usage;
    /** Why the summary failed. */
    error?: Step['error'];
};

/** How a text is cut: above `max` characters only its head and tail stay. */
export type CompactionCut = {
    max: number;
    head: number;
    tail: number;
};

export type CompactionSplit = {
    /** The run's trigger message, never compacted; empty while it is part of the tail. */
    trigger: ModelMessage[];
    /** Messages before the tail that stage 2 may replace, in order. */
    compactable: ModelMessage[];
    /** Messages before the tail that survive: retained results and open calls, each with its other half, and asks. */
    kept: ModelMessage[];
    tail: ModelMessage[];
};

export type CompactionSummary = {
    text: string;
    usage: Usage;
};

export type CompactionSummaryInput = {
    model: LanguageModel;
    messages: readonly ModelMessage[];
    /** The run's trigger message, given to the summarizer as context. */
    task?: ModelMessage;
    /** Cuts the middle out of a prompt above this many estimated tokens. */
    maxTokens?: number;
    signal: AbortSignal;
    /** What the call spent, reported once it answered: also when the answer is then refused. */
    onUsage?: (usage: Usage) => void;
};
