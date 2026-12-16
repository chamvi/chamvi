/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ApprovalValidator, RunValidator } from '@chamvi/core-kit';
import type { JsonSchemaType } from '@modelcontextprotocol/server';
import { NO_NUL } from '../constants.ts';

type Properties = Record<string, Record<string, unknown>>;

/** The `approve_run` arguments: the REST answer body as its validator describes it, plus the run id. */
export function buildApproveRunSchema(): JsonSchemaType {
    const { properties, required } = new ApprovalValidator().describe();

    return {
        type: 'object',
        properties: {
            runId: {
                type: 'string',
                minLength: 1,
                pattern: NO_NUL,
            },
            ...properties as Properties,
        },
        required: ['runId', ...required as string[]],
        additionalProperties: false,
    };
}

/** The `run_<agent>` arguments: the keys of the REST start body as its validator describes them, around the agent's payload schema. */
export function buildRunToolSchema(payload: unknown, maxWaitSeconds: number): JsonSchemaType {
    const { idempotencyKey, address } = new RunValidator().describe().properties as Properties;

    return {
        type: 'object',
        properties: {
            payload,
            idempotencyKey: {
                ...idempotencyKey,
                description: 'Dedupes starts over MCP; a key used over REST is a different scope.',
            },
            address,
            waitSeconds: {
                type: 'integer',
                minimum: 0,
                description: `Seconds to wait for the run to finish or pause for an approval, its own or a dispatched run's (at most ${maxWaitSeconds}). Default 0. A result waiting.kind approval names the run to answer with approve_run in waiting.runId; dispatch: the run still waits on its dispatched runs.`,
            },
        },
        additionalProperties: false,
    } as JsonSchemaType;
}
