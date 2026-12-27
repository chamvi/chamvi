/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { TasksExtension } from '@modelcontextprotocol/server/ext/tasks';
import type { HttpContext } from '../../app/types.ts';
import type { Principal } from '../../auth/types.ts';
import type { IRunHttpService } from '../../runs/types.ts';
import { toPrincipalKey } from '../helpers/index.ts';
import { MCP_TASK_POLL_MS } from './constants.ts';
import { RunTaskStore } from './store.ts';

/** The Tasks extension of one request's server, over the runs its principal started. */
export function createRunTasks(ctx: HttpContext, runs: IRunHttpService, principal: Principal): TasksExtension {
    return new TasksExtension(new RunTaskStore(ctx, runs, principal), {
        principal: () => toPrincipalKey(principal),
        defaultTtlMs: null,
        defaultPollIntervalMs: MCP_TASK_POLL_MS,
    });
}
