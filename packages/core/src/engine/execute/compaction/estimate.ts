/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ModelMessage } from 'ai';
import { COMPACTION_CHARS_PER_TOKEN } from './constants.ts';

/** Characters / 4 of the JSON form, rounded up. Stored messages only (markers, never bytes). */
export function estimateMessageTokens(messages: readonly ModelMessage[]): number {
    return messages.length === 0 ? 0 : Math.ceil(JSON.stringify(messages).length / COMPACTION_CHARS_PER_TOKEN);
}
