/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ModelMessage } from 'ai';
import { pairToolCalls } from '../helpers/index.ts';
import type { ToolCallPair } from '../types.ts';
import { isOutputAsk } from '../output-ask/message.ts';
import { isSummaryMessage } from './summary.ts';
import type { CompactionScope, CompactionSplit } from './types.ts';

/**
 * Index of the run's trigger message: the last user message, after any
 * recalled turns, that is neither a summary nor an ask. Those are the only
 * user messages a run adds, each known by its marker.
 */
function triggerIndexOf(messages: readonly ModelMessage[]): number {
    return messages.findLastIndex((message) => message.role === 'user' && !isSummaryMessage(message) && !isOutputAsk(message));
}

/** The run's trigger message, wherever the boundary is. */
export function triggerMessageOf(messages: readonly ModelMessage[]): ModelMessage | undefined {
    return messages[triggerIndexOf(messages)];
}

function boundaryOf(pairs: readonly ToolCallPair[], length: number, keepRecent: number): number {
    let boundary = Math.max(0, length - keepRecent);

    // later calls first: a boundary moved to a call may cut the result of an earlier one
    for (const { callIndex, resultIndex } of pairs.toReversed()) {
        if (resultIndex !== undefined && callIndex < boundary && resultIndex >= boundary) {
            boundary = callIndex;
        }
    }

    return boundary;
}

/** Index where the untouched tail starts: `length - keepRecent`, moved earlier so no tool result is cut from its call. */
export function compactionBoundary(messages: readonly ModelMessage[], keepRecent: number): number {
    return boundaryOf(pairToolCalls(messages), messages.length, keepRecent);
}

/**
 * Splits a transcript for stage 2. The trigger message stays. A call and its result go the same way:
 * the messages a retained result or an open call sits in are kept whole,
 * with every message that holds another half of one of their calls. So is an ask for a corrected answer.
 */
export function splitCompactionTranscript(messages: ModelMessage[], options: CompactionScope): CompactionSplit {
    const pairs = pairToolCalls(messages);
    const boundary = boundaryOf(pairs, messages.length, options.keepRecent);
    const trigger = triggerIndexOf(messages);
    // the asks are the count of them
    const kept = new Set(messages.keys().filter((index) => isOutputAsk(messages[index]!)));

    for (const {
        callIndex,
        resultIndex,
        call,
    } of pairs) {
        if (callIndex < boundary && (resultIndex === undefined || options.retained.has(call.toolName))) {
            kept.add(callIndex);
        }
    }

    let size: number;

    do {
        size = kept.size;

        for (const { callIndex, resultIndex } of pairs) {
            if (resultIndex !== undefined && (kept.has(callIndex) || kept.has(resultIndex))) {
                kept.add(callIndex).add(resultIndex);
            }
        }
    } while (kept.size > size);

    const older = messages.slice(0, boundary);

    return {
        trigger: older.filter((_message, index) => index === trigger),
        compactable: older.filter((_message, index) => index !== trigger && !kept.has(index)),
        kept: older.filter((_message, index) => kept.has(index)),
        tail: messages.slice(boundary),
    };
}
