/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { describe, expect, it } from 'vitest';
import { tokenizeJson } from '../../../../app/components/json-block/helpers.ts';
import {
    approverName,
    compactionOutput,
    errorText,
    selectedLabels,
    stepMeta,
    stepTitle,
    waitOutput,
} from '../../../../app/components/step-item/helpers.ts';
import { countDoneSteps, landedModelSteps } from '../../../../app/runs/helpers/index.ts';
import { wireStep } from '../../../utils/runs.ts';
import { translate } from '../../../utils/translate.ts';

describe('tokenizeJson', () => {
    it('marks keys, strings and literals and keeps every character', () => {
        const json = JSON.stringify({
            env: 'prod "x"',
            ok: true,
            n: 1,
            z: null,
        }, null, 2);
        const tokens = tokenizeJson(json);

        expect(tokens.map((t) => t.text).join('')).toBe(json);
        expect(tokens.filter((t) => t.kind === 'k').map((t) => t.text)).toEqual(['"env"', '"ok"', '"n"', '"z"']);
        expect(tokens.filter((t) => t.kind === 's').map((t) => t.text)).toEqual(['"prod \\"x\\""']);
        expect(tokens.filter((t) => t.kind === 'c').map((t) => t.text)).toEqual(['true', 'null']);
    });
});

describe('step labels', () => {
    it('titles each kind', () => {
        expect(stepTitle(wireStep(0, 'tool', { name: 'deploy' }), translate)).toBe('deploy');
        expect(stepTitle(wireStep(1, 'wait', { name: 'deploy' }), translate)).toBe('approval · deploy');
        expect(stepTitle(wireStep(2, 'llm', { output: { text: 'x', toolCalls: [{ toolName: 'deploy', input: {} }] } }), translate)).toBe('calls deploy');
        expect(stepTitle(wireStep(3, 'llm', { output: { text: 'done' } }), translate)).toBe('done');
    });

    it('shows duration, tokens and errors', () => {
        expect(stepMeta(wireStep(0, 'llm', { output: { usage: { inputTokens: 1200, outputTokens: 80 } } }), translate)).toBe('1.0 s · 1.3k tok');
        expect(stepMeta(wireStep(0, 'tool', { finishedAt: '2026-10-21T10:00:00.340Z', error: { code: 'x', message: 'y' } }), translate)).toBe('340 ms · error');
        expect(errorText({ code: 'github_request', message: 'GitHub 502' })).toBe('github_request · GitHub 502');
        expect(errorText('plain')).toBe('plain');
    });

    it('names the approver', () => {
        const output = waitOutput(wireStep(0, 'wait', { output: { approved: true, approver: { id: 'e2e', kind: 'token' } } }));

        expect(approverName(output)).toBe('e2e');
        expect(approverName(waitOutput(wireStep(0, 'wait')))).toBeUndefined();
    });
});

describe('wait step selection', () => {
    it('names the selected options by label, ids as fallback', () => {
        const step = wireStep(0, 'wait', {
            input: { options: [{ id: 'a', label: 'Alpha' }] },
            output: { approved: true, selected: ['a', 'z'] },
        });

        expect(selectedLabels(step)).toEqual(['Alpha', 'z']);
        expect(selectedLabels(wireStep(0, 'wait', { output: { approved: true } }))).toEqual([]);
    });
});

describe('compaction step labels', () => {
    const output = {
        stage: 'summary',
        messages: { before: 40, after: 12 },
        tokens: { before: 9000, after: 2100 },
        usage: { inputTokens: 8000, outputTokens: 300 },
    };

    it('titles a compaction step by its stage', () => {
        expect(stepTitle(wireStep(0, 'compaction', { name: 'summary', output }), translate)).toBe('summarized earlier history');
        expect(stepTitle(wireStep(0, 'compaction', { name: 'trim', output: { ...output, stage: 'trim' } }), translate)).toBe('trimmed old tool results');
    });

    it('shows what a compaction removed and the summary tokens in the meta line', () => {
        expect(stepMeta(wireStep(0, 'compaction', { name: 'summary', output }), translate))
            .toBe('1.0 s · 9k → 2.1k tokens · 12 messages · 8.3k tok');
        expect(stepMeta(wireStep(0, 'compaction', { name: 'trim', output: { ...output, usage: undefined } }), translate))
            .toBe('1.0 s · 9k → 2.1k tokens · 12 messages');
    });

    it('leaves out the figures of a compaction that changed nothing', () => {
        const same = { before: 9000, after: 9000 };
        const step = wireStep(0, 'compaction', {
            name: 'trim',
            output: {
                stage: 'trim',
                messages: { before: 5, after: 5 },
                tokens: same,
            },
            error: 'x',
        });

        expect(stepMeta(step, translate)).toBe('1.0 s · error');
    });

    it('leaves out the figures of a step without an output', () => {
        const step = wireStep(0, 'compaction', { name: 'trim', output: undefined });

        expect(compactionOutput(step)).toEqual({});
        expect(stepMeta(step, translate)).toBe('1.0 s');
    });

    it('does not count a compaction step as done', () => {
        const steps = [wireStep(0, 'llm'), wireStep(1, 'tool'), wireStep(2, 'compaction', { name: 'trim', output }), wireStep(3, 'wait')];

        expect(countDoneSteps(steps)).toBe(3);
        expect(countDoneSteps([])).toBe(0);
    });

    it('does not count a compaction step as a model step', () => {
        const steps = [wireStep(0, 'llm'), wireStep(1, 'compaction', { name: 'summary', output }), wireStep(2, 'llm')];

        expect(landedModelSteps(steps)).toBe(2);
    });
});
