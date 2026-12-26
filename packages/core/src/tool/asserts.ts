/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { InvalidAgentDefinitionError } from '../errors/index.ts';
import type { ToolPrepare } from './types.ts';

/** `retain`, when given, is a boolean (InvalidAgentDefinitionError). */
export function assertToolRetain(value: unknown): void {
    if (value !== undefined && typeof value !== 'boolean') {
        throw new InvalidAgentDefinitionError('A tool\'s retain must be a boolean.');
    }
}

/** `prepare`, when given, is a function (InvalidAgentDefinitionError). */
export function assertToolPrepare(value: unknown): asserts value is ToolPrepare | undefined {
    if (value !== undefined && typeof value !== 'function') {
        throw new InvalidAgentDefinitionError('A tool\'s prepare must be a function.');
    }
}
