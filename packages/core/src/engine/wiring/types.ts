/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { Run } from '@chamvi/core-kit';
import type { Agent } from '../../agent/types.ts';
import type { IChannel } from '../../channel/types.ts';
import type { IConversations } from '../../conversation/types.ts';
import type { IEngineApprovals } from '../approvals/types.ts';
import type { IEngineCancel } from '../cancel/types.ts';
import type { EngineContext } from '../context/types.ts';
import type { IEngineConversations } from '../conversations/types.ts';
import type { DispatchEngineContext } from '../dispatch/types.ts';
import type { IEngineStartGuard } from '../guard/types.ts';
import type { IEngineIntake } from '../intake/types.ts';
import type { IEngineLifecycle } from '../lifecycle/types.ts';
import type { RunQueue } from '../queue/module.ts';
import type { CancelReason, IEngineRegistry } from '../registry/types.ts';
import type { IEngineRemote } from '../remote/caller/types.ts';
import type { IEnginePeerReceiver } from '../remote/receiver/types.ts';
import type { IEngineRunner, RunPatch } from '../runner/types.ts';
import type { IEngineSettings } from '../settings/types.ts';
import type { IEngineSettlement } from '../settlement/types.ts';
import type { IEngineSkills } from '../skills/types.ts';
import type { IEngine } from '../types.ts';

/**
 * What the wired parts call back on the engine (internal): its public
 * operations and its protected seams, so a subclass or a spy sees every
 * call. createEngineParts() itself reads only `engine`'s services, `clock`
 * and `peers`, which the engine sets first.
 */
export type EnginePartsHost = {
    engine: IEngine;
    onError(error: unknown, run?: Run): void;
    createRun: IEngineIntake['createRun'];
    cancelRun(runId: string, reason?: CancelReason): Promise<void>;
    execute(run: Run, signal: AbortSignal): Promise<void>;
    finish(id: string, patch: RunPatch): Promise<Run | undefined>;
};

/** The parts of one engine, wired to each other and to their host (internal). */
export type EngineParts = {
    skills: IEngineSkills;
    /** The conversation capability, when the engine has one. */
    conversations: IConversations | undefined;
    /** The registered channels by name, in registration order. */
    channels: Map<string, IChannel<any, any>>;
    /** The checked-run fence, by run id (shared by intake, cancel, the start guard and the runner). */
    checkedRuns: Map<string, Agent>;
    context: EngineContext;
    dispatchEngineContext: DispatchEngineContext;
    registry: IEngineRegistry;
    intake: IEngineIntake;
    /** Only with peers. */
    remote: IEngineRemote | undefined;
    /** Only with peers. */
    peerReceiver: IEnginePeerReceiver | undefined;
    settlement: IEngineSettlement;
    queue: RunQueue;
    cancellation: IEngineCancel;
    conversationOperations: IEngineConversations;
    guard: IEngineStartGuard;
    runner: IEngineRunner;
    settings: IEngineSettings;
    approvals: IEngineApprovals;
    lifecycle: IEngineLifecycle;
};
