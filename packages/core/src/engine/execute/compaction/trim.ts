/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ModelMessage, ToolResultPart } from 'ai';
import { compactionBoundary } from './boundary.ts';
import {
    COMPACTION_RESULT_HEAD_CHARS,
    COMPACTION_RESULT_MAX_CHARS,
    COMPACTION_RESULT_TAIL_CHARS,
} from './constants.ts';
import { trimText } from './text.ts';
import type { CompactionCut, CompactionScope } from './types.ts';

type ToolOutput = ToolResultPart['output'];

const RESULT_CUT: CompactionCut = {
    max: COMPACTION_RESULT_MAX_CHARS,
    head: COMPACTION_RESULT_HEAD_CHARS,
    tail: COMPACTION_RESULT_TAIL_CHARS,
};

/** A trimmed copy of an output that stays valid for the model; undefined when nothing is above the cap. */
function trimToolOutput(output: ToolOutput): ToolOutput | undefined {
    switch (output.type) {
        case 'text':
        case 'error-text': {
            const value = trimText(output.value, RESULT_CUT);

            return value === undefined ? undefined : { ...output, value };
        }
        case 'json':
        case 'error-json': {
            const value = trimText(JSON.stringify(output.value), RESULT_CUT);

            return value === undefined ?
                undefined :
                {
                    ...output,
                    type: output.type === 'json' ? 'text' : 'error-text',
                    value,
                };
        }
        case 'content': {
            let changed = false;
            const value = output.value.map((item) => {
                const text = item.type === 'text' ? trimText(item.text, RESULT_CUT) : undefined;

                if (item.type !== 'text' || text === undefined) {
                    return item;
                }

                changed = true;

                return { ...item, text };
            });

            return changed ? { ...output, value } : undefined;
        }
        default: {
            return undefined;
        }
    }
}

/**
 * Stage 1: same messages, each tool result before the boundary above the cap
 * cut to head, marker, tail; the input array itself when nothing changed. A
 * provider-executed result (in an assistant message) is left alone: its
 * provider reads it back in its own shape.
 */
export function trimToolResults(messages: ModelMessage[], options: CompactionScope): ModelMessage[] {
    const boundary = compactionBoundary(messages, options.keepRecent);
    let changed = false;

    const out = messages.map((message, index) => {
        if (index >= boundary || message.role !== 'tool') {
            return message;
        }

        let trimmed = false;
        const content = message.content.map((part) => {
            const output = part.type === 'tool-result' && !options.retained.has(part.toolName) ?
                trimToolOutput(part.output) :
                undefined;

            if (part.type !== 'tool-result' || output === undefined) {
                return part;
            }

            trimmed = true;

            return { ...part, output };
        });

        if (!trimmed) {
            return message;
        }

        changed = true;

        return { ...message, content };
    });

    return changed ? out : messages;
}
