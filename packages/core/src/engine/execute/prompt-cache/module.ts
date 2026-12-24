/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type {
    LanguageModel,
    ModelMessage,
    SystemModelMessage,
    ToolSet,
} from 'ai';
import { ANTHROPIC_CACHE_OPTIONS, BEDROCK_CACHE_OPTIONS, PROMPT_CACHE_MAX_BREAKPOINTS } from './constants.ts';
import {
    cacheMarkOf,
    isHourCacheMark,
    messageCacheMarks,
    withCacheBreakpoint,
} from './helpers.ts';
import type { CacheBreakpoint, ExecutionPromptCacheOptions } from './types.ts';

/**
 * The provider options of one breakpoint, or undefined when the model gets
 * none. An inference profile's ARN does not name its model: such a Bedrock
 * model needs `promptCache: true`.
 */
export function resolveCacheBreakpoint(model: LanguageModel, promptCache: boolean | undefined): CacheBreakpoint | undefined {
    if (promptCache === false) {
        return undefined;
    }

    const { provider, modelId } = typeof model === 'string' ? { provider: '', modelId: model } : model;

    if (provider === 'amazon-bedrock') {
        return promptCache || modelId.includes('anthropic') ? BEDROCK_CACHE_OPTIONS : undefined;
    }

    // @ai-sdk/amazon-bedrock/anthropic speaks Anthropic's format and reads its options
    const isAnthropic = provider === 'anthropic' || provider.startsWith('anthropic.') || provider.startsWith('bedrock.anthropic.');

    return promptCache || isAnthropic ? ANTHROPIC_CACHE_OPTIONS : undefined;
}

/**
 * Puts the cache breakpoints on copies of what one execution sends (internal):
 * the last message, the last system message and the last tool, in this order
 * of precedence while the total stays within the provider's limit. What the
 * agent's author marked counts and is never changed. Nothing it returns is stored.
 */
export class ExecutionPromptCache {
    protected readonly breakpoint: CacheBreakpoint;

    protected readonly markedInstructions: SystemModelMessage[];

    protected readonly markedTools: ToolSet;

    /** The breakpoints of the instructions and the tools, the same for every call. */
    protected readonly prefixMarks: number;

    /** A marked copy to its original: the SDK carries the messages of a call over to the next one. */
    protected readonly originals = new WeakMap<ModelMessage, ModelMessage>();

    constructor(options: ExecutionPromptCacheOptions) {
        const {
            breakpoint,
            configured,
            tools,
            activeTools,
        } = options;
        const { instructions } = configured;
        const sent = Object.entries(tools).filter(([name]) => activeTools?.includes(name) ?? true);
        const toolMarks = sent.map(([, tool]) => cacheMarkOf(tool.providerOptions)).filter((mark) => mark !== undefined);
        const instructionMarks = instructions.flatMap((message) => messageCacheMarks(message));
        const messageMarks = configured.messages.flatMap((message) => messageCacheMarks(message));

        this.breakpoint = breakpoint;
        this.markedInstructions = instructions;
        this.markedTools = tools;

        // one is kept for the last message
        let free = PROMPT_CACHE_MAX_BREAKPOINTS - 1 - toolMarks.length - instructionMarks.length - messageMarks.length;
        let prefixMarks = toolMarks.length + instructionMarks.length;
        const system = instructions.at(-1);
        // the API refuses a 5 minute breakpoint before a 1 hour one (order: tools, system, messages)
        const hourInMessages = messageMarks.some(isHourCacheMark);
        const hourAfterTools = hourInMessages || instructionMarks.some(isHourCacheMark);

        if (free > 0 && system && messageCacheMarks(system).length === 0 && !hourInMessages) {
            this.markedInstructions = [...instructions.slice(0, -1), withCacheBreakpoint(system, breakpoint)];
            free--;
            prefixMarks++;
        }

        // a deferred tool is not part of the prompt's prefix and takes no breakpoint
        const last = sent.findLast(([, tool]) => tool.providerOptions?.anthropic?.deferLoading !== true);

        if (free > 0 && last && cacheMarkOf(last[1].providerOptions) === undefined && !hourAfterTools) {
            this.markedTools = { ...tools, [last[0]]: withCacheBreakpoint(last[1], breakpoint) };
            prefixMarks++;
        }

        this.prefixMarks = prefixMarks;
    }

    /** The SDK instructions, the last system message marked unless it carries its own breakpoint. */
    instructions(): SystemModelMessage[] {
        return this.markedInstructions;
    }

    /** The tool set (same keys and order) with the last tool the model is sent marked on a copy. */
    tools(): ToolSet {
        return this.markedTools;
    }

    /** The call's messages: an earlier engine mark removed, the last message marked on a copy. */
    messages(messages: ModelMessage[]): ModelMessage[] {
        const restored = messages.map((message) => this.originals.get(message) ?? message);
        const last = restored.at(-1);
        const used = this.prefixMarks + restored.reduce((sum, message) => sum + messageCacheMarks(message).length, 0);

        if (!last || used >= PROMPT_CACHE_MAX_BREAKPOINTS || messageCacheMarks(last).length > 0) {
            return restored;
        }

        const marked = withCacheBreakpoint(last, this.breakpoint);

        this.originals.set(marked, last);

        return [...restored.slice(0, -1), marked];
    }
}
