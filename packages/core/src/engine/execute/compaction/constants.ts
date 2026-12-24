/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

/** Characters counted as one token by the estimate; the next reported usage corrects it. */
export const COMPACTION_CHARS_PER_TOKEN = 4;

/** A tool result above this many characters is trimmed. */
export const COMPACTION_RESULT_MAX_CHARS = 4000;

export const COMPACTION_RESULT_HEAD_CHARS = 1500;

export const COMPACTION_RESULT_TAIL_CHARS = 1500;

/** The fraction of the window the estimate grows by before an execution compacts again. */
export const COMPACTION_GROWTH_PERCENT = 0.1;

/** The marker between head and tail; `{count}` is the removed length in characters. */
export const COMPACTION_TRIM_MARKER = '\n[chamvi: {count} characters removed by compaction]\n';
