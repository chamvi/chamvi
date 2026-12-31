/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

/** What a run token carries, sealed. */
export type RunTokenClaims = {
    /** Derived from the run and the tool call: the usage is counted under it. */
    id: string;
    runId: string;
    provider: string;
    /** The model ids a request may name. */
    models: string[];
    /** Input and output tokens the calls of this id may use together. */
    maxTokens: number;
    /** Epoch milliseconds. */
    expiresAt: number;
};
