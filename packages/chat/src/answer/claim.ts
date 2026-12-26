/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ChamviError } from '@chamvi/errors';
import type { Run } from '@chamvi/core-kit';
import { isObject } from 'smob';
import { CHAT_INTAKE_FAILED_ERROR_CODE } from '../channel/constants.ts';
import { hashKey, reportError, waitOnClock } from '../channel/helpers.ts';
import type { ChatIntakeContext, ChatPayload } from '../channel/types.ts';
import { CHAT_ANSWER_ACCEPT_POLL_MS, CHAT_ANSWER_ACCEPT_TIMEOUT_MS, CHAT_ANSWER_CLAIM_TTL_MS } from './constants.ts';

const SETTLED: ReadonlySet<Run['status']> = new Set(['completed', 'failed', 'cancelled']);

/**
 * The durable claim of one reply's answer, per channel, adapter, thread,
 * author and message, in two idempotency keys (both scopes apart from every
 * dispatch scope): accepted (`chat_answer:<channel>`, right before the
 * answer) and completed (`chat_answered:<channel>`, after it). Before both,
 * bind() records which approval the reply was read for, for good: it never
 * answers another one, whatever the clocks of the platform and the engine say.
 *
 * An accepted claim without a completion is a delivery still answering, one
 * whose process ended or one whose store call hangs. The run tells what
 * became of it: no longer on the approval, it was answered or settled; still
 * on it after CHAT_ANSWER_ACCEPT_TIMEOUT_MS, that delivery counts as gone and
 * the reply is read again. Should it go on after all, core takes only one
 * answer per approval.
 */
export class ChatAnswerClaim {
    protected ctx: ChatIntakeContext;

    protected payload: ChatPayload;

    protected key: string;

    /** An earlier delivery of the reply accepted it as an answer and is not known to be gone. */
    isHeld = false;

    /** The run of an earlier delivery's claim that was given up: it or another redelivery may still answer while this one reads the reply again. */
    givenUpRunId: string | undefined;

    constructor(ctx: ChatIntakeContext, payload: ChatPayload) {
        this.ctx = ctx;
        this.payload = payload;
        this.key = hashKey([payload.adapter, payload.threadId, payload.message.author.id, payload.message.id]);
    }

    /** Whether an earlier delivery answered; waits for one that did not complete. */
    async isSettled(): Promise<boolean> {
        if (await this.isCompleted()) {
            return true;
        }

        const accepted = await this.service.findOne(this.acceptedScope, this.key);

        return accepted !== undefined && await this.isSettledBy(accepted.runId);
    }

    /**
     * Whether the reply answered after its earlier claim was given up, by the
     * marks or by the run (an answer that landed before its completion).
     * Rejects while an answer is half stored.
     */
    async isAnsweredSince(): Promise<boolean> {
        if (this.givenUpRunId === undefined) {
            return false;
        }

        if (await this.isSettled()) {
            return true;
        }

        const run = await this.ctx.context.engine.runService.findOne(this.givenUpRunId);

        if (!run || !await this.isUnanswered(run)) {
            return true;
        }

        if (run.status !== 'waiting') {
            throw this.halfStored(run.id);
        }

        return false;
    }

    /**
     * After core refused the answer: rejects while the run still holds the
     * approval, since another delivery's answer is half stored or was undone.
     * A half stored one keeps the claim, so a redelivery waits for it instead
     * of finding nothing open and starting a run.
     */
    async assertClosed(runId: string, approvalId: string): Promise<void> {
        const { engine } = this.ctx.context;
        const run = await engine.runService.findOne(runId);

        if (
            !run ||
            SETTLED.has(run.status) ||
            run.waiting?.kind !== 'approval' ||
            run.waiting.approvalId !== approvalId ||
            new Date(run.waiting.expiresAt).getTime() <= engine.clock.now()
        ) {
            return;
        }

        if (run.status === 'waiting') {
            await this.release(runId);
        }

        throw this.halfStored(runId);
    }

    /** Binds the reply to the approval; false when it is bound to another one, which it was read for first. */
    async bind(runId: string, approvalId: string): Promise<boolean> {
        const { effectService } = this.ctx.context.engine;
        const { result } = await effectService.save(this.bindingKey, { runId, approvalId }, { keep: true });

        return this.isBoundTo(result, runId, approvalId);
    }

    async isCompleted(): Promise<boolean> {
        return await this.service.findOne(this.completedScope, this.key) !== undefined;
    }

    /** Claims the answer for the approval of `runId`; false when another delivery answered meanwhile. */
    async accept(runId: string): Promise<boolean> {
        for (;;) {
            const claim = await this.service.claim(this.acceptedScope, this.key, runId, CHAT_ANSWER_CLAIM_TTL_MS);

            if (claim.created) {
                return true;
            }

            if (await this.isSettledBy(claim.runId)) {
                return false;
            }
        }
    }

    /** Records that the reply was handled; never rejects (the run still tells it). */
    async complete(runId: string): Promise<void> {
        try {
            await this.service.claim(this.completedScope, this.key, runId, CHAT_ANSWER_CLAIM_TTL_MS);
        } catch (error) {
            reportError(this.ctx.options, error);
        }
    }

    /** Gives the accepted claim up, so a redelivery answers at once; never rejects. */
    async release(runId: string): Promise<void> {
        try {
            await this.service.release(this.acceptedScope, this.key, runId);
        } catch (error) {
            reportError(this.ctx.options, error);
        }
    }

    protected get service() {
        return this.ctx.context.engine.idempotencyService;
    }

    protected get acceptedScope(): string {
        return `chat_answer:${this.ctx.options.name}`;
    }

    protected get bindingKey(): string {
        return `chat_answer:${this.ctx.options.name}:${this.key}`;
    }

    protected get completedScope(): string {
        return `chat_answered:${this.ctx.options.name}`;
    }

    /**
     * Whether the delivery that accepted the reply for `runId` answered it;
     * false once its claim is given up, by itself or here. Rejects with the
     * signal's reason on an abort, and when the answer is half stored: it may
     * still land or be undone, so only a later delivery can tell.
     */
    protected async isSettledBy(runId: string): Promise<boolean> {
        const { engine } = this.ctx.context;
        const until = engine.clock.now() + CHAT_ANSWER_ACCEPT_TIMEOUT_MS;

        this.isHeld = true;

        for (;;) {
            if (await this.isCompleted()) {
                return true;
            }

            if (!await this.service.findOne(this.acceptedScope, this.key)) {
                break;
            }

            const run = await engine.runService.findOne(runId);

            if (!run || !await this.isUnanswered(run)) {
                return true;
            }

            if (engine.clock.now() >= until) {
                if (run.status !== 'waiting') {
                    throw this.halfStored(runId);
                }

                await this.service.release(this.acceptedScope, this.key, runId);

                break;
            }

            await waitOnClock(engine.clock, CHAT_ANSWER_ACCEPT_POLL_MS, this.ctx.signal);
        }

        this.isHeld = false;
        this.givenUpRunId = runId;

        return false;
    }

    protected halfStored(runId: string): ChamviError {
        return new ChamviError({
            message: `Chat channel "${this.ctx.options.name}" could not tell whether a reply answered the approval of run "${runId}": its answer is still being stored.`,
            code: CHAT_INTAKE_FAILED_ERROR_CODE,
        });
    }

    /**
     * Whether the run still holds the approval the reply is bound to. The
     * wait point is cleared only once the answer is stored whole.
     */
    protected async isUnanswered(run: Run): Promise<boolean> {
        if (SETTLED.has(run.status) || run.waiting?.kind !== 'approval') {
            return false;
        }

        const bound = await this.ctx.context.engine.effectService.findOne(this.bindingKey);

        return bound !== undefined && this.isBoundTo(bound.result, run.id, run.waiting.approvalId);
    }

    protected isBoundTo(binding: unknown, runId: string, approvalId: string): boolean {
        return isObject(binding) && binding.runId === runId && binding.approvalId === approvalId;
    }
}
