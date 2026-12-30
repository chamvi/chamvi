/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { isObject } from 'smob';
import { CONTEXT_OVERFLOW_PATTERNS, RATE_LIMIT_PATTERN } from './constants.ts';

/** Where an error keeps what it wraps: a RetryError, a cause, a provider's parsed answer or stream frame. */
const NESTED_KEYS = ['lastError', 'cause', 'data', 'error', 'response'];

/** The error and everything it wraps; never the request, which holds the conversation. */
function errorLayers(error: unknown): Set<unknown> {
    const layers = new Set([error]);

    // a set also visits what is added while it is read, and each layer once
    for (const layer of layers) {
        if (isObject(layer)) {
            for (const key of NESTED_KEYS) {
                layers.add(layer[key]);
            }
        }
    }

    return layers;
}

/**
 * Whether a model call failed because its input does not fit the context
 * window, told by the provider's status, code and message (sources:
 * .agents/references/ai-sdk.md). A rate limit counted in tokens is none.
 */
export function isContextOverflow(error: unknown): boolean {
    let overflow = false;

    for (const layer of errorLayers(error)) {
        const text = isObject(layer) ? `${layer.code} ${layer.message}` : String(layer);

        if (RATE_LIMIT_PATTERN.test(text) || (isObject(layer) && layer.statusCode === 429)) {
            return false;
        }

        overflow ||= CONTEXT_OVERFLOW_PATTERNS.some((pattern) => pattern.test(text));
    }

    return overflow;
}
