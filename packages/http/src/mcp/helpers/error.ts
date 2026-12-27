/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ProtocolError, ProtocolErrorCode } from '@modelcontextprotocol/server';
import type { HttpContext } from '../../app/types.ts';
import { isToolRefusal } from './result.ts';

/**
 * What an extension method (outside a tool call) throws for `error`: a
 * protocol error as it is, a refusal (as `runTool` tells them) as an invalid
 * request with its message, anything else as an internal error without it,
 * the cause going to `onError`.
 */
export function toProtocolError(ctx: HttpContext, error: unknown): ProtocolError {
    if (error instanceof ProtocolError) {
        return error;
    }

    if (isToolRefusal(error)) {
        return new ProtocolError(ProtocolErrorCode.InvalidRequest, error.message);
    }

    ctx.onError(error);

    return new ProtocolError(ProtocolErrorCode.InternalError, 'Internal Server Error');
}
