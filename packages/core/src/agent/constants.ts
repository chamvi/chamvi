/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

export const DEFAULT_MAX_STEPS = 20;
export const DEFAULT_TIMEOUT_MS = 15 * 60 * 1000;

/** The fraction of the context window at which a compaction starts (`context.thresholdPercent`). */
export const DEFAULT_CONTEXT_THRESHOLD_PERCENT = 0.9;

/** The trailing messages no compaction touches (`context.keepRecent`). */
export const DEFAULT_CONTEXT_KEEP_RECENT = 10;

/** How long a model call may stay silent before its first output (`modelTimeout.firstChunkMs`). */
export const DEFAULT_MODEL_FIRST_CHUNK_MS = 5 * 60 * 1000;

/** How long a model call may stay silent between two outputs (`modelTimeout.chunkMs`). */
export const DEFAULT_MODEL_CHUNK_MS = 2 * 60 * 1000;
