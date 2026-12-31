/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    Engine,
    InvalidAgentDefinitionError,
    agentChannel,
    resolveContextWindow,
} from '@chamvi/core';
import type {
    Agent,
    IEngine,
    ILogger,
    IModelResolver,
    ModelRef,
} from '@chamvi/core';
import type { IContainer } from 'eldin';
import type { IModule } from 'orkos';
import { StoredModelProviders } from '../../models/connection/index.ts';
import { HTTP_MODELS, describeModels } from '../../models/inventory.ts';
import { ModelProviderBuilder } from '../../models/provider.ts';
import { createModelResolver } from '../../models/resolver.ts';
import { readModelSettings } from '../../models/settings/index.ts';
import { createModelUpstreamResolver } from '../../models/upstream.ts';
import { AppToken, ModuleName } from '../../module/constants.ts';
import { remainingDrainMs } from '../../module/drain.ts';
import { modelIssuesOf, resolveConnectionConfigService, runHooks } from '../../module/helpers/index.ts';
import { registerStartStep } from '../../module/start.ts';
import type { EngineModuleOptions } from './types.ts';

/**
 * Logged (warn) once per model agent whose context window is unknown; `ref`
 * is its model string, absent for a LanguageModel object (no setting names it).
 */
export function unknownContextWindowMessage(name: string, ref?: string): string {
    const setting = ref === undefined ? '' : `modelSettings["${ref}"].contextWindow in chamvi.json or `;

    return `Agent "${name}": no context window is known for its model, so its runs are compacted only after a call overflowed it. Set ${setting}context.contextWindow on the agent.`;
}

/** Whether an operator can still give an agent a model, or a model its provider: with a database, where both are kept. */
function hasOperatorModels(container: IContainer): boolean {
    return container.has(AppToken.AGENT_SETTING_SERVICE) &&
        container.has(AppToken.STORE_KIND) && container.resolve(AppToken.STORE_KIND) === 'database';
}

/**
 * Builds the `Engine` (start and job mode; nothing in migrate mode). `setup`
 * reads the model settings (env over the config file over createApp's
 * `model`/`providers`; every issue in one InvalidAgentDefinitionError) and
 * builds the model resolver (registered as `MODELS`) over them and the
 * providers stored as `model-provider` connections, and contributes `agentChannel()` (channel
 * `agent`, the one dispatched runs come in on) to `CHANNELS`; `onReady` builds the engine with the default
 * model, the resolver (which refuses an agent whose model cannot resolve),
 * the `PEERS` resolver when a module registered one (else a remote agent is
 * refused) and every `CHANNELS` contribution (two of one name, or a subscription of a
 * channel nobody contributed, is InvalidAgentDefinitionError),
 * warns, in start mode, once per name about a model agent without a known
 * context window, registered now or later (not in a check),
 * prepares skills with the app signal (a check skips providers and resolves
 * the channels' transcription models instead), registers
 * `ENGINE`, runs the `engineCreated` hooks and, in start mode,
 * registers its start step (run once every module's `onReady` checked its
 * configuration): `engine.start()`, which starts the channels; a job starts
 * the engine without them. `teardown` drains it (which stops the channels
 * first) and runs the `drained` hooks.
 */
export class EngineModule implements IModule {
    readonly name: string = ModuleName.ENGINE;

    readonly dependencies = [ModuleName.CONFIG, ModuleName.STORE];

    protected options: EngineModuleOptions;

    protected engine: IEngine | undefined;

    protected model: ModelRef | undefined;

    protected models: IModelResolver | undefined;

    protected unwatchContextWindows: (() => void) | undefined;

    constructor(options: EngineModuleOptions = {}) {
        this.options = options;
    }

    async setup(container: IContainer): Promise<void> {
        const context = container.resolve(AppToken.CONTEXT);

        if (context.mode === 'migrate') {
            return;
        }

        // the channel dispatched runs come in on (dispatch(), agent.on())
        container.registerMany(AppToken.CHANNELS, { useValue: agentChannel() });

        const { settings, issues } = await readModelSettings({
            env: context.env,
            cwd: process.cwd(),
            ...(context.model !== undefined && { model: context.model }),
            ...(context.providers !== undefined && { providers: context.providers }),
        });

        if (issues.length > 0) {
            const lines = issues.map((issue) => `- ${issue.message}`);
            throw new InvalidAgentDefinitionError(`The model settings have ${issues.length} issue(s):\n${lines.join('\n')}`);
        }

        const builder = new ModelProviderBuilder();
        const stored = new StoredModelProviders(container, builder);

        await stored.load(settings);

        this.model = settings.model?.ref;

        const resolver = await createModelResolver(settings, {
            ...(context.models !== undefined && { models: context.models }),
            stored,
            builder,
            unknownAllowed: hasOperatorModels(container),
        });

        this.models = resolver;
        // the resolver other modules resolve model strings through (embedding models included)
        container.register(AppToken.MODELS, { useValue: this.models });
        container.register(AppToken.MODEL_UPSTREAM, { useValue: createModelUpstreamResolver(settings, context.models ?? {}, stored) });
        container.register(HTTP_MODELS, { useValue: describeModels(settings, context.models ?? {}, resolver, stored) });
    }

    async onReady(container: IContainer): Promise<void> {
        const context = container.resolve(AppToken.CONTEXT);

        if (context.mode === 'migrate') {
            return;
        }

        const config = container.resolve(AppToken.CONFIG);
        const logger = container.resolve(AppToken.LOGGER);

        const engine = new Engine({
            runService: container.resolve(AppToken.RUN_SERVICE),
            stepService: container.resolve(AppToken.STEP_SERVICE),
            checkpointService: container.resolve(AppToken.CHECKPOINT_SERVICE),
            effectService: container.resolve(AppToken.EFFECT_SERVICE),
            artifactService: container.resolve(AppToken.ARTIFACT_SERVICE),
            stateService: container.resolve(AppToken.STATE_SERVICE),
            lockService: container.resolve(AppToken.LOCK_SERVICE),
            idempotencyService: container.resolve(AppToken.IDEMPOTENCY_SERVICE),
            limitService: container.resolve(AppToken.LIMIT_SERVICE),
            agentRevisionService: container.resolve(AppToken.AGENT_REVISION_SERVICE),
            // optional: a store without agent settings registers no service for them
            ...(container.has(AppToken.AGENT_SETTING_SERVICE) && { agentSettingService: container.resolve(AppToken.AGENT_SETTING_SERVICE) }),
            // optional: a store without connections registers no connection service
            ...(container.has(AppToken.CONNECTION_SERVICE) && { connectionService: container.resolve(AppToken.CONNECTION_SERVICE) }),
            // always: without stored connections it still lists the declared ones
            connectionConfigService: resolveConnectionConfigService(container),
            // optional: a store without conversations registers no conversation service
            ...(container.has(AppToken.CONVERSATION_SERVICE) && { conversationService: container.resolve(AppToken.CONVERSATION_SERVICE) }),
            ...(context.conversations !== undefined && { conversations: context.conversations }),
            agents: [...context.agents],
            ...(context.skills !== undefined && { skills: context.skills }),
            ...(this.model !== undefined && { model: this.model }),
            modelRequired: !hasOperatorModels(container),
            ...(this.models !== undefined && { models: this.models }),
            // optional: registered only by a peers module (peerModule() of @chamvi/peer/module)
            ...(container.has(AppToken.PEERS) && { peers: container.resolve(AppToken.PEERS) }),
            channels: container.resolveAll(AppToken.CHANNELS),
            concurrencyMaxRuns: config.engine.concurrencyMaxRuns,
            clock: container.resolve(AppToken.CLOCK),
            ...(this.options.owner !== undefined && { owner: this.options.owner }),
            ...(this.options.claimTtlMs !== undefined && { claimTtlMs: this.options.claimTtlMs }),
            onError: (error, run) => logger.error('engine error', error, { run: run?.id, agent: run?.agent }),
        });

        this.engine = engine;

        if (context.mode === 'start' && !context.check) {
            this.watchContextWindows(engine, logger);
        }

        if (context.check) {
            // the channels resolve theirs when they start
            for (const { transcriptionModel } of engine.listChannels()) {
                if (transcriptionModel !== undefined) {
                    engine.resolveTranscriptionModel(transcriptionModel);
                }
            }
        } else {
            await engine.prepare({ signal: context.signal });
            context.signal.throwIfAborted();
        }

        container.register(AppToken.ENGINE, { useValue: engine });

        await runHooks(container, 'engineCreated', engine);

        if (context.mode === 'start') {
            // started once every onReady checked its configuration (authenticators, routes); starts the channels
            registerStartStep(container, ModuleName.ENGINE, async () => {
                await engine.start({ signal: context.signal });

                // the agent folders are registered by now
                for (const { message } of await modelIssuesOf(engine)) {
                    logger.warn(message);
                }
            });
        }
    }

    async teardown(container: IContainer): Promise<void> {
        const { engine } = this;

        this.engine = undefined;
        this.unwatchContextWindows?.();
        this.unwatchContextWindows = undefined;

        if (!engine) {
            return;
        }

        try {
            // a no-op once createShutdown or runJob drained it
            await engine.drain({ timeoutMs: remainingDrainMs(container) });
        } finally {
            // also after a failed drain: a hook closes what nothing else would (a database, a sandbox)
            await runHooks(container, 'drained');
        }
    }

    /** Warns once per name about a model agent without a known context window, registered now or later. */
    protected watchContextWindows(engine: IEngine, logger: ILogger): void {
        const warned = new Set<string>();
        const options = { model: this.model, models: this.models };
        const warnUnknown = (agent: Agent | undefined) => {
            if (agent?.kind !== 'model' || agent.definition.context === false || warned.has(agent.name) ||
                resolveContextWindow(agent, options) !== undefined) {
                return;
            }

            const ref = agent.definition.model ?? options.model;

            // modelIssuesOf() names an agent without a model
            if (ref === undefined) {
                return;
            }

            warned.add(agent.name);
            logger.warn(unknownContextWindowMessage(agent.name, typeof ref === 'string' ? ref : undefined));
        };

        for (const agent of engine.listAgents()) {
            warnUnknown(agent);
        }

        // a removed agent is gone from the registry already
        this.unwatchContextWindows = engine.on('agents.changed', (event) => warnUnknown(engine.getAgent(event.name)));
    }
}

export function engineModule(options?: EngineModuleOptions): IModule {
    return new EngineModule(options);
}
