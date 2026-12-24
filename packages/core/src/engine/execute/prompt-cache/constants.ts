/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { CacheBreakpoint } from './types.ts';

/** Anthropic refuses a request with more; the AI SDK reads system and messages before the tools and drops the later ones. */
export const PROMPT_CACHE_MAX_BREAKPOINTS = 4;

export const ANTHROPIC_CACHE_OPTIONS: CacheBreakpoint = { anthropic: { cacheControl: { type: 'ephemeral' } } };

export const BEDROCK_CACHE_OPTIONS: CacheBreakpoint = { bedrock: { cachePoint: { type: 'default' } } };
