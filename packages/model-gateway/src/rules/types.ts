/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

/** A request the rules let through: `body` is what is sent, serialized from the parsed one. */
export type CheckedRequest = {
    body: string;
    /** `max_tokens`; 0 for a count, which generates nothing. */
    maxTokens: number;
};

/** `problem`: a fixed text, never a value of the request. */
export type RequestCheck = CheckedRequest | { problem: string };
