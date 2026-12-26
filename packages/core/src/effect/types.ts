/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { Tool, ToolExecutionOptions } from 'ai';
import type { IEffectRepository } from '@chamvi/store';
import type { AgentHooks } from '../agent/types.ts';
import type { IRunArtifacts } from '../artifact/types.ts';
import type { ApprovalRequest, CallSuspendRequest } from '../engine/execute/types.ts';
import type { ToolLimitOptions } from '../limit/types.ts';
import type { StateSchema } from '../state/types.ts';
import type { IStepService } from '../step/types.ts';
import type { AgentTrust, ToolContext } from '../tool/types.ts';
import type { EFFECT, EFFECT_HOOKS } from './constants.ts';

export type EffectHooks = {
    effectKey?: (input: any, ctx: ToolContext, options: ToolExecutionOptions<any>) => string;
    alreadyApplied?: (effectKey: string, input: any, ctx: ToolContext) => Promise<any>;
};

export type EffectTool<I, O, S extends StateSchema = StateSchema> = Tool<I, O, ToolContext<S>> & {
    [EFFECT]: true;
    [EFFECT_HOOKS]: EffectHooks;
};

/** The tool call an execute runs for (internal): approve() and emit() read it. */
export type ToolCallFrame = {
    runId: string;
    toolCallId: string;
    toolName: string;
    /**
     * The checkpoint step index of the model step that made the call: part of
     * the approval id, so a provider reusing a call id in a later step never
     * reads an earlier step's decision.
     */
    stepIndex: number;
    /** How many approve() calls this tool call made so far. */
    approvals: number;
    /**
     * True while the tool's `prepare` runs: approve() and waitForDispatch()
     * are refused there. It does not run again on a replay, so an ordinal it
     * took would shift onto the hook's or the tool's own approval.
     */
    preparing?: boolean;
    /** The recorded value of the tool's `prepare`: `toolPrepared()` reads it. */
    prepared?: unknown;
    /** How many waitForDispatch() calls this tool call made so far (absent: none). */
    waits?: number;
    /** Automatic bound approvals never consume ordinary approve() ordinals. */
    boundApprovals?: number;
    /** The final-input classification captured before the tool can mutate its input. */
    taint?: boolean;
    /** Set when the outbound gate asked and approved this call: `outboundApproved()` reads it. */
    outboundApproved?: boolean;
    /** Set when the call's limit check passed through an approved limit approval (fresh or recorded): `toolLimitApproved()` reads it. */
    limitApproved?: boolean;
    /** Where approve() reads the recorded decisions. */
    effects: Pick<IEffectService, 'findOne' | 'save'>;
    /** The once() computations in flight in this call, by key: overlapping calls share one. */
    onces?: Map<string, Promise<unknown>>;
    /** The run's artifacts, where approve() checks the artifact ids a request names. */
    artifacts?: IRunArtifacts;
    /**
     * Asks the channel of an approval request whether it can deliver it,
     * before the call suspends (a throw is the tool's error); absent: unchecked.
     */
    fitsApproval?: (request: ApprovalRequest) => Promise<void>;
    /** Set by the approve() or waitForDispatch() that suspended the call; the wrapper answers it with a placeholder. */
    suspended?: CallSuspendRequest;
    /** True while a streaming tool's body runs: approve() and waitForDispatch() are refused there. */
    streaming?: boolean;
    /**
     * Set once the call or the execution it runs in ended: dispatch, waits,
     * approvals, emits, extract() and simple-run tool calls are refused, and
     * ToolContext writes once the execution ended too.
     */
    abandoned?: boolean;
    /** What to release once the call ended (`onToolCallEnd()`). */
    onEnd?: (() => void)[];
    /** The execution's releases (`ExecutionGate.releases`): what a call that outlives its execution still holds. */
    releases?: Set<() => void>;
    /** The run's steps, where `answeredApproval()` reads the request the owner was shown. */
    steps?: Pick<IStepService, 'find'>;
    /** The id of the last plain approval of this call that was answered. */
    answered?: string;
    /** True once the execution the call runs in ended, though the call itself may still run (it ignored its signal): refused like `abandoned`. */
    ended?: () => boolean;
};

export type WrapToolsOptions = {
    trust?: AgentTrust;
    /**
     * The agent's limits and the engine they are enforced with; a limited
     * tool without them fails the wrap (InvalidAgentDefinitionError).
     */
    limits?: ToolLimitOptions;
    /**
     * Re-checks every call: a refused one throws ToolNotAllowedError, a
     * rejecting one FatalToolError (the run fails).
     */
    allow?: (toolName: string) => boolean | Promise<boolean>;
    /** The agent's tool hooks, run for every call of every tool. */
    hooks?: AgentHooks;
    /**
     * Called when approve() or waitForDispatch() suspended a call (its
     * answer is not recorded yet); the call then resolves with a placeholder
     * that never reaches a checkpoint.
     */
    onSuspend?: (request: CallSuspendRequest) => void;
    /** The execution's releases, run when it ends (`ToolCallFrame.releases`). */
    releases?: Set<() => void>;
    /** The run's steps (`ToolCallFrame.steps`). */
    steps?: Pick<IStepService, 'find'>;
    /** Checks that the channel of an approval request can deliver it (`ToolCallFrame.fitsApproval`). */
    fitsApproval?: (request: ApprovalRequest) => Promise<void>;
    /** The checkpoint step index of the step whose calls run now (read per call); default 0. */
    stepIndex?: () => number;
    /**
     * True once the execution ended: a call still running then (it ignored
     * its signal) can no longer dispatch, wait, approve or emit.
     */
    ended?: () => boolean;
};

export type EffectServiceContext = {
    repository: IEffectRepository;
};

/** The result recorded under an effect key. */
export type EffectResult = {
    result: unknown;
};

export type EffectSaveOptions = {
    /** Leave a result the key already holds as it is: the first one stands. Default false. */
    keep?: boolean;
};

/**
 * The operations of `EffectService`. Anything that satisfies it can stand in
 * for the service: the engine, the channels and the HTTP API take this type.
 */
export interface IEffectService {
    findOne(key: string): Promise<EffectResult | undefined>;

    /** As `findOne`; RepositoryNotFoundError when the key holds no result. */
    findOneOrFail(key: string): Promise<EffectResult>;

    /** Records `result` under `key`, replacing a stored one unless `keep`; `undefined` is stored as `null`. Resolves what the key holds. */
    save(key: string, result: unknown, options?: EffectSaveOptions): Promise<EffectResult>;
}
