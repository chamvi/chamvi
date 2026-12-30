/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ModelMessage } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import {
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import {
    COMPACTION_SUMMARY_INSTRUCTIONS,
    COMPACTION_SUMMARY_MAX_OUTPUT_TOKENS,
    COMPACTION_SUMMARY_PREFIX,
    COMPACTION_SUMMARY_TASK_LABEL,
    COMPACTION_SUMMARY_TRANSCRIPT_LABEL,
    COMPACTION_TASK_MAX_CHARS,
    isSummaryMessage,
    markStoredSummary,
    renderCompactionTranscript,
    summarizeTranscript,
    toSummaryMessage,
    withoutStoredMarkers,
} from '../../../src/engine/execute/compaction/index.ts';
import { IncompleteResponseError } from '../../../src/errors/index.ts';
import { mockModel } from '../../utils/mock-model.ts';

const BYTES = 'chamvi-artifact:secret-marker';

const messages: ModelMessage[] = [
    { role: 'user', content: 'Fix the flaky login test in the web package please.' },
    {
        role: 'assistant',
        content: [
            { type: 'text', text: 'Looking.' },
            {
                type: 'tool-call',
                toolCallId: 'a',
                toolName: 'grep',
                input: { pattern: 'login' },
            },
        ],
    },
    {
        role: 'tool',
        content: [{
            type: 'tool-result',
            toolCallId: 'a',
            toolName: 'grep',
            output: { type: 'text', value: 'login.spec.ts:12' },
        }],
    },
];

const { signal } = new AbortController();

/** A model whose one answer ends with `length`. */
function cutModel() {
    return new MockLanguageModelV4({
        doGenerate: async () => ({
            content: [{ type: 'text', text: 'half a summ' }],
            finishReason: { unified: 'length', raw: undefined },
            usage: {
                inputTokens: {
                    total: 5,
                    noCache: 5,
                    cacheRead: undefined,
                    cacheWrite: undefined,
                },
                outputTokens: {
                    total: 7,
                    text: 7,
                    reasoning: undefined,
                },
            },
            warnings: [],
        }),
    });
}

describe('summarizeTranscript', () => {
    it('summarizes with one tool-less call and reports its usage', async () => {
        const model = mockModel([{ parts: [{ type: 'text', text: 'facts' }], usage: { inputTokens: 800, outputTokens: 30 } }]);

        await expect(summarizeTranscript({
            model,
            messages,
            signal,
        })).resolves.toEqual({ text: 'facts', usage: { inputTokens: 800, outputTokens: 30 } });
        expect(model.doGenerateCalls).toHaveLength(1);

        const [request] = model.doGenerateCalls;

        expect(request?.tools ?? []).toEqual([]);
        expect(request?.maxOutputTokens).toBe(COMPACTION_SUMMARY_MAX_OUTPUT_TOKENS);
        expect(request?.prompt[0]).toMatchObject({ role: 'system', content: COMPACTION_SUMMARY_INSTRUCTIONS });
        expect(JSON.stringify(request?.prompt)).toContain(renderCompactionTranscript(messages).slice(0, 50));
    });

    it('gets the task as labelled context before the transcript, a file as its placeholder', async () => {
        const model = mockModel([{ parts: [{ type: 'text', text: 'facts' }] }]);

        await summarizeTranscript({
            model,
            messages,
            task: {
                role: 'user',
                content: [
                    { type: 'text', text: 'Review the contract.' },
                    {
                        type: 'file',
                        mediaType: 'application/pdf',
                        filename: 'contract.pdf',
                        data: BYTES,
                    },
                ],
            },
            signal,
        });

        const user = model.doGenerateCalls[0]?.prompt.find((message) => message.role === 'user');

        expect(user?.content).toMatchObject([{
            type: 'text',
            text: `${COMPACTION_SUMMARY_TASK_LABEL}\nReview the contract.\n[file application/pdf contract.pdf]\n\n${COMPACTION_SUMMARY_TRANSCRIPT_LABEL}\n${renderCompactionTranscript(messages)}`,
        }]);
    });

    it('cuts a huge task to head, marker and tail', async () => {
        const model = mockModel([{ parts: [{ type: 'text', text: 'facts' }] }]);
        const text = `START${'t'.repeat(COMPACTION_TASK_MAX_CHARS)}END`;

        await summarizeTranscript({
            model,
            messages,
            task: { role: 'user', content: text },
            signal,
        });

        const prompt = JSON.stringify(model.doGenerateCalls[0]?.prompt);

        expect(prompt).toContain('START');
        expect(prompt).toContain('END');
        expect(prompt).toContain('characters removed by compaction');
        expect(prompt.length).toBeLessThan(COMPACTION_TASK_MAX_CHARS + 2000);
    });

    it('rejects an empty summary and one cut by length, and still reports what they spent', async () => {
        const onUsage = vi.fn();

        await expect(summarizeTranscript({
            model: mockModel([{ parts: [{ type: 'text', text: ' ' }], usage: { inputTokens: 3, outputTokens: 1 } }]),
            messages,
            signal,
            onUsage,
        })).rejects.toThrow(IncompleteResponseError);
        await expect(summarizeTranscript({
            model: cutModel(),
            messages,
            signal,
            onUsage,
        })).rejects.toThrow(IncompleteResponseError);
        expect(onUsage.mock.calls).toEqual([[{ inputTokens: 3, outputTokens: 1 }], [{ inputTokens: 5, outputTokens: 7 }]]);
    });

    it('rejects with the abort reason when the signal is aborted, without a call', async () => {
        const reason = new Error('stopped');
        const model = mockModel([]);

        await expect(summarizeTranscript({
            model,
            messages,
            signal: AbortSignal.abort(reason),
        })).rejects.toBe(reason);
        expect(model.doGenerateCalls).toHaveLength(0);
    });

    it('rejects with the abort reason during the call, also when the model ignores the signal', async () => {
        const reason = new Error('stopped');
        const controller = new AbortController();
        const model = new MockLanguageModelV4({
            doGenerate: () => {
                controller.abort(reason);

                return new Promise(() => {});
            },
        });

        await expect(summarizeTranscript({
            model,
            messages,
            signal: controller.signal,
        })).rejects.toBe(reason);
    });
});

describe('renderCompactionTranscript', () => {
    it('renders a role line per message, tool calls and results as JSON', () => {
        expect(renderCompactionTranscript(messages)).toBe([
            'user: Fix the flaky login test in the web package please.',
            'assistant: Looking.',
            '{"toolCall":"grep","input":{"pattern":"login"}}',
            'tool: {"toolResult":"grep","output":"login.spec.ts:12"}',
        ].join('\n'));
    });

    it('feeds a previous summary into the next one', () => {
        expect(renderCompactionTranscript([toSummaryMessage('old facts'), ...messages])).toContain('old facts');
    });

    it('renders a file part as a placeholder, never its marker payload or bytes', () => {
        const rendered = renderCompactionTranscript([
            {
                role: 'user',
                content: [
                    { type: 'text', text: 'see' },
                    {
                        type: 'file',
                        mediaType: 'application/pdf',
                        filename: 'report.pdf',
                        data: BYTES,
                    },
                    {
                        type: 'file',
                        mediaType: 'image/png',
                        data: BYTES,
                    },
                ],
            },
            {
                role: 'tool',
                content: [{
                    type: 'tool-result',
                    toolCallId: 'a',
                    toolName: 'shot',
                    output: {
                        type: 'content',
                        value: [
                            { type: 'text', text: 'taken' },
                            {
                                type: 'file',
                                mediaType: 'image/png',
                                filename: 'shot.png',
                                data: { type: 'data', data: BYTES },
                            },
                        ],
                    },
                }],
            },
        ]);

        expect(rendered).toContain('[file application/pdf report.pdf]');
        expect(rendered).toContain('[file image/png]');
        expect(rendered).toContain('[file image/png shot.png]');
        expect(rendered).toContain('taken');
        expect(rendered).not.toContain(BYTES);
    });
});

describe('toSummaryMessage', () => {
    it('builds a user message that starts with the prefix and carries the marker', () => {
        const summary = toSummaryMessage('facts');

        expect(summary).toEqual({
            role: 'user',
            content: `${COMPACTION_SUMMARY_PREFIX}facts`,
            providerOptions: { chamvi: { compactionSummary: true } },
        });
        // what a store keeps of it
        expect(isSummaryMessage(JSON.parse(JSON.stringify(summary)))).toBe(true);
        expect(withoutStoredMarkers([messages[0]!, summary])).toStrictEqual([messages[0], { role: 'user', content: summary.content }]);
    });

    it('a user message that starts with the prefix is no summary', () => {
        expect(isSummaryMessage({ role: 'user', content: `${COMPACTION_SUMMARY_PREFIX}facts` })).toBe(false);
    });
});

describe('markStoredSummary', () => {
    const stored: ModelMessage = { role: 'user', content: `${COMPACTION_SUMMARY_PREFIX}facts` };
    const [trigger, ...work] = messages as [ModelMessage, ...ModelMessage[]];
    const recorded = [{ name: 'summary' }];

    it('marks the summary of a checkpoint stored without the marker', () => {
        expect(markStoredSummary([trigger, stored, ...work], recorded)).toEqual([trigger, toSummaryMessage('facts'), ...work]);
    });

    it.each<[string, ModelMessage[], { name?: string }[]]>([
        ['in a run without a recorded summary', [trigger, stored, ...work], [{ name: 'trim' }]],
        ['as the trigger itself', [stored, ...work], recorded],
        ['after more than one message', [trigger, trigger, stored, ...work], recorded],
        ['before a later user message', [trigger, stored, trigger, ...work], recorded],
        ['already marked', [trigger, toSummaryMessage('facts'), ...work], recorded],
    ])('leaves a prefixed message %s alone', (_name, input, compactions) => {
        expect(markStoredSummary(input, compactions)).toBe(input);
    });
});
