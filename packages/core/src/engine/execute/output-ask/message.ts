/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { JSONParseError } from 'ai';
import type { ModelMessage } from 'ai';
import { isObject } from 'smob';
import { causeIssues, issuePath } from '../helpers/index.ts';
import { OUTPUT_ASK_MAX_ISSUES, OUTPUT_ASK_MAX_LENGTH, OUTPUT_ASK_OPTIONS } from './constants.ts';

/** Whether a message asks for a corrected final answer: by its marker, never by its text. */
export function isOutputAsk(message: ModelMessage): boolean {
    return message.role === 'user' && message.providerOptions?.chamvi?.outputAsk === true;
}

/** What the schema expects, from the fields of an issue that hold its side only (Zod's, and `expected` of others). */
function expectationOf(issue: unknown): string | undefined {
    if (!isObject(issue)) {
        return undefined;
    }

    if (typeof issue.expected === 'string') {
        return issue.expected;
    }

    if (Array.isArray(issue.values)) {
        return `one of ${issue.values.map((value) => (typeof value === 'string' ? JSON.stringify(value) : String(value))).join(', ')}`;
    }

    if (issue.minimum !== undefined) {
        return `${issue.inclusive === false ? 'more than' : 'at least'} ${String(issue.minimum)}`;
    }

    if (issue.maximum !== undefined) {
        return `${issue.inclusive === false ? 'less than' : 'at most'} ${String(issue.maximum)}`;
    }

    return typeof issue.format === 'string' ? `format ${issue.format}` : undefined;
}

/** One line per issue: its path and what the schema expects, never its message, which may quote the value. */
function renderIssue(issue: unknown): string {
    const path = (issuePath(issue) ?? '(root)').slice(0, OUTPUT_ASK_MAX_LENGTH).toWellFormed();
    const expected = expectationOf(issue)?.slice(0, OUTPUT_ASK_MAX_LENGTH).toWellFormed();

    return `- ${path}${expected === undefined ? '' : `: expected ${expected}`}`;
}

/** The user message that asks for a corrected answer after `error` (of `parseCompleteOutput()`), as it is stored. */
export function toOutputAsk(error: unknown): ModelMessage {
    const cause = isObject(error) ? error.cause : undefined;
    const reason = JSONParseError.isInstance(cause) ? 'is not valid JSON' : 'does not match the expected schema';
    const issues = causeIssues(cause).slice(0, OUTPUT_ASK_MAX_ISSUES).map((issue) => renderIssue(issue));

    return {
        role: 'user',
        content: [
            `Your last answer was refused: it ${reason}${issues.length > 0 ? ' at:' : '.'}`,
            ...issues,
            'Answer again with the complete corrected output.',
        ].join('\n'),
        providerOptions: OUTPUT_ASK_OPTIONS,
    };
}
