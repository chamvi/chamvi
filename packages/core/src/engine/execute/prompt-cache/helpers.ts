/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ModelMessage } from 'ai';
import { isObject } from 'smob';
import type { CacheBreakpoint } from './types.ts';

/** The breakpoint provider options already hold (every spelling the provider packages read), or undefined. */
export function cacheMarkOf(options: unknown): unknown {
    if (!isObject(options)) {
        return undefined;
    }

    const {
        anthropic, 
        amazonBedrock, 
        bedrock, 
    } = options;

    return (isObject(anthropic) ? anthropic.cacheControl ?? anthropic.cache_control : undefined) ??
        (isObject(amazonBedrock) ? amazonBedrock.cachePoint : undefined) ??
        (isObject(bedrock) ? bedrock.cachePoint : undefined) ??
        undefined;
}

/** Every breakpoint a message holds: its own, its parts' and those of a tool result's output. */
export function messageCacheMarks(message: ModelMessage): unknown[] {
    const holders: unknown[] = [message];

    if (typeof message.content !== 'string') {
        for (const part of message.content) {
            holders.push(part);

            if (part.type === 'tool-result') {
                holders.push(part.output, ...(part.output.type === 'content' ? part.output.value : []));
            }
        }
    }

    return holders
        .map((holder) => cacheMarkOf((holder as { providerOptions?: unknown }).providerOptions))
        .filter((mark) => mark !== undefined);
}

export function isHourCacheMark(mark: unknown): boolean {
    return isObject(mark) && mark.ttl === '1h';
}

/** A copy of `target` with the breakpoint added to its provider options. */
export function withCacheBreakpoint<T extends { providerOptions?: CacheBreakpoint }>(target: T, breakpoint: CacheBreakpoint): T {
    const providerOptions = { ...target.providerOptions };

    for (const [provider, options] of Object.entries(breakpoint)) {
        providerOptions[provider] = { ...providerOptions[provider], ...options };
    }

    return { ...target, providerOptions };
}
