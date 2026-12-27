/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { AsyncLocalStorage } from 'node:async_hooks';
import type { Run } from '@chamvi/core-kit';
import { ForbiddenError } from '@chamvi/errors';
import { RunNotFoundError } from '@chamvi/core';
import { EventsError, EventsExtension } from '@modelcontextprotocol/server/ext/events';
import type { CheckContext, EventContext, EventResult } from '@modelcontextprotocol/server/ext/events';
import { acquireStreamSlot } from '../../app/helpers/index.ts';
import type { HttpContext } from '../../app/types.ts';
import type { Principal } from '../../auth/types.ts';
import { serializeRun, serializeStep } from '../../runs/helpers/index.ts';
import { isSettled } from '../../runs/stream/helpers.ts';
import type { IRunHttpService } from '../../runs/types.ts';
import { readRequestExtra, toPrincipalKey, toProtocolError } from '../helpers/index.ts';
import {
    NO_STEP,
    POLL_LEASE_MS,
    RUN_STEP_EVENT,
    RUN_STEP_PAGE,
    RUN_UPDATED_EVENT,
    SUBSCRIPTIONS_PER_STREAM,
} from './constants.ts';
import {
    RUN_EVENT_INPUT,
    RUN_PAYLOAD,
    STEP_PAYLOAD,
    advanceStepPosition,
    parseStepCursor,
    settledRun,
    toPayload,
    toRunCursor,
    toStepCursor,
    unknownRun,
} from './helpers.ts';
import type { RunEventArgs } from './types.ts';

/**
 * `run.updated` and `run.step` of the MCP Events extension, one instance per
 * endpoint. Each check reads the store, so a cursor resumes after a restart
 * and on another replica, and checks the read permission again. The SDK hands
 * a check only the principal's key: the principal itself comes from the
 * request that opened the subscription (`run()`), whose async context the
 * SDK's timers keep.
 */
export class RunEvents {
    readonly extension: EventsExtension;

    protected ctx: HttpContext;

    protected runs: IRunHttpService;

    protected principals = new AsyncLocalStorage<Principal>();

    /** The `stream.maxOpen` slots push subscriptions hold, by subscription id. */
    protected slots = new Map<string, () => void>();

    constructor(ctx: HttpContext, runs: IRunHttpService) {
        this.ctx = ctx;
        this.runs = runs;
        this.extension = new EventsExtension({
            getPrincipal: (requestCtx) => {
                const extra = readRequestExtra(requestCtx.http?.authInfo?.extra);

                return extra ? toPrincipalKey(extra.principal) : null;
            },
            maxSubscriptions: ctx.maxOpenStreams * SUBSCRIPTIONS_PER_STREAM,
            // the SDK asks a client to poll at least twice within it
            pollSubscriptionTtlMs: Math.max(POLL_LEASE_MS, ctx.streamPollMs * 2),
            checkIntervalMs: ctx.streamPollMs,
            onerror: ctx.onError,
        });

        const definition = {
            inputSchema: RUN_EVENT_INPUT,
            delivery: { webhook: false },
            onSubscribe: (event: EventContext, args: RunEventArgs) => this.subscribe(event, args),
            onUnsubscribe: (event: EventContext) => this.release(event.subscriptionId),
        } as const;

        this.extension.registerEvent(RUN_UPDATED_EVENT, {
            ...definition,
            payloadSchema: RUN_PAYLOAD,
            description: 'A run changed: its latest state, not every state in between. A push stream ends after the completed, failed or cancelled state; stop polling then.',
            check: (event, args, cursor) => this.guard(() => this.checkRun(event, args, cursor)),
        });
        this.extension.registerEvent(RUN_STEP_EVENT, {
            ...definition,
            payloadSchema: STEP_PAYLOAD,
            description: 'The run finished a step. The cursor names the last step seen: -1 replays every step.',
            check: (event, args, cursor) => this.guard(() => this.checkSteps(event, args, cursor)),
        });
    }

    /** Serves a request as `principal`: the subscriptions it opens are checked with it. */
    run<T>(principal: Principal, fn: () => T): T {
        return this.principals.run(principal, fn);
    }

    protected async subscribe(event: EventContext, args: RunEventArgs): Promise<void> {
        await this.guard(() => this.readRun(event, args));

        // a poll holds nothing open between two requests
        if (event.mode !== 'push') {
            return;
        }

        const release = acquireStreamSlot(this.ctx);

        if (!release) {
            throw new EventsError('resourceExhausted', 'Too many open streams, retry later.', {
                limit: 'subscriptions',
                max: this.ctx.maxOpenStreams,
            });
        }

        this.slots.set(event.subscriptionId, release);
    }

    protected release(subscriptionId: string): void {
        this.slots.get(subscriptionId)?.();
        this.slots.delete(subscriptionId);
    }

    protected async checkRun(event: CheckContext, args: RunEventArgs, cursor: string | null): Promise<EventResult> {
        const run = await this.readRun(event, args);
        const data = toPayload(serializeRun(run, this.ctx.agents));
        const current = toRunCursor(data);

        if (cursor === current) {
            this.assertOpen(event, run);
        }

        return {
            events: cursor === current ? [] : [{
                eventId: `${run.id}:${current}`,
                timestamp: run.updatedAt.toISOString(),
                data,
            }],
            cursor: current,
            nextPollMs: this.ctx.streamPollMs,
        };
    }

    protected async checkSteps(event: CheckContext, args: RunEventArgs, cursor: string | null): Promise<EventResult> {
        const run = await this.readRun(event, args);
        const { streamPollMs: nextPollMs } = this.ctx;

        if (cursor === null) {
            const steps = await this.ctx.stepService.find(run.id);

            return {
                events: [],
                cursor: toStepCursor(steps.reduce(advanceStepPosition, NO_STEP)),
                nextPollMs,
            };
        }

        let position = parseStepCursor(cursor);
        const { index, count } = position;
        const limit = event.maxEvents ?? RUN_STEP_PAGE;
        // no step has index -1, so nothing of it is skipped
        const seen = index < 0 ? 0 : count;
        // the steps of the position's index are read again: one may have been stored since
        const steps = await this.ctx.stepService.find(run.id, { fromIndex: Math.max(index, 0), limit: seen + limit + 1 });
        const waiting = steps.slice(steps.slice(0, seen).filter((step) => step.index === index).length);

        if (waiting.length === 0) {
            this.assertOpen(event, run);
        }

        const events = waiting.slice(0, limit).map((step) => {
            position = advanceStepPosition(position, step);

            return {
                eventId: `${run.id}:${toStepCursor(position)}`,
                timestamp: step.finishedAt.toISOString(),
                data: toPayload(serializeStep(step)),
            };
        });

        return {
            events,
            cursor: toStepCursor(position),
            hasMore: events.length < waiting.length,
            nextPollMs,
        };
    }

    /**
     * Ends a push stream that delivered all a settled run has: it would hold
     * its slot for nothing. A poll holds none and is just empty.
     */
    protected assertOpen(event: EventContext, run: Run): void {
        if (event.mode === 'push' && isSettled(run)) {
            throw settledRun(run);
        }
    }

    /** The run, checked for the subscription's principal on every call; a missing and an unreadable run alike are unknown. */
    protected async readRun(event: EventContext, args: RunEventArgs): Promise<Run> {
        const principal = this.principals.getStore();

        // fails closed should the async context ever name someone else
        if (!principal || toPrincipalKey(principal) !== event.principal) {
            throw unknownRun();
        }

        try {
            return await this.runs.getReadable(args.runId, principal);
        } catch (error) {
            if (error instanceof RunNotFoundError || error instanceof ForbiddenError) {
                throw unknownRun();
            }

            throw error;
        }
    }

    /** The SDK sends a thrown error's message to the client: an internal one goes to `onError` instead. */
    protected async guard<T>(fn: () => Promise<T>): Promise<T> {
        try {
            return await fn();
        } catch (error) {
            throw toProtocolError(this.ctx, error);
        }
    }
}
