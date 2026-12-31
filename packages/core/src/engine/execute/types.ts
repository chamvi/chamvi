/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { IConversations } from '../../conversation/types.ts';
import type {
    ApprovalOption,
    ConversationSnapshot,
    PeerStartInput,
    Run,
    Step,
    Usage,
} from '@chamvi/core-kit';
import type { ToolCallPart, ToolSet } from 'ai';
import type { ModelAgent, RemoteAgent, SimpleAgent } from '../../agent/types.ts';
import type { IPeerResolver } from '../../peer/types.ts';
import type { RemoteStartAttempt } from '../remote/types.ts';
import type { IClock } from '../../clock/index.ts';
import type { ContextKey } from '../../context/types.ts';
import type { IEffectService, ToolCallFrame  } from '../../effect/types.ts';
import type { IModelResolver, ModelRef } from '../../model/types.ts';
import type { SkillContribution } from '../../skill/types.ts';
import type { IArtifactService } from '../../artifact/types.ts';
import type { ICheckpointService } from '../../checkpoint/types.ts';
import type { IStateService } from '../../state/types.ts';
import type { IStepService } from '../../step/types.ts';
import type { ToolContext } from '../../tool/types.ts';
import type { IEngine, RunDelta } from '../types.ts';

/**
 * The end of one execution (internal): set when it settles or pauses, after
 * the writes of the calls that finished; from then on the ToolContext writers
 * refuse, except from a call that has not settled yet.
 */
export type ExecutionGate = {
    ended: boolean;
    /** What the execution's unsettled tool calls hold (`onToolCallEnd()`), released by `endExecution()`. */
    releases: Set<() => void>;
    /** The taint write in flight or done (`persistTaint()`): the run settles or pauses only after it. */
    taint?: Promise<unknown>;
};

/** What assembleTools() wraps the agent's tools with (internal). */
export type AssembleToolsOptions = {
    /** The execution's one ToolContext, mapped to every chamvi tool. */
    toolContext: ToolContext;
    /** The execution's end: a call still running after it can no longer dispatch, wait, approve or emit. */
    gate: ExecutionGate;
    /** Called with the request of a call approve() or waitForDispatch() suspended. */
    onSuspend?: (request: CallSuspendRequest) => void;
    /** The checkpoint step index of the step whose calls run now (read per call); default 0. */
    stepIndex?: () => number;
};

/** A tool call of the checkpoint that has no result yet: suspended by approve() or waitForDispatch(). */
export type PendingToolCall = {
    toolCallId: string;
    toolName: string;
    input: unknown;
};

/** A tool call of a transcript with the message positions of both halves (internal). */
export type ToolCallPair = {
    call: ToolCallPart;
    callIndex: number;
    /** Absent while the call has no result. */
    resultIndex?: number;
};

export type ExecuteContext = {
    /** The executing engine, handed to the execution's ToolContext as `engine`. */
    engine: IEngine;
    conversation?: { capability: IConversations; snapshot: ConversationSnapshot };
    run: Run;
    /** The executing agent: a remote agent's runs never execute here. */
    agent: ModelAgent | SimpleAgent;
    skills?: SkillContribution;
    /** The model to run (what an operator set, the agent's, else the default); undefined fails the run. */
    model: ModelRef | undefined;
    /** The engine's default model: with the agent's own, what the run would use without a setting. */
    defaultModel?: ModelRef;
    /** Resolves a string model at execution start; without one a string goes to the AI SDK as is. */
    models?: IModelResolver;
    stepService: IStepService;
    checkpointService: ICheckpointService;
    effectService: IEffectService;
    artifactService: IArtifactService;
    stateService: IStateService;
    clock: IClock;
    /** Aborted by engine.cancel(). */
    signal: AbortSignal;
    /**
     * Settles the run (expects it `running` and claimed by this execution) and
     * emits `run.updated`; resolves undefined without writing once the lease is lost.
     */
    finish: (patch: Partial<Run>) => Promise<Run | undefined>;
    /** Patches the still `running` run and emits `run.updated`. */
    update: (patch: Partial<Run>) => Promise<Run>;
    onStepAppended: (step: Step) => void;
    /** A compaction of the run's history whose messages (and step) are stored. */
    onCompacted: (step: Step) => void;
    /** A text or reasoning delta of the model output, while the execution was not abandoned. */
    onDelta: (delta: RunDelta) => void;
    /**
     * Moves the still `running` run to `waiting` on `request` (releasing its
     * claim and slot).
     */
    pause: (request: SuspendRequest, usage: Usage) => Promise<void>;
    /** The executing engine's claim owner: every checkpoint write is fenced by it. */
    owner: string;
    /**
     * False once another owner took the run over (its lease expired and it was
     * recovered); checked before every step write.
     */
    ownsRun?: () => Promise<boolean>;
    /** Aborts this execution as a lost lease (reported once to onError); it writes nothing more. */
    loseLease: () => void;
    /**
     * The engine's provided values (by reference), bound to the execution's
     * ToolContext for inject() before the tools factory runs.
     */
    provided?: ReadonlyMap<ContextKey<unknown>, unknown>;
};

/** What a suspended approve() asks for: the run pauses on it (`Run.waiting`). */
export type ApprovalRequest = {
    kind: 'approval';
    /**
     * `<stepIndex>:<toolCallId>:<n>`: the checkpoint step index of the model
     * step that made the call, its call id, n the 0-based ordinal of the
     * approve() within the call.
     */
    approvalId: string;
    toolName: string;
    toolCallId: string;
    title: string;
    body?: string;
    notification?: string;
    /** The run's artifact ids shown with the request; absent when none. */
    artifacts?: string[];
    options?: ApprovalOption[];
    /** Set (true) only for a request with options of which several may be selected. */
    multiple?: boolean;
    /** The channel to deliver the request through; none for the inbox and API only. */
    channel?: string;
    address?: string;
    slot?: string;
    timeoutMs: number;
};

/** What a suspended waitForDispatch() waits on (internal): the run pauses on it (`Run.waiting`). */
export type DispatchWaitRequest = {
    kind: 'dispatch';
    /** `<stepIndex>:<toolCallId>:w<n>`, n the 0-based ordinal of the waitForDispatch() within the call. */
    id: string;
    toolName: string;
    toolCallId: string;
    /** The runs waited on, in the caller's order (duplicates kept). */
    runIds: string[];
    timeoutMs: number;
};

/** What a stand-in run of a remote agent waits on (internal): its remote run at the peer. */
export type RemoteWaitRequest = {
    kind: 'remote';
    /** A stand-in waits on one remote run only. */
    id: 'remote';
    peer: string;
    /** The agent at the peer. */
    agent: string;
    remoteRunId: string;
    timeoutMs: number;
};

/** What a suspended tool call waits on (internal). */
export type CallSuspendRequest = ApprovalRequest | DispatchWaitRequest;

/** What a paused run waits on (internal): a suspended tool call's request, or a stand-in's remote run. */
export type SuspendRequest = CallSuspendRequest | RemoteWaitRequest;

/** What one execution of a remote agent's stand-in run gets from the engine (internal). */
export type RemoteExecuteContext = {
    run: Run;
    agent: RemoteAgent;
    peers: IPeerResolver;
    effectService: Pick<IEffectService, 'findOne' | 'save'>;
    artifactService: Pick<IArtifactService, 'findOne' | 'read'>;
    clock: IClock;
    /** Aborted by engine.cancel() (and drain). */
    signal: AbortSignal;
    /** As ExecuteContext.finish. */
    finish: (patch: Partial<Run>) => Promise<Run | undefined>;
    /** As ExecuteContext.update. */
    update: (patch: Partial<Run>) => Promise<Run>;
    /** As ExecuteContext.pause. */
    pause: (request: SuspendRequest, usage: Usage) => Promise<void>;
    /** Reports a failure that ends the execution but not the run (recovery retries it). */
    onError: (error: unknown, run: Run) => void;
    /** Runs work past the execution, tracked by idle() and drain() (EngineContext.detach); its rejection reaches onError. */
    detach: (work: (signal: AbortSignal) => Promise<void>) => void;
    /** The in-flight start finishes detached (cancelRemoteStart()): the run's cancelled settle sends no cancel of its own. */
    handOffStart: () => void;
};

/** A start a cancel left in flight (internal): the request, its target and input, and the controller of its signal. */
export type CancelledRemoteStart = {
    attempt: RemoteStartAttempt;
    input: PeerStartInput;
    pending: Promise<{ runId: string }>;
    request: AbortController;
};

/** A tool call `ctx.tools` made in a simple run, appended as a `tool` step (internal). */
export type SimpleToolStep = Pick<Step, 'name' | 'input' | 'output' | 'error' | 'startedAt' | 'finishedAt'>;

/** What createSimpleTools() builds a simple run's `ctx.tools` from (internal). */
export type SimpleToolsOptions = {
    /** The simple agent's name, for the refusal of an unavailable tool. */
    agent: string;
    /** The wrapped set (wrapToolsForRun), whose suspensions reach the outer frame. */
    tools: ToolSet;
    /** The names the toolPolicy allows, undefined without a policy. */
    activeTools?: string[];
    toolsContext: Record<string, unknown>;
    /** The synthetic frame run() executes in. */
    frame: ToolCallFrame;
    signal: AbortSignal;
    /** Appends the call's step; awaited before the call resolves or rejects. */
    onStep: (step: SimpleToolStep) => Promise<void>;
    now: () => Date;
    /** The calls still running, so the execution lets them finish before it pauses or settles. */
    inflight: Set<Promise<unknown>>;
    /** Called with a FatalToolError a tool threw: it fails the run even when run() catches it. */
    onFatal: (error: unknown) => void;
};
