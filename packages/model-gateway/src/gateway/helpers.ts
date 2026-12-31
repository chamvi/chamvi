/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { createHash } from 'node:crypto';
import type { HttpRouteResult } from '@chamvi/http';

export function sha256(text: string): string {
    return createHash('sha256').update(text).digest('hex');
}

/** The scopes the uses of a token id are counted in. */
export function usageScopes(id: string): {
    input: string; 
    output: string; 
    requests: string 
} {
    return {
        input: `model-gateway:${id}:input`,
        output: `model-gateway:${id}:output`,
        requests: `model-gateway:${id}:requests`,
    };
}

/** An error in the vendor's format, so its clients show the text. */
export function errorResult(status: number, message: string, headers: Record<string, string> = {}): HttpRouteResult {
    const type = {
        403: 'permission_error', 
        404: 'not_found_error', 
        429: 'rate_limit_error', 
    }[status] ?? 'api_error';

    return {
        status,
        headers,
        body: { type: 'error', error: { type, message } },
    };
}

/** Always a 403: Claude Code repeats a 401 until its timeout. */
export function refuse(message: string): HttpRouteResult {
    return errorResult(403, message);
}
