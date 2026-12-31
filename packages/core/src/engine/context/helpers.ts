/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { hostname } from 'node:os';
import { pid } from 'node:process';
import { assertChannelName, assertDefaultAddress } from '../../channel/helpers.ts';
import type { IChannel } from '../../channel/types.ts';
import { CLOCK_KEY } from '../../clock/context.ts';
import type { IClock } from '../../clock/index.ts';
import { contextKeyName, isContextKey } from '../../context/helpers.ts';
import type { ContextKey } from '../../context/types.ts';
import { Conversations } from '../../conversation/module.ts';
import type { IConversations } from '../../conversation/types.ts';
import { DISPATCH_CONTEXT } from '../../dispatch/constants.ts';
import type { DispatchHost } from '../../dispatch/types.ts';
import { InvalidAgentDefinitionError } from '../../errors/index.ts';
import { MODEL_CONTEXT } from '../../model/constants.ts';
import type { ModelContext } from '../../model/types.ts';
import type { DispatchEngineContext } from '../dispatch/types.ts';
import type { EngineEvent, EngineOptions } from '../types.ts';
import type { EngineContext, EngineServices } from './types.ts';

/** The conversation capability of EngineOptions.conversations, which needs a conversation service. */
export function createEngineConversations(opts: EngineOptions): IConversations | undefined {
    if (opts.conversations === undefined) {
        return undefined;
    }

    if (!opts.conversationService) {
        throw new InvalidAgentDefinitionError('Conversations need a conversation service.');
    }

    return new Conversations(
        opts.conversations,
        opts.conversationService,
        opts.runService,
        opts.effectService,
    );
}

/** The channels by name, in registration order; refuses a bad name or default address and a name used twice. */
export function toEngineChannelMap(channels: readonly IChannel<any, any>[]): Map<string, IChannel<any, any>> {
    const map = new Map<string, IChannel<any, any>>();

    for (const channel of channels) {
        assertChannelName(channel.name);
        assertDefaultAddress(channel);

        if (map.has(channel.name)) {
            throw new InvalidAgentDefinitionError(`The channel "${channel.name}" is registered more than once.`);
        }

        map.set(channel.name, channel);
    }

    return map;
}

/**
 * Provides `value` for inject(ctx, key) by reference. Refuses a key not made
 * by this copy's defineContextKey(), `undefined` and a second value for one key.
 */
export function provideEngineContextValue<T>(provided: EngineContext['provided'], key: ContextKey<T>, value: T): void {
    const name = contextKeyName(key);

    if (!isContextKey(key)) {
        throw new InvalidAgentDefinitionError(
            `Context "${name}" has no key from defineContextKey() of the engine's @chamvi/core: ` +
            'a key from another copy of @chamvi/core (a package that resolved its own) is refused.',
        );
    }

    if (value === undefined) {
        throw new InvalidAgentDefinitionError(`Context "${name}" needs a value.`);
    }

    if (provided.has(key)) {
        throw new InvalidAgentDefinitionError(`Context "${name}" is already provided.`);
    }

    provided.set(key, value);
}

/** What the dispatch-wait operations need from the engine; built once per engine. */
export function createDispatchEngineContext(
    context: Pick<EngineContext, 'runService' | 'clock' | 'claimTtlMs' | 'onError' | 'emit'>,
    operations: Pick<DispatchEngineContext, 'resume' | 'cancel'>,
): DispatchEngineContext {
    return {
        runService: context.runService,
        clock: context.clock,
        claimTtlMs: context.claimTtlMs,
        resume: operations.resume,
        cancel: operations.cancel,
        onError: (error, run) => context.onError(error, run),
        emit: (run) => context.emit({ type: 'run.updated', run }),
    };
}

/** Provides the engine's own values, set directly: their keys are module-private, so no provide() can collide. */
export function provideEngineInternals(
    provided: EngineContext['provided'],
    models: ModelContext,
    clock: IClock,
    dispatchHost: DispatchHost,
): void {
    provided.set(MODEL_CONTEXT, models);
    provided.set(CLOCK_KEY, clock);
    provided.set(DISPATCH_CONTEXT, dispatchHost);
}

/** Adds `listener` for events of type `event` to `listeners`; the returned function removes it. */
export function subscribeEngineEvent<T extends EngineEvent['type']>(
    listeners: EngineContext['listeners'],
    event: T,
    listener: (e: Extract<EngineEvent, { type: T }>) => void,
): () => void {
    const wrapped = (e: EngineEvent) => {
        if (e.type === event) {
            listener(e as Extract<EngineEvent, { type: T }>);
        }
    };

    listeners.add(wrapped);

    return () => {
        listeners.delete(wrapped);
    };
}

/** The services of an engine (or anything holding them), each by its own name: what its context shares. */
export function engineServicesOf(source: EngineServices): EngineServices {
    return {
        runService: source.runService,
        stepService: source.stepService,
        checkpointService: source.checkpointService,
        effectService: source.effectService,
        artifactService: source.artifactService,
        stateService: source.stateService,
        agentRevisionService: source.agentRevisionService,
        lockService: source.lockService,
        idempotencyService: source.idempotencyService,
        connectionService: source.connectionService,
        conversationService: source.conversationService,
        limitService: source.limitService,
        agentSettingService: source.agentSettingService,
    };
}

/** The claim settings of an engine, with their defaults: what its context shares. */
export function engineSettingsOf(opts: Pick<EngineOptions, 'owner' | 'claimTtlMs'>): Pick<EngineContext, 'owner' | 'claimTtlMs'> {
    return {
        owner: opts.owner ?? `${hostname()}-${pid}`,
        claimTtlMs: opts.claimTtlMs ?? 60_000,
    };
}
