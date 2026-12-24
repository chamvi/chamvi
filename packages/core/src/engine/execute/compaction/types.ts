/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { Usage } from '@chamvi/core-kit';
import type { LanguageModel, ModelMessage } from 'ai';

/** What both stages leave alone. */
export type CompactionScope = {
    /** The trailing messages neither stage touches. */
    keepRecent: number;
    /** The tools whose results neither stage touches (`retain`). */
    retained: ReadonlySet<string>;
};

export type CompactionSplit = {
    /** Messages before the tail that stage 2 may replace, in order. */
    compactable: ModelMessage[];
    /** Messages before the tail that survive: retained results and open calls, each with its other half. */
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
    signal: AbortSignal;
    /** What the call spent, reported once it answered: also when the answer is then refused. */
    onUsage?: (usage: Usage) => void;
};
