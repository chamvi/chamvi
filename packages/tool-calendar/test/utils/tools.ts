/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ToolSet } from 'ai';
import { createAgentState, createDestinationGuard } from '@chamvi/core';
import type { IDestinationGuard, IRunArtifacts, ToolContext } from '@chamvi/core';
import { createTestEngine } from '@chamvi/test-kit';
import type { ICalendarClient } from '@chamvi/tool-calendar';
import { bindProvided } from '../../../core/src/context/helpers.ts';
import { CALENDAR_CONTEXT } from '../../src/context/constants.ts';

/** The app env of the specs that store accounts on the fake server, whose names a guard would look up for real. */
export const ALLOW_PRIVATE_ENV = { CONNECTIONS_ALLOW_PRIVATE: 'true' };

/** The real guard on a fake lookup: every name is public but the ones of `privateHosts`. `hosts` holds the names asked for. */
export function createLookupGuard(privateHosts: readonly string[] = []): IDestinationGuard & { hosts: string[] } {
    const hosts: string[] = [];
    const guard = createDestinationGuard({
        lookup: async (hostname) => {
            hosts.push(hostname);

            return [{ address: privateHosts.includes(hostname) ? '10.0.0.5' : '93.184.216.34', family: 4 }];
        },
    });

    return { ...guard, hosts };
}

const NO_ARTIFACTS: IRunArtifacts = {
    put: async () => {
        throw new TypeError('artifacts are not used by the calendar tools');
    },
    get: async () => undefined,
    list: async () => [],
};

/** A ToolContext of the run `runId`, with `client` provided as the engine would (none without it). */
export function toolContext(client?: ICalendarClient, signal?: AbortSignal, runId = 'run-1'): ToolContext {
    const ctx: ToolContext = {
        // the calendar tools reach no channel
        channels: {} as ToolContext['channels'],
        run: {
            runId,
            agent: 'planner',
            trigger: {
                id: 'env-1',
                agent: 'planner',
                trigger: 'http',
                channel: 'http',
                payload: {},
                receivedAt: new Date('2026-11-01T00:00:00Z'),
            },
            signal: signal ?? new AbortController().signal,
        },
        state: createAgentState('planner', undefined, createTestEngine({ agents: [] }).stateService),
        artifacts: NO_ARTIFACTS,
    };

    if (client) {
        bindProvided(ctx, new Map([[CALENDAR_CONTEXT, client]]));
    }

    return ctx;
}

/** Calls `tools[name].execute` as the AI SDK does, with the context (as the call `toolCallId`). */
export async function callTool<T = unknown>(tools: ToolSet, name: string, input: unknown, ctx: ToolContext, toolCallId = 'call-1'): Promise<T> {
    const execute = tools[name]?.execute as ((i: unknown, o: unknown) => Promise<unknown>) | undefined;

    if (!execute) {
        throw new TypeError(`no tool ${name}`);
    }

    return await execute(input, {
        toolCallId,
        messages: [],
        context: ctx,
    }) as T;
}
