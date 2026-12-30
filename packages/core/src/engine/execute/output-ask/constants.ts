/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

/** The asks a run gets for a final answer its output schema refuses, across its executions. */
export const OUTPUT_ASK_MAX = 2;

/** The provider options of a stored ask: its identity, taken off before a model call. */
export const OUTPUT_ASK_OPTIONS = { chamvi: { outputAsk: true } };

export const OUTPUT_ASK_MAX_ISSUES = 20;

/** Characters of an issue's path, and of what the schema expects there. */
export const OUTPUT_ASK_MAX_LENGTH = 200;
