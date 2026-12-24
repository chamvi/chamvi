/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { COMPACTION_TRIM_MARKER } from './constants.ts';
import type { CompactionCut } from './types.ts';

/** Head, marker and tail of a text above the cap; undefined for one within it. */
export function trimText(text: string, {
    max,
    head,
    tail,
}: CompactionCut): string | undefined {
    if (text.length <= max) {
        return undefined;
    }

    const marker = COMPACTION_TRIM_MARKER.replace('{count}', String(text.length - head - tail));

    return `${text.slice(0, head)}${marker}${text.slice(-tail)}`.toWellFormed();
}
