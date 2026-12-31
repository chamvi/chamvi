/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ToolSet } from 'ai';
import { InvalidAgentDefinitionError, defineTool } from '@chamvi/core';
import { isObject } from 'smob';
import type { CodingResult, ICodingBackend } from '../backend/types.ts';
import {
    inputObject,
    objectSchema,
    requireString,
    signalOf,
    workspaceOf,
} from './helpers/index.ts';
import type { CodingWorkspaces } from './types.ts';

type CodingTaskInput = {
    task: string;
    workspace?: string;
};

/**
 * `coding_task`: hands a whole task to `backend`, in a workspace of the
 * calling run. No effect tool, like the other coding tools: after a crash the
 * task runs again on whatever the workspace holds then, and the backend tells
 * its agent so.
 */
export function codingTaskTools(workspaces: CodingWorkspaces, backend: ICodingBackend): ToolSet {
    if (!isObject(workspaces) || typeof workspaces.get !== 'function') {
        throw new InvalidAgentDefinitionError('codingTaskTools() needs a workspace manager (get).');
    }

    if (!backend || typeof backend.code !== 'function') {
        throw new InvalidAgentDefinitionError('codingTaskTools() needs a coding backend (code).');
    }

    return {
        coding_task: defineTool<CodingTaskInput, CodingResult>({
            // the backend read the repository, and the diff is made of it
            trust: { taint: true },
            description: 'Hand a whole coding task to a coding agent that works in the workspace on its own: it reads, edits and runs commands, ' +
                'for up to 30 minutes. Returns status (done, or stuck with the reason), a summary and the diff of everything that changed ' +
                'since the checkout. It sees only the task text and the repository, so state the goal, what you already know and how to check ' +
                'the result. A next call continues on the files as they are. It publishes nothing: review the diff, then push yourself. ' +
                'Do not change the workspace while it works.',
            inputSchema: objectSchema<CodingTaskInput>({
                task: {
                    type: 'string',
                    minLength: 1,
                    description: 'What to do, complete in itself.',
                },
            }, ['task']),
            execute: async (input, { context, abortSignal }) => {
                const body = inputObject(input);
                const task = requireString(body.task, 'task');
                const workspace = await workspaceOf(workspaces, body, context);

                return backend.code({
                    workspace,
                    task,
                    context,
                    signal: signalOf(abortSignal, context),
                });
            },
        }),
    };
}
