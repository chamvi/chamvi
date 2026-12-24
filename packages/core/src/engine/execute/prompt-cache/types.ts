/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { SystemModelMessage, ToolSet } from 'ai';
import type { ConfiguredInstructions } from '../run/types.ts';

/** The provider options that mark one cache breakpoint. */
export type CacheBreakpoint = NonNullable<SystemModelMessage['providerOptions']>;

export type ExecutionPromptCacheOptions = {
    breakpoint: CacheBreakpoint;
    configured: ConfiguredInstructions;
    tools: ToolSet;
    /** The tools the model is sent; undefined for all of them. */
    activeTools: string[] | undefined;
};
