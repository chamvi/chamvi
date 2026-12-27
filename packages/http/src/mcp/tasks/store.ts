/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { RunNotFoundError } from '@chamvi/core';
import type { Run } from '@chamvi/core-kit';
import { ProtocolError, ProtocolErrorCode } from '@modelcontextprotocol/server';
import type {
    CreateTaskParams,
    DetailedTask,
    Task,
    TaskStore,
} from '@modelcontextprotocol/server/ext/tasks';
import type { HttpContext } from '../../app/types.ts';
import type { Principal } from '../../auth/types.ts';
import { isSettled } from '../../runs/stream/helpers.ts';
import type { IRunHttpService } from '../../runs/types.ts';
import { toProtocolError } from '../helpers/index.ts';
import { isOwnTask, toDetailedTask, toStartedTask } from './helpers.ts';

/**
 * The tasks of one request's principal: a task is the run `run_<agent>`
 * dispatched, its id the run id, its state read from the run each time.
 * Nothing is kept here, so it answers after a restart and on every replica.
 * A run the principal did not start through MCP is an unknown task.
 */
export class RunTaskStore implements TaskStore {
    protected ctx: HttpContext;

    protected runs: IRunHttpService;

    protected principal: Principal;

    constructor(ctx: HttpContext, runs: IRunHttpService, principal: Principal) {
        this.ctx = ctx;
        this.runs = runs;
        this.principal = principal;
    }

    /** The task of an already dispatched run (`context.runId`). The run goes on: a failed read must not cost the client its id. */
    async create(params: CreateTaskParams): Promise<Task> {
        const runId = String(params.context?.runId);

        try {
            const run = await this.find(runId);

            if (run) {
                return await toDetailedTask(this.ctx, run, this.principal);
            }
        } catch (error) {
            this.ctx.onError(error);

            return toStartedTask(runId, new Date(this.ctx.clock.now()));
        }

        throw new RunNotFoundError(runId);
    }

    async get(taskId: string): Promise<DetailedTask | undefined> {
        return this.guard(async () => {
            const run = await this.find(taskId);

            return run && toDetailedTask(this.ctx, run, this.principal);
        });
    }

    /** No task asks for input: an approval is answered with `approve_run`. */
    async update(taskId: string): Promise<boolean> {
        return this.guard(async () => {
            const run = await this.find(taskId);

            if (!run) {
                return false;
            }

            throw new ProtocolError(ProtocolErrorCode.InvalidParams, 'The task requests no input; answer an approval with approve_run.');
        });
    }

    async cancel(taskId: string): Promise<boolean> {
        return this.guard(async () => {
            const run = await this.find(taskId);

            if (!run) {
                return false;
            }

            if (isSettled(run)) {
                return true;
            }

            try {
                await this.runs.cancel(taskId, this.principal);
            } catch (error) {
                const current = await this.find(taskId);

                // settled between the read and the cancel: nothing left to cancel
                if (!current || !isSettled(current)) {
                    throw error;
                }
            }

            return true;
        });
    }

    protected async find(taskId: string): Promise<Run | undefined> {
        const run = await this.ctx.runService.findOne(taskId);

        return run && isOwnTask(run, this.principal) ? run : undefined;
    }

    protected async guard<T>(fn: () => Promise<T>): Promise<T> {
        try {
            return await fn();
        } catch (error) {
            throw toProtocolError(this.ctx, error);
        }
    }
}
