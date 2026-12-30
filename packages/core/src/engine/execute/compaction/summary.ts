/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { generateText } from 'ai';
import type { ModelMessage, ToolResultPart } from 'ai';
import type { Step } from '@chamvi/core-kit';
import { IncompleteResponseError } from '../../../errors/index.ts';
import { untilAborted } from '../../../run/helpers.ts';
import { stepTokens } from '../../budget.ts';
import { isOutputAsk } from '../output-ask/message.ts';
import {
    COMPACTION_CHARS_PER_TOKEN,
    COMPACTION_SUMMARY_INSTRUCTIONS,
    COMPACTION_SUMMARY_MAX_OUTPUT_TOKENS,
    COMPACTION_SUMMARY_OPTIONS,
    COMPACTION_SUMMARY_PREFIX,
    COMPACTION_SUMMARY_TASK_LABEL,
    COMPACTION_SUMMARY_TRANSCRIPT_LABEL,
    COMPACTION_TASK_HEAD_CHARS,
    COMPACTION_TASK_MAX_CHARS,
    COMPACTION_TASK_TAIL_CHARS,
} from './constants.ts';
import { trimText } from './text.ts';
import type { CompactionSummary, CompactionSummaryInput } from './types.ts';

type MessagePart = Exclude<ModelMessage['content'], string>[number];

/** A file as text: what it is, never its bytes or its artifact marker. */
function renderFile(file: {
    type: string;
    mediaType?: string;
    filename?: string
}): string {
    return `[file ${[file.mediaType ?? file.type, file.filename].filter((entry) => entry !== undefined).join(' ')}]`;
}

/** What a tool answered, as a JSON value without file payloads. */
function renderToolOutput(output: ToolResultPart['output']): unknown {
    if (output.type === 'execution-denied') {
        return output.reason ?? 'denied';
    }

    if (output.type === 'content') {
        return output.value.map((item) => (item.type === 'text' ? item.text : renderFile(item)));
    }

    return output.value;
}

/** One line of a message part; undefined for a part that holds no facts (reasoning, provider metadata). */
function renderMessagePart(part: MessagePart): string | undefined {
    switch (part.type) {
        case 'text': {
            return part.text;
        }
        case 'file':
        case 'image': {
            return renderFile(part);
        }
        case 'tool-call': {
            return JSON.stringify({ toolCall: part.toolName, input: part.input });
        }
        case 'tool-result': {
            const failed = part.output.type === 'error-text' || part.output.type === 'error-json';

            return JSON.stringify({ [failed ? 'toolError' : 'toolResult']: part.toolName, output: renderToolOutput(part.output) });
        }
        default: {
            return undefined;
        }
    }
}

/** A message's content as text, without its role. */
function renderMessageContent({ content }: ModelMessage): string {
    return typeof content === 'string' ?
        content :
        content.map((part) => renderMessagePart(part)).filter((line) => line !== undefined).join('\n');
}

/** The messages as one text: a `role:` line per message, tool calls and results as JSON, a file part as `[file <mediaType> <filename>]`. */
export function renderCompactionTranscript(messages: readonly ModelMessage[]): string {
    return messages.map((message) => `${message.role}: ${renderMessageContent(message)}`).join('\n');
}

/** The transcript to summarize, after the task it belongs to. */
function renderSummaryTask({ messages, task }: Pick<CompactionSummaryInput, 'messages' | 'task'>): string {
    const transcript = renderCompactionTranscript(messages);

    if (!task) {
        return transcript;
    }

    const text = renderMessageContent(task);
    const cut = trimText(text, {
        max: COMPACTION_TASK_MAX_CHARS,
        head: COMPACTION_TASK_HEAD_CHARS,
        tail: COMPACTION_TASK_TAIL_CHARS,
    });

    return `${COMPACTION_SUMMARY_TASK_LABEL}\n${cut ?? text}\n\n${COMPACTION_SUMMARY_TRANSCRIPT_LABEL}\n${transcript}`;
}

/** The prompt of the summary call, its middle cut out above `maxTokens`. */
function renderSummaryPrompt({ maxTokens = Infinity, ...input }: Pick<CompactionSummaryInput, 'messages' | 'task' | 'maxTokens'>): string {
    const prompt = renderSummaryTask(input);
    const max = maxTokens * COMPACTION_CHARS_PER_TOKEN;
    const half = Math.floor(max / 2);

    return trimText(prompt, {
        max,
        head: half,
        tail: half,
    }) ?? prompt;
}

/** One tool-less model call. Rejects on a model error, an abort, an empty text or finish reason `length`. */
export async function summarizeTranscript(input: CompactionSummaryInput): Promise<CompactionSummary> {
    const { signal } = input;

    signal.throwIfAborted();

    // a model that ignores the signal must not hold a cancelled run
    const result = await untilAborted(generateText({
        model: input.model,
        instructions: COMPACTION_SUMMARY_INSTRUCTIONS,
        prompt: renderSummaryPrompt(input),
        abortSignal: signal,
        maxOutputTokens: COMPACTION_SUMMARY_MAX_OUTPUT_TOKENS,
    }), signal);
    const usage = stepTokens(result);

    input.onUsage?.(usage);

    if (result.finishReason === 'length') {
        throw new IncompleteResponseError('The summary was cut off at its output token limit (finish reason length).');
    }

    if (result.text.trim().length === 0) {
        throw new IncompleteResponseError('The summary call answered without text.');
    }

    return { text: result.text, usage };
}

/**
 * Whether a message is an earlier compaction's summary: by its marker, never
 * by its text, which a user can write too.
 */
export function isSummaryMessage(message: ModelMessage): boolean {
    return message.role === 'user' && message.providerOptions?.chamvi?.compactionSummary === true;
}

/** The user message that replaces the summarized part, as it is stored. */
export function toSummaryMessage(text: string): ModelMessage {
    return {
        role: 'user',
        content: `${COMPACTION_SUMMARY_PREFIX}${text}`,
        providerOptions: COMPACTION_SUMMARY_OPTIONS,
    };
}

/** The messages for a model call: a summary or an ask without its marker, which no provider knows. */
export function withoutStoredMarkers(messages: ModelMessage[]): ModelMessage[] {
    return messages.map((message) => {
        if (!isSummaryMessage(message) && !isOutputAsk(message)) {
            return message;
        }

        const output = { ...message };

        delete output.providerOptions;

        return output;
    });
}

/**
 * Marks the summary of a checkpoint stored without the marker. Only there
 * the prefix counts, and only where a summary can be: a user message right
 * after the trigger at index 0, with no later user message, in a run that
 * recorded a summary. A run without one can hold the same shape: a recalled
 * message, then a trigger that starts with the prefix.
 */
export function markStoredSummary(messages: ModelMessage[], compactions: readonly Pick<Step, 'name'>[]): ModelMessage[] {
    const [trigger, summary] = messages;
    const unmarked = compactions.some((step) => step.name === 'summary') &&
        trigger?.role === 'user' &&
        summary?.role === 'user' &&
        messages.findLastIndex((message) => message.role === 'user') === 1 &&
        !isSummaryMessage(summary) &&
        typeof summary.content === 'string' &&
        summary.content.startsWith(COMPACTION_SUMMARY_PREFIX);

    return unmarked ? [trigger, { ...summary, providerOptions: COMPACTION_SUMMARY_OPTIONS }, ...messages.slice(2)] : messages;
}
