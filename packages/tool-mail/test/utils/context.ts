/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ToolSet } from 'ai';
import { createAgentState } from '@chamvi/core';
import type { IRunArtifacts, ToolContext } from '@chamvi/core';
import { createTestEngine } from '@chamvi/test-kit';

const NO_ARTIFACTS: IRunArtifacts = {
    put: async () => {
        throw new TypeError('artifacts are not used by the mail tools');
    },
    get: async () => undefined,
    list: async () => [],
};

/** A ToolContext of run `runId` started over http; `signal` defaults to one that never aborts. */
export function toolContext(runId: string, signal: AbortSignal = new AbortController().signal): ToolContext {
    return {
        // these tools reach no channel
        channels: {} as ToolContext['channels'],
        run: {
            runId,
            agent: 'assistant',
            trigger: {
                id: `env-${runId}`,
                agent: 'assistant',
                trigger: 'http',
                channel: 'http',
                payload: {},
                receivedAt: new Date(0),
            },
            signal,
        },
        state: createAgentState('assistant', undefined, createTestEngine({ agents: [] }).stateService),
        artifacts: NO_ARTIFACTS,
    };
}

/** Calls `tools[name].execute` as the AI SDK does, with the context and call options. */
export async function callTool<T = unknown>(
    tools: ToolSet,
    name: string,
    input: unknown,
    ctx: ToolContext,
    abortSignal?: AbortSignal,
    toolCallId = 'call-1',
): Promise<T> {
    const execute = tools[name]?.execute as ((i: unknown, o: unknown) => Promise<unknown>) | undefined;

    if (!execute) {
        throw new TypeError(`no tool ${name}`);
    }

    return await execute(input, {
        toolCallId,
        messages: [],
        context: ctx,
        abortSignal,
    }) as T;
}
