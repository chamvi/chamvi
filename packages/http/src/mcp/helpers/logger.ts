/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { format } from 'node:util';
import type { ILogger } from '@chamvi/core';
import type { SdkLogger } from '@modelcontextprotocol/server';

/** The MCP SDK's console-style diagnostics as entries of `logger`, the arguments formatted like `console`. */
export function toSdkLogger(logger: ILogger): SdkLogger {
    return {
        warn: (...args) => logger.warn(format(...args), { source: 'mcp' }),
        debug: (...args) => logger.debug(format(...args), { source: 'mcp' }),
    };
}
