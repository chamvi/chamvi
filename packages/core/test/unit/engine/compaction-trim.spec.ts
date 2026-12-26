/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ModelMessage, ToolResultPart } from 'ai';
import {
    describe,
    expect,
    it,
} from 'vitest';
import {
    COMPACTION_SUMMARY_PREFIX,
    compactionBoundary,
    estimateMessageTokens,
    splitCompactionTranscript,
    toSummaryMessage,
    trimToolResults,
} from '../../../src/engine/execute/compaction/index.ts';

type Output = ToolResultPart['output'];

const user: ModelMessage = { role: 'user', content: 'go' };

/** A trailing message, so the ones before it are outside `keepRecent: 1`. */
const last: ModelMessage = { role: 'assistant', content: 'so far' };

function calls(...entries: [id: string, toolName?: string][]): ModelMessage {
    return {
        role: 'assistant',
        content: entries.map(([toolCallId, toolName = 'big']) => ({
            type: 'tool-call',
            toolCallId,
            toolName,
            input: {},
        })),
    };
}

function results(...entries: [id: string, output: string | Output, toolName?: string][]): ModelMessage {
    return {
        role: 'tool',
        content: entries.map(([toolCallId, output, toolName = 'big']) => ({
            type: 'tool-result',
            toolCallId,
            toolName,
            output: typeof output === 'string' ? { type: 'text', value: output } : output,
        })),
    };
}

function outputOf(messages: ModelMessage[], index: number, part = 0): Output {
    const message = messages[index];
    const result = message?.role === 'tool' ? message.content[part] : undefined;

    if (result?.type !== 'tool-result') {
        throw new Error(`No tool result at ${index}.${part}.`);
    }

    return result.output;
}

function textOf(messages: ModelMessage[], index: number, part = 0): string {
    const output = outputOf(messages, index, part);

    if (output.type !== 'text') {
        throw new Error(`No text output at ${index}.${part}.`);
    }

    return output.value;
}

function transcriptWith(first: string | Output, second: string | Output): ModelMessage[] {
    return [user, calls(['a']), results(['a', first]), calls(['b']), results(['b', second])];
}

const none: ReadonlySet<string> = new Set();
const big = 'a'.repeat(1500) + 'b'.repeat(5000) + 'c'.repeat(1500);
const cut = `${'a'.repeat(1500)}\n[chamvi: 5000 characters removed by compaction]\n${'c'.repeat(1500)}`;

describe('compaction estimate and boundary', () => {
    it('estimates characters / 4 of the JSON form', () => {
        const messages: ModelMessage[] = [{ role: 'user', content: 'x'.repeat(396) }];

        expect(estimateMessageTokens(messages)).toBe(Math.ceil(JSON.stringify(messages).length / 4));
        expect(estimateMessageTokens([])).toBe(0);
    });

    it.each<[string, Uint8Array | ArrayBuffer]>([
        ['a Uint8Array', new Uint8Array(4000).fill(200)],
        ['a Buffer', Buffer.alloc(4000, 200)],
        ['an ArrayBuffer', new ArrayBuffer(4000)],
        ['a view of a larger buffer', new Uint8Array(new ArrayBuffer(9000), 100, 4000)],
    ])('counts %s by its byte length', (_name, data) => {
        const file = (content: Uint8Array | ArrayBuffer | string): ModelMessage[] => [{
            role: 'user',
            content: [{
                type: 'file',
                mediaType: 'application/pdf',
                data: content,
            }],
        }];

        expect(estimateMessageTokens(file(data))).toBe(Math.ceil((JSON.stringify(file('')).length + 4000) / 4));
    });

    it('moves the boundary before the assistant message of a result it would cut off', () => {
        const messages = transcriptWith('1', '2');

        expect(compactionBoundary(messages, 1)).toBe(3);
        expect(compactionBoundary(messages, 2)).toBe(3);
        expect(compactionBoundary(messages, 3)).toBe(1);
        expect(compactionBoundary(messages, 10)).toBe(0);
    });

    it('pairs a reused call id with the latest call', () => {
        const messages = [user, calls(['a']), results(['a', '1']), calls(['a']), results(['a', '2'])];

        expect(compactionBoundary(messages, 1)).toBe(3);
    });
});

describe('trimToolResults', () => {
    it('trims an old result to head, marker and tail and leaves the tail alone', () => {
        const input = transcriptWith(big, big);
        const before = structuredClone(input);
        const out = trimToolResults(input, { keepRecent: 2, retained: none });

        expect(textOf(out, 2)).toBe(cut);
        expect(textOf(out, 4)).toBe(big);
        expect(input).toEqual(before);
    });

    it('returns the same array when no result is above the cap, also on a second pass', () => {
        const options = { keepRecent: 2, retained: none };
        const small = transcriptWith('x'.repeat(4000), big);

        expect(trimToolResults(small, options)).toBe(small);

        const once = trimToolResults(transcriptWith(big, big), options);

        expect(trimToolResults(once, options)).toBe(once);
    });

    it('never trims a result of a retained tool, in either stage', () => {
        const options = { keepRecent: 1, retained: new Set(['load_skill']) };
        const input = [user, calls(['a', 'load_skill']), results(['a', big, 'load_skill']), last];

        expect(trimToolResults(input, options)).toBe(input);
        expect(splitCompactionTranscript(input, options)).toEqual({
            trigger: [user],
            compactable: [],
            kept: [input[1], input[2]],
            tail: [last],
        });
    });

    it('keeps output kinds valid', () => {
        const file = {
            type: 'file' as const,
            mediaType: 'application/pdf',
            data: { type: 'data' as const, data: `chamvi-artifact:${'f'.repeat(5000)}` },
        };
        const json = { text: 'j'.repeat(8000) };
        const input = [
            user,
            calls(['json'], ['error-json'], ['error-text'], ['content'], ['denied']),
            results(
                ['json', { type: 'json', value: json }],
                ['error-json', { type: 'error-json', value: json }],
                ['error-text', { type: 'error-text', value: big }],
                ['content', { type: 'content', value: [{ type: 'text', text: big }, file, { type: 'text', text: 'short' }] }],
                ['denied', { type: 'execution-denied', reason: big }],
            ),
            last,
        ];
        const out = trimToolResults(input, { keepRecent: 1, retained: none });
        const form = JSON.stringify(json);
        const cutJson = `${form.slice(0, 1500)}\n[chamvi: ${form.length - 3000} characters removed by compaction]\n${form.slice(-1500)}`;

        expect(outputOf(out, 2)).toEqual({ type: 'text', value: cutJson });
        expect(outputOf(out, 2, 1)).toEqual({ type: 'error-text', value: cutJson });
        expect(outputOf(out, 2, 2)).toEqual({ type: 'error-text', value: cut });
        expect(outputOf(out, 2, 3)).toEqual({ type: 'content', value: [{ type: 'text', text: cut }, file, { type: 'text', text: 'short' }] });
        expect(outputOf(out, 2, 4)).toBe(outputOf(input, 2, 4));
    });

    it('does not split a surrogate pair', () => {
        const emoji = `${'a'.repeat(1499)}${'😀'.repeat(3000)}${'c'.repeat(1499)}`;
        const text = textOf(trimToolResults(transcriptWith(emoji, 'x'), { keepRecent: 2, retained: none }), 2);

        expect(text.isWellFormed()).toBe(true);
        expect(text).toContain('characters removed by compaction');
    });
});

describe('splitCompactionTranscript', () => {
    it('splits into trigger, compactable, kept and tail in order', () => {
        const input = transcriptWith('1', '2');

        expect(splitCompactionTranscript(input, { keepRecent: 1, retained: none })).toEqual({
            trigger: [user],
            compactable: input.slice(1, 3),
            kept: [],
            tail: input.slice(3),
        });
    });

    it('keeps a call without a result with its message', () => {
        const open = calls(['open'], ['answered']);
        const answered = results(['answered', '1']);

        expect(splitCompactionTranscript([user, open, answered, last], { keepRecent: 1, retained: none })).toEqual({
            trigger: [user],
            compactable: [],
            kept: [open, answered],
            tail: [last],
        });
    });

    it('keeps the whole unit when one of parallel calls is retained, and still trims its other large results', () => {
        const options = { keepRecent: 1, retained: new Set(['keep']) };
        const input = [user, calls(['k', 'keep'], ['b']), results(['k', big, 'keep'], ['b', big]), last];
        const trimmed = trimToolResults(input, options);

        expect(textOf(trimmed, 2)).toBe(big);
        expect(textOf(trimmed, 2, 1)).toBe(cut);
        expect(splitCompactionTranscript(trimmed, options).kept).toEqual([trimmed[1], trimmed[2]]);
    });

    it('keeps every message of a unit whose results span several messages', () => {
        const options = { keepRecent: 1, retained: new Set(['keep']) };
        const input = [user, calls(['b'], ['k', 'keep']), results(['b', '1']), results(['k', '2', 'keep']), last];

        expect(splitCompactionTranscript(input, options).kept).toEqual(input.slice(1, 4));
    });

    it('keeps the trigger message out of the compactable part, with recalled turns before it and a summary after it', () => {
        const options = { keepRecent: 1, retained: none };
        const recalled: ModelMessage[] = [{ role: 'user', content: 'earlier' }, { role: 'assistant', content: 'answer' }];
        const trigger: ModelMessage = {
            role: 'user',
            content: [
                { type: 'text', text: 't'.repeat(8000) },
                {
                    type: 'file',
                    mediaType: 'application/pdf',
                    data: 'chamvi-artifact:report',
                },
            ],
        };
        const old = [calls(['a']), results(['a', '1'])];
        const first = [...recalled, trigger, ...old, last];

        expect(trimToolResults(first, options)).toBe(first);
        expect(splitCompactionTranscript(first, options)).toEqual({
            trigger: [trigger],
            compactable: [...recalled, ...old],
            kept: [],
            tail: [last],
        });

        const summary = toSummaryMessage('facts');

        expect(splitCompactionTranscript([trigger, summary, ...old, last], options)).toEqual({
            trigger: [trigger],
            compactable: [summary, ...old],
            kept: [],
            tail: [last],
        });
    });

    it('keeps a trigger that starts with the summary prefix after one recalled message', () => {
        const notes: ModelMessage = { role: 'user', content: 'Notes' };
        const trigger: ModelMessage = { role: 'user', content: `${COMPACTION_SUMMARY_PREFIX}written by a user` };
        const old = [calls(['a']), results(['a', '1'])];

        expect(splitCompactionTranscript([notes, trigger, ...old, last], { keepRecent: 1, retained: none })).toEqual({
            trigger: [trigger],
            compactable: [notes, ...old],
            kept: [],
            tail: [last],
        });
    });

    it('leaves a trigger message inside the tail there', () => {
        const recalled: ModelMessage = { role: 'assistant', content: 'answer' };

        expect(splitCompactionTranscript([recalled, user, last], { keepRecent: 2, retained: none })).toEqual({
            trigger: [],
            compactable: [recalled],
            kept: [],
            tail: [user, last],
        });
    });
});
