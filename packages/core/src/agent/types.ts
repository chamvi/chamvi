/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { StandardSchemaV1 } from '@standard-schema/spec';
import type {
    AssistantModelMessage,
    InferToolOutput,
    OutputInterface,
    SystemModelMessage,
    ToolSet,
    UserModelMessage,
} from 'ai';
import type { ChannelSubscription } from '../channel/types.ts';
import type { AgentLimits } from '../limit/types.ts';
import type { ModelRef } from '../model/types.ts';
import type { RunContext } from '../run/types.ts';
import type { Budget } from '@chamvi/core-kit';
import type { StateSchema } from '../state/types.ts';
import type { SkillInput } from '../skill/types.ts';
import type { AgentTrust, ToolContext } from '../tool/types.ts';

/** The factory's argument: the same ToolContext the run's chamvi tools get. */
export type ToolFactoryContext<S extends StateSchema = StateSchema> = ToolContext<S>;

/**
 * Decides per tool name whether a run may use a tool. A refused tool is not
 * offered to the model (it is left out of `activeTools`). A call to it that
 * still arrives is a tool error, never a run failure, and its tool step
 * records `tool_not_allowed` (ToolNotAllowedError) on both paths:
 * - the model calls it anyway: the AI SDK answers the model with its
 *   unavailable-tool error (NoSuchToolError), the engine records the step
 *   as ToolNotAllowedError;
 * - a call pending on an approval (the policy changed before the resume)
 *   reaches the engine's per-call re-check, which answers the model with
 *   ToolNotAllowedError.
 * May return a promise: the engine awaits every verdict when it builds the
 * offered tools of an execution and again in the per-call re-check; a
 * rejecting policy fails the run. `now` is the engine clock's time at that
 * check (date and time policies). Should depend only on the run snapshot
 * (e.g. `run.trigger.invoker`) and `now`.
 */
export type ToolPolicy = (toolName: string, ctx: ToolPolicyContext) => boolean | Promise<boolean>;

/** What a ToolPolicy decides on. */
export type ToolPolicyContext = {
    run: RunContext;
    /** The engine clock's time at this check. */
    now: Date;
};

/** A tool call as the agent hooks see it. */
export type ToolCallInfo = {
    toolName: string;
    toolCallId: string;
    input: unknown;
};

/**
 * Gates and rewrites for every tool call of the agent's merged set (user,
 * chamvi, state and third-party tools alike), run inside the tool-call frame
 * with the execution's ToolContext (`inject` works there).
 */
export type AgentHooks = {
    /**
     * Runs before the effect lookup and returns the input to execute with
     * (`undefined` keeps it). A changed input is re-validated against the
     * tool's input schema (a failure is a ValidationError tool error) and is
     * what the effect key is computed from. A throw is a tool error
     * (ToolDeniedError for a refusal); a FatalToolError fails the run.
     */
    beforeToolExecution?(call: ToolCallInfo, ctx: ToolContext): unknown | Promise<unknown>;
    /**
     * Runs on a fresh result and on a recorded effect result alike and returns
     * the output the model sees (`undefined` keeps it). A streaming tool's
     * hook gets its final value. Not called for a tool error.
     */
    afterToolExecution?(call: ToolCallInfo & { output: unknown }, ctx: ToolContext): unknown | Promise<unknown>;
};

/** Trusted configured messages; tool-role messages are never instruction inputs. */
export type AgentInstruction = SystemModelMessage | UserModelMessage | AssistantModelMessage;

/** A string is shorthand for one system message. Arrays retain their authored order. */
export type AgentInstructions = string | readonly AgentInstruction[];

/** How a run's history is kept inside the model's context window (compaction). */
export type AgentContextOptions = {
    /** The model's context window in tokens; overrides the resolver's. */
    contextWindow?: number;

    /** Fraction of the window at which a compaction starts; default 0.9. */
    thresholdPercent?: number;

    /** Trailing messages no stage touches; default 10, at most 4 after a call overflowed the window. */
    keepRecent?: number;

    /** The model of the summary call; default the agent's model. */
    summaryModel?: ModelRef;
};

/** How long the provider of a model call may stay silent, in milliseconds; false turns a limit off. */
export type AgentModelTimeout = {
    /** Up to the first output, and while a reasoning block shows nothing yet; default 5 minutes. */
    firstChunkMs?: number | false;

    /** Between two outputs; default 2 minutes. */
    chunkMs?: number | false;
};

/** An agent whose runs call a language model: defineModelAgent()'s input. */
export type ModelAgentDefinition<S extends StateSchema = StateSchema> = {
    name: string;

    /** The text of the agent's MCP run tool; default: its leading system instruction. */
    description?: string;

    /** Only a simple agent has it (defineSimpleAgent()). */
    run?: never;

    /**
     * `'<provider>/<model id>'` (resolved through EngineOptions.models) or a
     * LanguageModel object; without it the agent uses EngineOptions.model.
     */
    model?: ModelRef,

    instructions: AgentInstructions,

    readonly skills?: readonly SkillInput[],

    /**
     * The channels that start the agent's runs (e.g. `cron.on('0 8 * * 1-5')`);
     * every subscription names a channel registered on the engine, ids are
     * unique per agent.
     */
    channels?: ChannelSubscription[];

    /** Shared-store execution cap across all channels; omitted or false adds no cap. */
    concurrencyMaxRuns?: number | false;

    /** Only principals granted `chamvi_agent_read` for this agent read its runs (and state). */
    private?: boolean;

    /**
     * The agent's tools: a plain `ToolSet` (the default), or a factory for
     * dynamic sets, called once per execution with the same ToolContext the
     * tools get. Tools built with `defineTool`/`defineEffectTool` receive that
     * context as `context` in `execute`.
     */
    tools?: ToolSet | ((ctx: ToolContext<S>) => ToolSet);

    trust?: AgentTrust;

    /**
     * Per tool name, a rate limit replacing the tool's own `limit`, or
     * false to turn it off. A non-empty record needs an engine with a
     * `limitService`.
     */
    limits?: AgentLimits;

    /**
     * Per tool name, the context of a tool that is not chamvi's (e.g. a
     * third-party tool with its own `contextSchema`), passed through unchanged
     * by reference to every call of every run: treat it as immutable. An entry
     * naming a chamvi tool or no tool is an InvalidAgentDefinitionError (at
     * defineModelAgent for a plain set, a failed run for a factory).
     */
    toolsContext?: Record<string, unknown>;

    /**
     * Tool hooks (see AgentHooks). AI SDK tools declaring their own
     * `needsApproval` are refused (nothing answers that request).
     */
    hooks?: AgentHooks;

    /** Filters the merged tool set (state tools included) per run, e.g. requireToolPermission(). */
    toolPolicy?: ToolPolicy;

    /** Record<collection, StandardSchemaV1>. */
    state?: S;

    budget?: Partial<Budget>;

    /**
     * Structured output (AI SDK `Output`, e.g. `Output.object({ schema })`):
     * a completed run's `output` is the parsed value instead of the text; a
     * final answer that does not parse fails the run with a ValidationError.
     */
    output?: OutputInterface;

    /**
     * Opts the agent into conversation memory (needs
     * EngineOptions.conversations); runs that come with no conversation still
     * execute as before. Omitted or false: no conversation behaviour.
     */
    conversation?: boolean | {
        /** Stable memory identity across agent renames; default is the agent name. */
        key: string;
    };

    /**
     * Compaction of a run's history, on by default: near the model's context
     * window when it is known (here or through IModelResolver.contextWindow()),
     * and once a call overflowed it; false turns both off.
     */
    context?: AgentContextOptions | false;

    /**
     * Prompt-cache breakpoints: omitted, the resolved model's provider
     * decides; true forces them (a gateway, a compatible endpoint), false turns them off.
     */
    promptCache?: boolean;

    /**
     * Fails a run whose model call goes silent (ModelStalledError), on by
     * default; false turns both limits off. The time a tool runs never counts.
     */
    modelTimeout?: AgentModelTimeout | false;
};

/**
 * What a simple agent's `run()` gets: the ToolContext its tools would get, plus
 * its own tools (wrapped like a model's calls: effect-recorded,
 * trust-classified, gated) as plain functions by name.
 */
export type SimpleRunContext<S extends StateSchema = StateSchema, T extends ToolSet = ToolSet> = ToolContext<S> & {
    tools: Record<string, (input: unknown) => Promise<unknown>> & (string extends keyof T ? unknown : {
        [K in keyof T]: (input: unknown) => Promise<InferToolOutput<T[K]>>;
    });
};

/**
 * A model-free agent, defineSimpleAgent()'s input: the engine runs `run(payload, ctx)` as a durable run
 * inside one tool-call frame, so dispatch(), waitForDispatch(), approve(),
 * ctx.channels and the agent's tools work as inside a tool call. A suspended
 * run re-runs `run()` from the start on resume (the replay rule).
 */
export type SimpleAgentDefinition<S extends StateSchema = StateSchema, T extends ToolSet = ToolSet> = {
    name: string;

    /** The run's body; its JSON-serialisable return value is the run's `output`. */
    run(payload: unknown, ctx: SimpleRunContext<S, NoInfer<T>>): unknown | Promise<unknown>;

    /** The text of the agent's MCP run tool. */
    description?: string;

    channels?: ChannelSubscription[];

    concurrencyMaxRuns?: number | false;

    /** Only principals granted `chamvi_agent_read` for this agent read its runs (and state). */
    private?: boolean;

    /** A plain set only: a factory is refused. */
    tools?: T;

    trust?: AgentTrust;

    hooks?: AgentHooks;

    toolPolicy?: ToolPolicy;

    state?: S;

    /** `timeoutMs` and the subtree budget apply; `maxSteps` and `maxTokens` do not. */
    budget?: Partial<Budget>;

    model?: never;
    instructions?: never;
    readonly skills?: never;
    output?: never;
    conversation?: never;
    toolsContext?: never;
    limits?: never;
    context?: never;
    promptCache?: never;
    modelTimeout?: never;
};

/**
 * An agent whose runs another chamvi app (a peer) executes: defineRemoteAgent()'s input.
 * A run here is a stand-in that waits on the remote run.
 */
export type RemoteAgentDefinition = {
    name: string;

    /** A configured peer (EngineOptions.peers). */
    peer: string;

    /** The agent at the peer; default `name`. */
    agent?: string;

    /** Its `agent.on()` role at the peer; default `default`. */
    role?: string;

    /** The text of the agent's MCP run tool. */
    description?: string;

    channels?: ChannelSubscription[];

    /** The remote run's output, validated here (a failure is a ValidationError). */
    output?: StandardSchemaV1;

    /** The deadline of the whole remote run: 1 to APPROVAL_TIMEOUT_MAX_MS, default 24 h. */
    timeoutMs?: number;

    /** Where approvals of the remote run are announced (a channel with `out`, fixed in code). */
    approvals?: { channel: string; address: string };

    /** Only principals granted `chamvi_agent_read` for this agent read its runs. */
    private?: boolean;

    concurrencyMaxRuns?: number | false;

    run?: never;
    model?: never;
    instructions?: never;
    readonly skills?: never;
    tools?: never;
    trust?: never;
    hooks?: never;
    toolPolicy?: never;
    state?: never;
    budget?: never;
    conversation?: never;
    toolsContext?: never;
    limits?: never;
    context?: never;
    promptCache?: never;
    modelTimeout?: never;
};

export type AgentDefinition<S extends StateSchema = StateSchema> = ModelAgentDefinition<S> | SimpleAgentDefinition<S> | RemoteAgentDefinition;

/** defineModelAgent()'s result: its definition with the budget defaults applied. */
export type ModelAgent<S extends StateSchema = StateSchema> = {
    readonly kind: 'model';
    readonly name: string;
    readonly definition: Required<Pick<ModelAgentDefinition<S>, 'budget'>> & ModelAgentDefinition<S>;
};

/** defineSimpleAgent()'s result: its definition with the budget defaults applied. */
export type SimpleAgent<S extends StateSchema = StateSchema, T extends ToolSet = ToolSet> = {
    readonly kind: 'simple';
    readonly name: string;
    readonly definition: Required<Pick<SimpleAgentDefinition<S, T>, 'budget'>> & SimpleAgentDefinition<S, T>;
};

/** defineRemoteAgent()'s result: its definition with `agent`, `role` and `timeoutMs` defaulted. */
export type RemoteAgent = {
    readonly kind: 'remote';
    readonly name: string;
    readonly definition: Required<Pick<RemoteAgentDefinition, 'agent' | 'role' | 'timeoutMs'>> & RemoteAgentDefinition;
};

/** A registrable agent; `kind` tells them apart and narrows the definition. */
export type Agent<S extends StateSchema = StateSchema> = ModelAgent<S> | SimpleAgent<S> | RemoteAgent;

/** The agents a permission check reads by name (an app's view of the registered agents). */
export interface IAgentRegistry {
    get(name: string): Agent | undefined;
    /** In registration order, a new array. */
    names(): string[];
}
