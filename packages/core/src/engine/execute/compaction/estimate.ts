/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ModelMessage } from 'ai';
import { COMPACTION_CHARS_PER_TOKEN } from './constants.ts';

/** Characters / 4 of the JSON form, rounded up; binary data counts by its byte length, not by its JSON form. */
export function estimateMessageTokens(messages: readonly ModelMessage[]): number {
    if (messages.length === 0) {
        return 0;
    }

    let bytes = 0;

    // read off the holder: a Buffer's toJSON() has already replaced `value`
    const text = JSON.stringify(messages, function replaceBinary(this: Record<string, unknown>, key: string, value: unknown) {
        const held = this[key];

        if (ArrayBuffer.isView(held) || held instanceof ArrayBuffer) {
            bytes += held.byteLength;

            return '';
        }

        return value;
    });

    return Math.ceil((text.length + bytes) / COMPACTION_CHARS_PER_TOKEN);
}
