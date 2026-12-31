/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { Agent } from '../../agent/types.ts';
import { assertConcurrencyMaxRuns } from '../../channel/concurrency.ts';
import { checkDefaultModel } from '../../model/module.ts';
import { EngineApprovals } from '../approvals/module.ts';
import type { IEngineApprovals } from '../approvals/types.ts';
import { EngineCancel } from '../cancel/module.ts';
import type { IEngineCancel } from '../cancel/types.ts';
import { DEFAULT_RECOVERY_MAX_CRASHES } from '../constants.ts';
import {
    createDispatchEngineContext,
    createEngineConversations,
    engineServicesOf,
    engineSettingsOf,
    toEngineChannelMap,
} from '../context/helpers.ts';
import { createEngineContext } from '../context/module.ts';
import { EngineConversations } from '../conversations/module.ts';
import type { IEngineConversations } from '../conversations/types.ts';
import { EngineStartGuard } from '../guard/module.ts';
import type { IEngineStartGuard } from '../guard/types.ts';
import { EngineIntake } from '../intake/module.ts';
import type { IEngineIntake } from '../intake/types.ts';
import { EngineLifecycle } from '../lifecycle/module.ts';
import type { IEngineLifecycle } from '../lifecycle/types.ts';
import { RunQueue } from '../queue/module.ts';
import { EngineRegistry } from '../registry/engine.ts';
import type { IEngineRegistry } from '../registry/types.ts';
import { EngineRemote } from '../remote/caller/module.ts';
import type { IEngineRemote } from '../remote/caller/types.ts';
import { assertPeerApprovals } from '../remote/helpers/peers.ts';
import { EnginePeerReceiver } from '../remote/receiver/module.ts';
import type { IEnginePeerReceiver } from '../remote/receiver/types.ts';
import type { RemoteEngineContext } from '../remote/types.ts';
import { EngineRunner } from '../runner/module.ts';
import type { IEngineRunner } from '../runner/types.ts';
import { EngineSettings } from '../settings/module.ts';
import type { IEngineSettings } from '../settings/types.ts';
import { EngineSettlement } from '../settlement/module.ts';
import type { IEngineSettlement } from '../settlement/types.ts';
import { EngineSkills } from '../skills/module.ts';
import type { IEngineSkills } from '../skills/types.ts';
import type { EngineOptions } from '../types.ts';
import type { EngineParts, EnginePartsHost } from './types.ts';

/**
 * Builds every part of an engine and wires them to each other; refuses a bad
 * definition (InvalidAgentDefinitionError) before the engine exists. The
 * parts reach each other through closures read at call time, so the order
 * here matters only for what a part's constructor gets by value.
 */
export function createEngineParts(opts: EngineOptions, host: EnginePartsHost): EngineParts {
    const { engine } = host;
    const recoveryMaxCrashes = opts.recoveryMaxCrashes ?? DEFAULT_RECOVERY_MAX_CRASHES;

    // the same rule: a positive safe integer, or false for no limit
    assertConcurrencyMaxRuns(opts.recoveryMaxCrashes, 'Engine recoveryMaxCrashes');

    const skills: IEngineSkills = new EngineSkills(opts.skills);
    const conversations = createEngineConversations(opts);
    const channels = toEngineChannelMap(opts.channels ?? []);
    const context = createEngineContext({
        ...engineServicesOf(engine),
        ...engineSettingsOf(opts),
        peers: engine.peers,
        clock: engine.clock,
        onError: host.onError,
        isStarted: () => lifecycle.isStarted(),
        isDraining: () => lifecycle.isDraining(),
        getAgent: (name) => registry.state.agents.get(name),
        getChannel: (name) => channels.get(name),
    });
    const dispatchEngineContext = createDispatchEngineContext(context, {
        resume: (run, waitId, record, step, stale) => approvals.resume(run, waitId, record, step, stale),
        cancel: (runId, reason) => host.cancelRun(runId, reason),
    });
    const checkedRuns = new Map<string, Agent>();
    const registry: IEngineRegistry = new EngineRegistry({
        ...context,
        model: opts.model,
        modelRequired: opts.modelRequired,
        models: opts.models,
        skills,
        hasConversations: conversations !== undefined,
        engine,
        preparationSignal: () => lifecycle.preparationSignal(),
        cancelRun: (runId, reason) => host.cancelRun(runId, reason),
    }, opts.agents);

    checkDefaultModel({ model: opts.model, models: opts.models });

    const intake: IEngineIntake = new EngineIntake({
        ...context,
        agentRevision: (name) => registry.state.revisions.get(name),
        isReplacing: (name) => registry.state.replacing.has(name),
        checkedRuns,
        cancelReplaced: (runId, name) => cancellation.cancelReplaced(runId, name),
        pump: () => queue.pump(),
        createRun: host.createRun,
    });

    let remote: IEngineRemote | undefined;
    let peerReceiver: IEnginePeerReceiver | undefined;

    if (opts.peers) {
        assertPeerApprovals(opts.peers, (name) => channels.get(name));

        const remoteContext: RemoteEngineContext = {
            // the context's lockService, effectService, getAgent, getChannel and detach, under the dispatch context
            ...context,
            ...dispatchEngineContext,
            peers: opts.peers,
            // through the engine's public lookups, so a subclass or a spy sees them
            getAgent: (name) => engine.getAgent(name),
            getChannel: (name) => engine.getChannel(name),
            peerEvent: (run) => peerReceiver?.onRunEvent(run),
        };

        remote = new EngineRemote(remoteContext);
        peerReceiver = new EnginePeerReceiver(remoteContext);
    }

    const settlement: IEngineSettlement = new EngineSettlement({
        emit: context.emit,
        reconcileConversation: (run) => conversationOperations.reconcile(run),
        remote,
        peerReceiver,
        dispatch: dispatchEngineContext,
    });

    for (const agent of opts.agents) {
        registry.assertRegistrable(agent);
    }

    const settings: IEngineSettings = new EngineSettings({
        ...context,
        model: opts.model,
        models: opts.models,
        update: (runId, patch) => runner.executionUpdate(runId, patch),
    });
    const queue: RunQueue = new RunQueue({
        // the context's lockService, runService, getAgent, clock, owner and claimTtlMs
        ...context,
        concurrencyMaxRuns: opts.concurrencyMaxRuns ?? 4,
        getAgent: (name) => engine.getAgent(name),
        execute: (run) => runner.guardedExecute(run),
        onError: (error, run) => host.onError(error, run),
        onRunUpdated: (run) => context.emit({ type: 'run.updated', run }),
        onPoll: async () => {
            await engine.tick();
            await engine.recover();
        },
        onLeaseLost: (runId) => runner.loseLease(runId),
        prepareStart: () => guard.prepareStart(),
        readRunCaps: () => settings.readRunCaps(),
        beforeList: () => guard.pruneCheckedRuns(),
    });
    const cancellation: IEngineCancel = new EngineCancel({
        ...context,
        conversations,
        checkedRuns,
        agentRevision: (name) => registry.state.revisions.get(name),
        settlement,
        cancelRun: (runId, reason) => host.cancelRun(runId, reason),
    });
    const conversationOperations: IEngineConversations = new EngineConversations({
        ...context,
        conversations,
        engine,
        dispatch: (envelope) => engine.dispatch(envelope),
        createRun: (envelope, parent, conversation) => host.createRun(envelope, parent, conversation),
        retryDeferred: () => queue.retryDeferred(),
        pump: () => queue.pump(),
    });
    const guard: IEngineStartGuard = new EngineStartGuard({
        ...context,
        registry: registry.state,
        skills,
        checkedRuns,
        isStartAborted: () => lifecycle.isStartAborted(),
        cancelRun: (runId, reason) => host.cancelRun(runId, reason),
    });
    const runner: IEngineRunner = new EngineRunner({
        ...context,
        engine,
        execute: (run, signal) => host.execute(run, signal),
        finish: (id, patch) => host.finish(id, patch),
        registry: registry.state,
        skills,
        settings,
        model: opts.model,
        models: opts.models,
        conversations,
        conversationOperations,
        queue,
        guard,
        checkedRuns,
        remote,
        settlement,
        pause: (run, request, usage) => approvals.pause(run, request, usage),
    });
    const approvals: IEngineApprovals = new EngineApprovals({
        ...context,
        conversations,
        remote,
        peerReceiver,
        engine,
        pump: () => queue.pump(),
        cancelStored: (runId, expectStatus, reason) => cancellation.cancelStored(runId, expectStatus, reason),
        ownedUpdate: (id, patch) => runner.ownedUpdate(id, patch),
        dispatch: dispatchEngineContext,
    });
    const lifecycle: IEngineLifecycle = new EngineLifecycle({
        ...context,
        recoveryMaxCrashes,
        finish: (id, patch) => host.finish(id, patch),
        queue,
        skills,
        conversations,
        staleCancels: guard.staleCancels,
        engine,
        listAgents: () => registry.state.agents.values().toArray(),
        listChannels: () => Array.from(channels.values()),
    });

    return {
        skills,
        conversations,
        channels,
        checkedRuns,
        context,
        dispatchEngineContext,
        registry,
        intake,
        remote,
        peerReceiver,
        settlement,
        queue,
        cancellation,
        conversationOperations,
        guard,
        runner,
        settings,
        approvals,
        lifecycle,
    };
}
