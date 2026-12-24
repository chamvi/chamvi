/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ModelMessage } from 'ai';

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
