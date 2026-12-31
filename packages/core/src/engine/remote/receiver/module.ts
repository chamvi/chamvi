/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { PeerParent, RemoteApproval, Run } from '@chamvi/core-kit';
import { pendingApprovalOf } from '../../../dispatch/descendants.ts';
import { ancestorsOf, isRunSettled } from '../../../dispatch/helpers/index.ts';
import { ChannelNotFoundError, TimeoutError } from '../../../errors/index.ts';
import { deliverOnce } from '../../notify/module.ts';
import {
    peerNotifyKey,
    peerParentOf,
    peerRequest,
    withDeadline,
} from '../helpers/index.ts';
import type { PeerReceiverContext } from '../types.ts';
import type { IEnginePeerReceiver } from './types.ts';

type PendingApproval = Pick<RemoteApproval, 'runId' | 'approvalId'>;

/** Whether `run` still waits on exactly `approval`. */
function isPendingIn(run: Run, approval: PendingApproval): boolean {
    const current = pendingApprovalOf(run);

    return current?.runId === approval.runId && current.approvalId === approval.approvalId;
}

/**
 * The receiver side of remote agents: the signals this app sends to the
 * peer that started one of its runs (the stand-in's wake, the notification
 * of an approval pending below it). Built by the engine only with peers.
 */
export class EnginePeerReceiver implements IEnginePeerReceiver {
    protected readonly ctx: PeerReceiverContext;

    /** Whether a pass of retryNotifications() runs: at most one at a time, however many approvals wait. */
    protected retrying = false;

    /** The listed approvals a pass has nothing left to do for: never read again, dropped once no longer listed. */
    protected settled: ReadonlySet<string> = new Set();

    constructor(ctx: PeerReceiverContext) {
        this.ctx = ctx;
    }

    /**
     * The receiver's signals to the peer that started a run (detached, best
     * effort, never blocking `run`): when a run with a `peer` parent settles,
     * the content-free wake of its stand-in; when an approval became pending in
     * `run` (its own, or a nested stand-in's remote one), the wake of the
     * stand-in whose peer-started run is `run` or one of its ancestors (up
     * `parentRunId`), and the notification to that peer's `approvals`
     * destination. A wake goes out only to a peer with `outgoing`; a failure
     * reaches onError only.
     */
    onRunEvent(run: Run): void {
        try {
            this.sendSignals(run);
        } catch (error) {
            this.ctx.onError(error, run);
        }
    }

    protected sendSignals(run: Run): void {
        const { ctx } = this;

        if (isRunSettled(run)) {
            const parent = peerParentOf(run);

            if (parent) {
                this.sendWake(run, parent);
            }

            return;
        }

        if (!this.mayNotify(run)) {
            return;
        }

        ctx.detach(async (signal) => {
            const caller = await this.read(signal, () => this.findCaller(run));

            if (!caller) {
                return;
            }

            this.sendWake(caller.root, caller.parent);
            await this.notifyApproval(caller.holder, caller.parent.peer, signal);
        }, run);
    }

    retryNotifications(listed: readonly Run[], now: number): void {
        const { ctx } = this;

        if (this.retrying) {
            return;
        }

        const notifies = ctx.peers.names().some((name) => ctx.peers.settings(name).approvals);

        if (!notifies) {
            return;
        }

        const waiting = new Map<string, Run>();

        for (const run of listed) {
            const approval = pendingApprovalOf(run);

            if (approval && this.mayNotify(run) && run.waiting && run.waiting.expiresAt.getTime() > now) {
                // a stand-in's remote approval id is unique in its own remote run only
                waiting.set(JSON.stringify([run.id, approval.runId, approval.approvalId]), run);
            }
        }

        const settled = new Set(this.settled.values().filter((key) => waiting.has(key)));

        this.settled = settled;

        if (waiting.size === settled.size) {
            return;
        }

        this.retrying = true;
        ctx.detach(async (signal) => {
            try {
                for (const [key, run] of waiting) {
                    if (!settled.has(key) && await this.isNotified(run, signal)) {
                        settled.add(key);
                    }
                }
            } finally {
                this.retrying = false;
            }
        });
    }

    /**
     * Sends the approval of `run` to its calling peer when that is still due.
     * True once there is nothing left to do: no peer up its lineage, no
     * destination, or a recorded notification. A send answers false, so the
     * next pass reads its record; so does a run that no longer waits on the
     * listed approval, since a failed answer restores that wait
     * (EngineApprovals.resume()). A failure reaches onError.
     */
    protected async isNotified(run: Run, signal: AbortSignal): Promise<boolean> {
        signal.throwIfAborted();

        try {
            const listed = pendingApprovalOf(run);
            const caller = await this.read(signal, () => this.findCaller(run));

            if (!caller) {
                return true;
            }

            return listed !== undefined && isPendingIn(caller.holder, listed) &&
                await this.notifyApproval(caller.holder, caller.parent.peer, signal);
        } catch (error) {
            signal.throwIfAborted();
            this.ctx.onError(error, run);

            return false;
        }
    }

    /** A store read before deliverOnce() starts its own deadline: a stalled one must hold neither the pass nor drain. */
    protected read<T>(signal: AbortSignal, call: () => Promise<T>): Promise<T> {
        const { claimTtlMs, clock } = this.ctx;

        return withDeadline(clock, signal, {
            ms: claimTtlMs,
            message: `The store did not answer within ${claimTtlMs}ms.`,
        }, call);
    }

    /** Whether an approval is pending in `run` and it was dispatched or started by a peer (any other has no peer up its lineage). */
    protected mayNotify(run: Run): boolean {
        return pendingApprovalOf(run) !== undefined && (run.parentRunId !== undefined || peerParentOf(run) !== undefined);
    }

    /** The run a peer started that is `run` or up its lineage, with its `parent`, and `run` as stored now (`holder`). */
    protected async findCaller(run: Run): Promise<{
        holder: Run; 
        root: Run; 
        parent: PeerParent 
    } | undefined> {
        const chain = await ancestorsOf({ runs: this.ctx.runService }, run.id);
        const root = chain.find((r) => peerParentOf(r) !== undefined);
        const parent = root ? peerParentOf(root) : undefined;

        return root && parent ? {
            holder: chain[0] ?? run, 
            root, 
            parent, 
        } : undefined;
    }

    /** Sends the content-free wake of `parent.standIn` to its peer (detached, best effort), when this app calls that peer. */
    protected sendWake(run: Run, parent: PeerParent): void {
        const { ctx } = this;

        if (!ctx.peers.has(parent.peer) || !ctx.peers.settings(parent.peer).outgoing) {
            return;
        }

        ctx.detach((signal) => peerRequest(
            ctx.clock,
            signal,
            (requestSignal) => ctx.peers.transport(parent.peer).wake(parent.standIn, { signal: requestSignal }),
        ), run);
    }

    /**
     * Sends the approval `holder` waits on (its own, or a stand-in's remote
     * one) to the fixed `approvals` destination of `peer`, once per approval:
     * a plain message (title, and a body with the approval link: this app's
     * own for its own approval, the owning app's for a remote one), keyed
     * `peerNotifyKey()`. The sent notification is recorded as
     * an effect under that key (the wait point's `notifiedAt` belongs to the
     * run's own destination), checked under the store lock `notify:<key>`.
     * True when nothing was left to send.
     */
    protected async notifyApproval(holder: Run, peer: string, signal: AbortSignal): Promise<boolean> {
        const { ctx } = this;
        const destination = ctx.peers.has(peer) ? ctx.peers.settings(peer).approvals : undefined;
        const approval = pendingApprovalOf(holder);

        if (!destination || !approval) {
            return true;
        }

        const channel = ctx.getChannel(destination.channel);

        if (!channel || typeof channel.out !== 'function') {
            throw new ChannelNotFoundError(destination.channel);
        }

        const key = peerNotifyKey(peer, holder.id, approval);

        if (await this.read(signal, () => ctx.effectService.findOne(key))) {
            return true;
        }

        // an approval of this app's own run links to this app; a remote one to the app that owns it
        const url = approval.runId === holder.id ?
            ctx.peers.approvalUrl?.({ runId: approval.runId, approvalId: approval.approvalId }) :
            approval.url;

        await deliverOnce(ctx, {
            key,
            run: holder,
            signal,
            timeout: () => new TimeoutError(
                ctx.claimTtlMs,
                `Channel "${channel.name}" did not deliver the approval "${approval.approvalId}" for peer "${peer}" within ${ctx.claimTtlMs}ms.`,
            ),
            // still pending, not expired meanwhile, and not sent by another attempt
            pending: async () => {
                const current = await ctx.runService.findOne(holder.id) ?? holder;
                const isDue = isPendingIn(current, approval) &&
                    current.waiting !== undefined && current.waiting.expiresAt.getTime() > ctx.clock.now();

                return isDue && !await ctx.effectService.findOne(key);
            },
            send: (sendSignal) => channel.out!({
                kind: 'message',
                key,
                runId: holder.id,
                agent: holder.agent,
                title: approval.title,
                body: url === undefined ?
                    `An approval of agent "${holder.agent}" waits in the dashboard.` :
                    `An approval of agent "${holder.agent}" waits: ${url}`,
            }, destination.address, { signal: sendSignal, trigger: holder.trigger }),
            record: async (recordSignal) => {
                recordSignal.throwIfAborted();

                await ctx.effectService.save(key, { notifiedAt: new Date(ctx.clock.now()).toISOString() });
            },
            // to detach(): onError, except an abort by drain
            fail: (error) => {
                throw error;
            },
        });

        // sent and recorded, or another replica holds the lock: the record tells
        return false;
    }
}
