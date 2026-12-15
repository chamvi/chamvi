/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { RunStatus } from '@chamvi/core-kit';
import { fromJsonSchema } from '@modelcontextprotocol/server';
import type { RunToolResult } from '../types.ts';

const STRING = { type: 'string' } as const;
const STRINGS = { type: 'array', items: STRING } as const;

const APPROVAL_WAIT = {
    type: 'object',
    description: 'An approval is pending: answer it with approve_run on runId.',
    properties: {
        kind: { const: 'approval' },
        runId: STRING,
        agent: STRING,
        toolName: STRING,
        title: STRING,
        body: STRING,
        artifacts: STRINGS,
        options: {
            type: 'array',
            description: 'The choices: pass the chosen ids as approve_run\'s selected.',
            items: {
                type: 'object',
                properties: {
                    id: STRING,
                    label: STRING,
                    detail: STRING,
                    artifacts: STRINGS,
                },
                required: ['id', 'label'],
            },
        },
        multiple: { type: 'boolean' },
        expiresAt: STRING,
    },
    required: ['kind', 'runId', 'agent', 'toolName', 'title', 'expiresAt'],
} as const;

const DISPATCH_WAIT = {
    type: 'object',
    description: 'The run waits on the runs it dispatched.',
    properties: {
        kind: { const: 'dispatch' },
        toolName: STRING,
        runIds: STRINGS,
        expiresAt: STRING,
    },
    required: ['kind', 'toolName', 'runIds', 'expiresAt'],
} as const;

const REMOTE_WAIT = {
    type: 'object',
    description: 'The run waits on a run at a peer; a pending approval is answered there (approval.url), never with approve_run.',
    properties: {
        kind: { const: 'remote' },
        runId: STRING,
        agent: STRING,
        peer: STRING,
        remoteAgent: STRING,
        remoteRunId: STRING,
        expiresAt: STRING,
        approval: {
            type: 'object',
            properties: {
                runId: STRING,
                approvalId: STRING,
                title: STRING,
                url: STRING,
            },
            required: ['runId', 'approvalId', 'title'],
        },
    },
    required: ['kind', 'runId', 'agent', 'peer', 'remoteAgent', 'remoteRunId', 'expiresAt'],
} as const;

/**
 * What every `run_<agent>` tool answers. The SDK checks a result against it
 * after the run was dispatched and answers a mismatch as a tool error
 * without the run id, so it states the shape only (no limits, no formats,
 * other keys allowed); the types of `RunToolResult` hold the rest.
 */
export const RUN_TOOL_OUTPUT = fromJsonSchema<RunToolResult>({
    type: 'object',
    properties: {
        runId: STRING,
        status: { type: 'string', enum: Object.values(RunStatus) },
        deduplicated: { type: 'boolean', description: 'True when the idempotency key named an existing run.' },
        output: { description: 'The output of a completed run: text, or the agent\'s structured output.' },
        error: {
            type: 'object',
            properties: { code: STRING, message: STRING },
            required: ['code', 'message'],
        },
        waiting: { anyOf: [APPROVAL_WAIT, DISPATCH_WAIT, REMOTE_WAIT] },
    },
    required: ['runId', 'status', 'deduplicated'],
});
