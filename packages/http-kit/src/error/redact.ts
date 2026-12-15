/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { cloneClientError, redactClientError } from 'hapic';
import type { ClientError } from 'hapic';
import { ApiError } from './module.ts';

/**
 * The client's default `errorTransform`: a failed request's error without
 * the request's headers, body and query, and without its cause, whose
 * message may name any of them. Only an `ApiError` a transport threw stays
 * as the cause: it is a mapped error the domain APIs rethrow.
 */
export function redactRequestError(error: ClientError): ClientError {
    const redacted = redactClientError(error);

    return error.cause instanceof ApiError ? cloneClientError(redacted, { cause: error.cause }) : redacted;
}
