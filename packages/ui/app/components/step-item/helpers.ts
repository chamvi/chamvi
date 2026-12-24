/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { TranslateSyncFn } from '@ilingo/vue';
import { TranslatorTranslationAgentKey, TranslatorTranslationNamespace, TranslatorTranslationRunKey } from '@chamvi/i18n';
import { isObject } from 'smob';
import type { CompactionStepOutput } from '@chamvi/core-kit';
import type { StepWire } from '@chamvi/http-kit';
import { formatTokens } from '../../runs/helpers/index.ts';

export type LlmOutput = {
    text?: string;
    finishReason?: string;
    toolCalls?: Array<{ toolName: string; input: unknown }>;
    usage?: { inputTokens?: number; outputTokens?: number };
};

export type WaitOutput = {
    approved?: boolean;
    reason?: string;
    approver?: {
        id: string;
        kind: string;
        name?: string
    };
    selected?: string[];
};

export function llmOutput(step: StepWire): LlmOutput {
    return isObject(step.output) ? step.output as LlmOutput : {};
}

export function waitOutput(step: StepWire): WaitOutput {
    return isObject(step.output) ? step.output as WaitOutput : {};
}

export function compactionOutput(step: StepWire): Partial<CompactionStepOutput> {
    return isObject(step.output) ? step.output as Partial<CompactionStepOutput> : {};
}

/** What a compaction step removed; undefined without figures or when it changed nothing (a failed summary). */
export function compactionFigures(step: StepWire): Pick<CompactionStepOutput, 'messages' | 'tokens'> | undefined {
    const { messages, tokens } = compactionOutput(step);

    if (!messages || !tokens || (messages.before === messages.after && tokens.before === tokens.after)) {
        return undefined;
    }

    return { messages, tokens };
}

/** `9k → 2.1k`: a figure before and after a compaction. */
export function beforeAfter(figure: { before: number; after: number }, format: (count: number) => string = String): string {
    return `${format(figure.before)} → ${format(figure.after)}`;
}

/** `code · message` of a step or run error. */
export function errorText(error: unknown): string {
    if (isObject(error)) {
        const code = typeof error.code === 'string' ? error.code : undefined;
        const message = typeof error.message === 'string' ? error.message : JSON.stringify(error);

        return code ? `${code} · ${message}` : message;
    }

    return String(error);
}

const runText = (translate: TranslateSyncFn, key: TranslatorTranslationRunKey, data?: Record<string, unknown>) => translate({
    namespace: TranslatorTranslationNamespace.RUN,
    key,
    ...(data ? { data } : {}),
});

export function stepTitle(step: StepWire, translate: TranslateSyncFn): string {
    const tool = () => step.name ?? runText(translate, TranslatorTranslationRunKey.STEP_TOOL);

    if (step.kind === 'wait') {
        return runText(translate, TranslatorTranslationRunKey.STEP_APPROVAL, { name: tool() });
    }

    if (step.kind === 'tool') {
        return tool();
    }

    if (step.kind === 'compaction') {
        // only a summary call can fail; without figures the trim before it changed nothing either
        if (step.error !== undefined && !compactionFigures(step)) {
            return runText(translate, TranslatorTranslationRunKey.STEP_COMPACTION_FAILED);
        }

        return runText(translate, step.name === 'summary' ?
            TranslatorTranslationRunKey.STEP_COMPACTION_SUMMARY :
            TranslatorTranslationRunKey.STEP_COMPACTION_TRIM);
    }

    const output = llmOutput(step);
    const calls = output.toolCalls?.map((call) => call.toolName) ?? [];

    if (calls.length > 0) {
        return runText(translate, TranslatorTranslationRunKey.STEP_CALLS, { tools: calls.join(', ') });
    }

    return output.text ? output.text.slice(0, 80) : (step.name ?? runText(translate, TranslatorTranslationRunKey.STEP_MODEL));
}

export function stepMeta(step: StepWire, translate: TranslateSyncFn): string {
    const ms = Date.parse(step.finishedAt) - Date.parse(step.startedAt);
    const parts = [ms >= 1000 ?
        translate({
            namespace: TranslatorTranslationNamespace.AGENT,
            key: TranslatorTranslationAgentKey.BUDGET_SECONDS,
            data: { value: (ms / 1000).toFixed(1) },
        }) :
        runText(translate, TranslatorTranslationRunKey.STEP_MILLISECONDS, { value: Math.max(0, ms) })];
    const isCompaction = step.kind === 'compaction';
    const figures = isCompaction ? compactionFigures(step) : undefined;

    if (figures) {
        parts.push(runText(translate, TranslatorTranslationRunKey.STEP_COMPACTION_SAVED, {
            before: formatTokens(figures.tokens.before),
            after: formatTokens(figures.tokens.after),
            messages: figures.messages.after,
        }));
    }

    // an llm and a compaction step carry their usage under the same key
    const usage = step.kind === 'llm' || isCompaction ? llmOutput(step).usage : undefined;

    if (usage) {
        const tokens = formatTokens((usage.inputTokens ?? 0) + (usage.outputTokens ?? 0));

        parts.push(runText(translate, TranslatorTranslationRunKey.TOKENS_SHORT, { tokens }));
    }

    if (step.error !== undefined) {
        parts.push(runText(translate, TranslatorTranslationRunKey.STEP_ERROR));
    }

    return parts.join(' · ');
}

export function approverName(output: WaitOutput): string | undefined {
    return output.approver ? (output.approver.name ?? output.approver.id) : undefined;
}

/** The labels of a wait step's selected options (from the step input's options), the ids when unknown. */
export function selectedLabels(step: StepWire): string[] {
    const { selected } = waitOutput(step);

    if (!Array.isArray(selected)) {
        return [];
    }

    const options = isObject(step.input) && Array.isArray(step.input.options) ? step.input.options : [];
    const labels = new Map<string, string>();

    for (const option of options) {
        if (isObject(option) && typeof option.id === 'string' && typeof option.label === 'string') {
            labels.set(option.id, option.label);
        }
    }

    return selected.map((id) => labels.get(id) ?? id);
}
