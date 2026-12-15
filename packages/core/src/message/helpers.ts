/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ValidationError } from '@chamvi/errors';
import { validateModelMessages } from 'ai';
import type { ModelMessage, SystemModelMessage } from 'ai';
import { isObject } from 'smob';
import type { AgentInstruction, AgentInstructions } from '../agent/types.ts';
import { InvalidAgentDefinitionError } from '../errors/index.ts';

/** Validate the configuration boundary; native SDK validation owns role-specific content. */
export function assertInstructions(value: unknown): asserts value is AgentInstructions {
    if (typeof value === 'string') {
        return;
    }

    const validMessages = Array.isArray(value) && Array.from(value).every((message) => isObject(message) &&
        (message.role === 'system' || message.role === 'user' || message.role === 'assistant'));

    if (!validMessages) {
        throw new InvalidAgentDefinitionError('Agent instructions must be a string or an array of system, user or assistant messages.');
    }
}

export function normalizeInstructions(value: AgentInstructions): readonly AgentInstruction[] {
    assertInstructions(value);

    return typeof value === 'string' ? [{ role: 'system', content: value }] : value;
}

/** Only the leading system run can use SDK instructions without reordering examples. */
export function splitInstructions(...values: AgentInstructions[]): { instructions: SystemModelMessage[]; messages: AgentInstruction[] } {
    const instructions: SystemModelMessage[] = [];
    const messages: AgentInstruction[] = [];

    for (const value of values) {
        for (const message of normalizeInstructions(value)) {
            if (message.role === 'system' && messages.length === 0) {
                instructions.push(message);
            } else {
                messages.push(message);
            }
        }
    }

    return { instructions, messages };
}

/** SDK system-message opt-in applies only to the trusted configured prefix. */
export function assertTranscriptMessages(messages: ModelMessage[]): void {
    const hasSystemMessages = messages.some((message) => message.role === 'system');

    if (hasSystemMessages) {
        throw new ValidationError('Run transcript messages must not contain system roles.');
    }
}

/**
 * Refuses a local call a later assistant message leaves open: the SDK lets
 * it pass as a trailing one, but a replay only reads the last assistant
 * message (`pendingToolCalls()`), so it would never be answered.
 */
function assertNoHiddenCall(messages: ModelMessage[]): void {
    const last = messages.findLastIndex((message) => message.role === 'assistant');
    const open = new Map<string, number>();

    for (const [index, message] of messages.entries()) {
        if (typeof message.content === 'string') {
            continue;
        }

        for (const part of message.content) {
            if (part.type === 'tool-call' && !part.providerExecuted && index < last) {
                open.set(part.toolCallId, index);
            } else if (part.type === 'tool-result') {
                open.delete(part.toolCallId);
            }
        }
    }

    const [hidden] = open.values();

    if (hidden !== undefined) {
        throw new ValidationError(`The run's transcript is malformed: missing-tool-result at message ${hidden}.`);
    }
}

/**
 * Checks a run's whole stored transcript before its pending calls are read:
 * no system role, every tool result after its call and of its tool, each
 * call answered once. Calls left open at the end pass (a suspended
 * `approve()` or `waitForDispatch()`). The error names the problem's kind
 * and position only: the SDK's own messages quote ids and tool names.
 */
export function assertStoredTranscript(messages: ModelMessage[]): void {
    const { issues } = validateModelMessages({
        messages,
        allowSystemMessages: false,
        allowTrailingPendingToolCalls: true,
    });
    const [issue] = issues;

    if (!issue) {
        assertNoHiddenCall(messages);

        return;
    }

    const position = [
        ...(issue.messageIndex === undefined ? [] : [`message ${issue.messageIndex}`]),
        ...(issue.partIndex === undefined ? [] : [`part ${issue.partIndex}`]),
    ].join(', ');

    throw new ValidationError(`The run's transcript is malformed: ${issue.code}${position ? ` at ${position}` : ''}.`);
}
