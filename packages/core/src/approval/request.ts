/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ChamviError, ErrorCode, ValidationError } from '@chamvi/errors';
import { isObject } from 'smob';
import { assertFrameActive, currentToolCall } from '../effect/frame.ts';
import { stableHash } from '../effect/helpers.ts';
import type { ApprovalRequest, CallSuspendRequest } from '../engine/execute/types.ts';
import { InvalidRunStateError } from '../errors/index.ts';
import type { StateSchema } from '../state/types.ts';
import type { ToolContext } from '../tool/types.ts';
import { APPROVAL_ARTIFACTS_MAX, APPROVAL_TIMEOUT_MAX_MS, DEFAULT_APPROVAL_TIMEOUT_MS } from './constants.ts';
import {
    approvalDecisionKey,
    collectArtifactIds,
    fitRecordedDecision,
    toApprovalDecision,
    toApprovalOptions,
    toArtifactIds,
} from './helpers.ts';
import type { ApprovalDecision, ApprovalRequestInput, ApprovalReservation } from './types.ts';

/**
 * Thrown by approve() and waitForDispatch() to suspend their tool call until
 * the approval is answered or the dispatched runs settled (internal). The
 * tool-call wrapper catches it; a ChamviError so that a leaked one still
 * reads as what it is.
 */
export class SuspendSignal extends ChamviError {
    readonly request: CallSuspendRequest;

    constructor(request: CallSuspendRequest) {
        super({
            message: request.kind === 'approval' ?
                `The tool call "${request.toolName}" is suspended until approval "${request.approvalId}" is answered.` :
                `The tool call "${request.toolName}" is suspended until the runs of wait "${request.id}" settle.`,
            code: ErrorCode.INVALID_RUN_STATE,
        });
        this.request = request;
    }
}

function assertRequest(request: unknown): Pick<ApprovalRequest, 'options' | 'multiple' | 'artifacts'> {
    if (!isObject(request)) {
        throw new ValidationError('An approval request must be an object.');
    }

    if (typeof request.title !== 'string' || request.title.length === 0) {
        throw new ValidationError('An approval request needs a non-empty title.');
    }

    if (request.body !== undefined && typeof request.body !== 'string') {
        throw new ValidationError('An approval request body must be a string.');
    }

    const { timeoutMs } = request;

    if (
        timeoutMs !== undefined &&
        (typeof timeoutMs !== 'number' || !Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > APPROVAL_TIMEOUT_MAX_MS)
    ) {
        throw new ValidationError(`An approval timeoutMs must be an integer from 1 to ${APPROVAL_TIMEOUT_MAX_MS}.`);
    }

    const artifacts = toArtifactIds(request.artifacts, 'an approval request', APPROVAL_ARTIFACTS_MAX);
    const choice = {
        ...(artifacts !== undefined ? { artifacts } : {}),
        ...toApprovalOptions(request.options, request.multiple),
    };

    collectArtifactIds(choice);

    return choice;
}

/** Throws ValidationError unless every id is an artifact of the frame's run (one listing of the run's artifacts). */
async function assertRunArtifacts(frame: ApprovalReservation['frame'], ids: string[]): Promise<void> {
    if (ids.length === 0) {
        return;
    }

    if (!frame.artifacts) {
        throw new ValidationError('This tool call cannot attach artifacts to an approval.');
    }

    const known = new Set((await frame.artifacts.list()).map((artifact) => artifact.id));

    for (const id of ids) {
        if (!known.has(id)) {
            throw new ValidationError(`The approval names "${id}", which is no artifact of this run.`);
        }
    }
}

function checkFrame(request: unknown) {
    const frame = currentToolCall();

    if (!frame) {
        throw new InvalidRunStateError('approve() runs inside a tool call (its execute or the agent hooks), not in the tools factory.');
    }

    assertFrameActive(frame, 'approve()');

    if (frame.preparing) {
        throw new InvalidRunStateError(`approve() cannot run in the prepare of the tool "${frame.toolName}".`);
    }

    if (frame.streaming) {
        throw new InvalidRunStateError(
            `approve() cannot run in the body of the streaming tool "${frame.toolName}"; gate it in beforeToolExecution.`,
        );
    }

    return { frame, choice: assertRequest(request) };
}

/**
 * Checks a plain request and takes its ordinal synchronously (internal), so a
 * caller that awaits before requestApproval() (ChannelHandle.approve() behind
 * the outbound gate) keeps the ordinals in the order of the calls.
 */
export function reserveApproval(request: ApprovalRequestInput): ApprovalReservation {
    const { frame, choice } = checkFrame(request);

    return {
        frame,
        choice,
        ordinal: frame.approvals++,
    };
}

/**
 * The id of an `unordered` bound approval of the call `frame` (internal):
 * the call and the binding alone, so a caller can read its recorded
 * decision before deciding whether to ask.
 */
export function unorderedApprovalId(frame: Pick<ApprovalReservation['frame'], 'stepIndex' | 'toolCallId'>, binding: string): string {
    return `bound:${stableHash([frame.stepIndex, frame.toolCallId, binding])}`;
}

/**
 * The approval logic behind approve() and ChannelHandle.approve(): the n-th
 * request of the current tool call has the id `<stepIndex>:<toolCallId>:<n>`
 * (the step index of the model step that made the call, so a call id a
 * provider reuses in a later step is another approval); a decision
 * recorded for it is returned, otherwise the call is suspended (the request
 * is stashed on the frame and a SuspendSignal thrown). Sends nothing.
 * `reservation` is a plain ordinal reserveApproval() took for this request.
 * An `unordered` bound request takes no ordinal: its id is the call and the
 * binding alone, so a request a replay skips (a tool limit no longer
 * exceeded) shifts no later bound approval of the call.
 */
export async function requestApproval(
    request: ApprovalRequestInput & {
        binding?: string;
        notification?: string;
        unordered?: boolean;
    },
    target: {
        channel?: string;
        address?: string;
        slot?: string
    } = {},
    reservation?: ApprovalReservation,
): Promise<ApprovalDecision> {
    let frame: ApprovalReservation['frame'];
    let choice: ApprovalReservation['choice'];
    let ordinal: number;

    if (reservation && !request.binding) {
        ({
            frame,
            choice,
            ordinal,
        } = reservation);
    } else if (request.binding && request.unordered) {
        ({ frame, choice } = checkFrame(request));
        ordinal = -1;
    } else {
        ({ frame, choice } = checkFrame(request));
        // taken before any await, so the ordinals follow the order of the calls
        frame.boundApprovals ??= 0;
        ordinal = request.binding ? frame.boundApprovals++ : frame.approvals++;
    }

    // Bound automatic ids regardless of provider call-id length; ordinary replay ids stay unchanged.
    let approvalId = `${frame.stepIndex}:${frame.toolCallId}:${ordinal}`;

    if (request.binding) {
        approvalId = ordinal < 0 ?
            unorderedApprovalId(frame, request.binding) :
            `bound:${stableHash([frame.stepIndex, frame.toolCallId, ordinal, request.binding])}`;
    }

    const recorded = await frame.effects.findOne(approvalDecisionKey(frame.runId, approvalId));

    if (recorded) {
        if (!request.binding) {
            frame.answered = approvalId;
        }

        return fitRecordedDecision(toApprovalDecision(recorded.result), { approvalId, ...choice });
    }

    // only a request that suspends is checked: a replay with a recorded decision never shows the artifacts again
    await assertRunArtifacts(frame, collectArtifactIds(choice));

    const pending: ApprovalRequest = {
        kind: 'approval',
        approvalId,
        toolName: frame.toolName,
        toolCallId: frame.toolCallId,
        title: request.title,
        ...(request.body !== undefined ? { body: request.body } : {}),
        ...(request.notification !== undefined ? { notification: request.notification } : {}),
        ...choice,
        ...(target.channel !== undefined ? { channel: target.channel } : {}),
        ...(target.address !== undefined ? { address: target.address } : {}),
        ...(target.slot !== undefined ? { slot: target.slot } : {}),
        timeoutMs: request.timeoutMs ?? DEFAULT_APPROVAL_TIMEOUT_MS,
    };

    // a destination that cannot deliver the request refuses it now: the tool gets the error, nothing waits
    await frame.fitsApproval?.(pending);

    // the first suspension of the call wins, also when the tool catches the signal
    frame.suspended ??= pending;

    throw new SuspendSignal(pending);
}

/**
 * Asks the owner to approve, from inside a tool call (its `execute` or the
 * agent hooks), without a channel: the request waits in the inbox and the
 * API. The run pauses `waiting` until it is answered (or times out after
 * `timeoutMs`, default 24 h, denied); the call then runs again from the start
 * and this approve() returns the decision. Code before it runs again on
 * resume, so side effects there must be idempotent or effect tools.
 * Throws InvalidRunStateError outside a tool call and in a streaming tool's
 * body, ValidationError for an invalid request.
 */
export async function approve<S extends StateSchema = StateSchema>(
    ctx: ToolContext<S>,
    request: ApprovalRequestInput,
): Promise<ApprovalDecision> {
    const frame = currentToolCall();

    if (frame && ctx?.run?.runId !== undefined && ctx.run.runId !== frame.runId) {
        throw new InvalidRunStateError('approve() got the context of another run than the tool call it runs in.');
    }

    return requestApproval(request);
}

/**
 * Whether the outbound gate asked for and got an approval of the current tool
 * call (a `guardWhenTainted` tool in a tainted run): a tool with an approval
 * of its own skips it then, so one decision covers the call. False outside a
 * tool call, for another run's context and when no gate asked.
 */
export function outboundApproved<S extends StateSchema = StateSchema>(ctx: Pick<ToolContext<S>, 'run'>): boolean {
    const frame = currentToolCall();

    if (!frame || ctx?.run?.runId !== frame.runId) {
        return false;
    }

    return frame.outboundApproved === true;
}

/**
 * The request behind the last `approve()` of this tool call that returned:
 * what the owner was shown when they answered. Code before `approve()` runs
 * again on resume and may build another request meanwhile (an account was
 * changed); a tool compares the two before it acts. Undefined outside a tool
 * call, before an answer and when the run's steps no longer hold it, which a
 * careful caller treats as changed.
 */
export async function answeredApproval<S extends StateSchema = StateSchema>(
    ctx: Pick<ToolContext<S>, 'run'>,
): Promise<{ title: string; body?: string } | undefined> {
    const frame = currentToolCall();

    if (!frame?.steps || frame.answered === undefined || ctx?.run?.runId !== frame.runId) {
        return undefined;
    }

    const { answered } = frame;
    // the answer appends its `wait` step before the run may start again
    const step = (await frame.steps.find(frame.runId))
        .findLast((entry) => entry.kind === 'wait' && isObject(entry.output) && entry.output.approvalId === answered);

    if (!isObject(step?.input) || typeof step.input.title !== 'string') {
        return undefined;
    }

    const { title, body } = step.input;

    return { title, ...(typeof body === 'string' && { body }) };
}
