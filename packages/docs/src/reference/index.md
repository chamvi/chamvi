# @chamvi/core

The public API of `@chamvi/core`, taken from `packages/core/src/index.ts`. Contract interfaces carry an `I` prefix (`IClock`, `IChannel`, `IAgentState`, `IEngine`); data shapes are unprefixed types.

```ts
import { Engine, defineModelAgent } from '@chamvi/core';
```

Test helpers live in [`@chamvi/test-kit`](/reference/test-kit).

## Agents

```ts
function defineModelAgent<S extends StateSchema = StateSchema>(def: ModelAgentDefinition<S>): ModelAgent<S>;
function defineSimpleAgent<S extends StateSchema = StateSchema, T extends ToolSet = ToolSet>(def: SimpleAgentDefinition<S, T>): SimpleAgent<S, T>;

const DEFAULT_MAX_STEPS: 20;
const DEFAULT_TIMEOUT_MS: 900_000; // 15 minutes
```

Throws `InvalidAgentDefinitionError` for an invalid name, instruction outer shape or role, duplicate subscription ids, a tool with `needsApproval` or a `toolsContext` entry naming a chamvi tool or no tool of a plain tool set (both in a plain tool set; a tools factory fails the run instead), `defineModelAgent()` also for `run`. `Agent` is `ModelAgent | SimpleAgent | RemoteAgent`, told apart (and narrowed, the definition too) by `kind` (`'model'`, `'simple'` or `'remote'`); `AgentDefinition` is `ModelAgentDefinition | SimpleAgentDefinition | RemoteAgentDefinition`. The engine refuses an agent whose `kind` is none of these or disagrees with its definition (a simple agent needs a function `run`, a model agent has none). `defineSimpleAgent()` also throws for a non-function `run`, a tools factory or any of `model`, `instructions`, `skills`, `output`, `conversation`, `toolsContext`; its `run(payload, ctx: SimpleRunContext)` gets the tool context plus `ctx.tools`. See [Agents](/guide/agents#simple-agents).

A folder agent's `agent.ts` default-exports `defineModelAgent()`'s or `defineSimpleAgent()`'s result, named like its folder (rebuilt through the factory of its `kind`; one without `kind`, from an older core, as a model agent unless it has `run`); `AgentRevision` (`@chamvi/core-kit`) is the store's revision marker of a folder agent (see [Agent Folders](/guide/agent-folders)):

<<< ../../../core/src/agent/types.ts{ts}

<<< ../../../core-kit/src/domains/agent-revision/types.ts{ts}

## Native messages and instructions

Core exports the unchanged native SDK types `SystemModelMessage`, `UserModelMessage`, `AssistantModelMessage`, `ModelMessage`, `UserContent`, `AssistantContent`, `TextPart`, `ImagePart` and `FilePart`. App re-exports these through its normal core barrel. System content is a string; user/assistant multipart content and provider options retain their native SDK types.

`AgentInstruction` is the union of native system/user/assistant messages; `AgentInstructions` accepts a string or readonly array of that union. Tool roles and a single-object shorthand are refused. Leading system blocks use SDK instructions; all remaining configured messages stay ordered in a transient prefix. Skills runtime metadata adds a separate system block, while manual catalog metadata stays a string. Prefixes hydrate files without entering checkpoints or pending-tool replay; restored transcript system roles are rejected. See the [typed instructions example](/guide/agents#instructions).

## Permissions

```ts
function requireToolPermission(opts?: RequireToolPermissionOptions): ToolPolicy;
```

`requireToolPermission()` offers a tool when the run's invoker holds `chamvi_tool_use` for `{ agent, name }` (the agent and the tool), checked with `can()` of `@chamvi/access` at the engine clock's time; runs without an invoker follow `withoutInvoker` (default `'deny'`). An invoker's `permissions` are permission bindings ([Permissions and authup](/guide/permissions)); an entry that is not one grants nothing. See [Restricting tools per invoker](/guide/tools#restricting-tools-per-invoker).

<<< ../../../core/src/permission/types.ts{ts}

## Channels

```ts
function consoleChannel(options?: ConsoleChannelOptions): IChannel;           // out only, name 'console'
function normalizeEnvelope(raw: Record<string, unknown>): TriggerEnvelope;    // for repositories: legacy source/thread read back as channel/address
function assertTriggerKey(name: string, value: string | undefined): void;     // 255 characters, no NUL
```

`IChannel`, `ChannelRequest`, `ChannelContext`, `ChannelDispatchEnvelope`, `DispatchResult`, `ChannelMessage`, `ChannelSendOptions`, `ChannelDelivery`, `ChannelSubscription`, `EmitMessage`, `ChannelHandle`, `ToolChannels` (`ToolContext.channels`) and `ConsoleChannelOptions`:

<<< ../../../core/src/channel/types.ts{ts}

`consoleChannel()` writes `[chamvi] <kind>: <title or the body's first line> (agent <agent>, run <runId>, key <key>)`, then the body lines and, for an approval, with options `select one:` (or `select one or more:`) and one `option <id>: <label>` line per option, then `approval <approvalId> waits until <ISO>`, one `write` call per line. It never throws; an invalid `name` throws `InvalidAgentDefinitionError`.

The envelope (`TriggerEnvelope`, `Invoker`, from `@chamvi/core-kit`):

<<< ../../../core-kit/src/domains/trigger/types.ts{ts}

`agent.on()` (dispatch roles) is in core, see [Dispatch](#dispatch). The other subscription builders live in the channel packages: `http.on()` and `webhook.on()` in [`@chamvi/http`](/reference/http), `cron.on()` in [`@chamvi/channel-cron`](/reference/channel-cron), `github.on()` in [`@chamvi/github`](/reference/github). See [Channels & the Envelope](/guide/channels).

## Engine

Use `IEngine` for engine type annotations and `Engine` for construction or extension. `IEngine` describes every public engine member and extends `IContextProvider`; it is also re-exported by `@chamvi/app`.

```ts
class Engine {
    constructor(opts: EngineOptions);

    readonly clock: IClock;
    getAgent(name: string): Agent | undefined;
    listAgents(): Agent[];
    getChannel(name: string): IChannel | undefined;
    listChannels(): IChannel[];
    putAgent(agent: Agent, options?: { revision?: string; formerRevision?: string; reload?: boolean; signal?: AbortSignal }): Promise<'added' | 'replaced' | 'unchanged'>;
    checkAgent(agent: Agent): void;
    removeAgent(name: string): Promise<boolean>;
    releaseRevision(name: string): Promise<string[] | undefined>;
    agentRevision(name: string): string | undefined;
    provide<T>(key: ContextKey<T>, value: T): void; // IContextProvider, see Context

    dispatch(envelope: DispatchEnvelope): Promise<{ runId: string; deduplicated: boolean }>;
    getRun(id: string): Promise<Run | undefined>;
    on<T extends EngineEvent['type']>(event: T, listener: (e: Extract<EngineEvent, { type: T }>) => void): () => void;

    start(options?: { channels?: boolean }): Promise<void>;
    stop(): void;
    drain(opts?: { timeoutMs?: number }): Promise<void>;
    idle(): Promise<void>;
    readonly isDraining: boolean;

    cancel(runId: string): Promise<void>;
    approve(runId: string, answer: ApprovalAnswer): Promise<void>;
    tick(): Promise<void>;
    recover(): Promise<number>;
}
```

| Method | Description | Guide |
|---|---|---|
| `store`, `clock` | The store and clock the engine was built with (`clock` defaults to `systemClock`) | |
| `getAgent`, `listAgents` | One registered agent by name; all of them in registration order (a new array), read at call time | |
| `getChannel`, `listChannels` | One registered channel by name; all of them in registration order | [Channels](/guide/channels) |
| `putAgent` | Registers an agent or replaces the one of the same name in place (a new one goes last); refuses a subscription to an unknown channel like the constructor. Replacing cancels the agent's unsettled runs created before now. With a `revision` (a folder's content hash) the store's marker is brought to it under the lock `agents:<name>` instead, cancelling once across replicas and only when a marker existed (swept before and again after the marker write; no run of the agent starts on this engine meanwhile). Each cancelled run stores `agent_replaced` as its `error` ([Errors](/guide/errors#run-errors)), and the sweep emits `agents.cancelled`. With `reload: false` (a process that never reloads, a job) nothing is cancelled: a missing marker is written, a different one moved only while the agent has no unsettled run, else `InvalidRunStateError` and the agent stays unregistered. A marker at `formerRevision` (the same content hashed by an earlier algorithm) counts as equal and is moved to `revision` without a cancel. Optional `signal` cancels preparation and rejects with its reason before registry mutation, retaining the previous agent, marker and runs. Once the registry operation starts, cancellation waits for consistent completion and local publication. Resolves `unchanged` (no event) for the same agent object at the same revision | [Agent Folders](/guide/agent-folders) |
| `checkAgent` | What `putAgent` refuses before any store access (a model that does not resolve, a subscription to an unknown channel), as `InvalidAgentDefinitionError`; registers and writes nothing | [Agent Folders](/guide/agent-folders) |
| `removeAgent` | Unregisters the agent here first (no further dispatch), then under the same lock cancels its unsettled runs and deletes its marker (when it has one, unless this engine had it at another revision: a newer one registered elsewhere stays), or without a marker cancels the runs of an agent registered here; each cancelled run stores `agent_removed` ([Errors](/guide/errors#run-errors)) and the sweep emits `agents.cancelled`; resolves whether it was registered here | [Agent Folders](/guide/agent-folders) |
| `releaseRevision` | For an agent held without a revision (passed in code), clears a stored revision marker of its name left by a folder or package agent of an earlier deployment, as a revision change under the lock `agents:<name>`: its unsettled runs are cancelled with `agent_replaced` and the marker deleted, so no run waits for a revision no replica holds; emits `agents.cancelled`. A start of `@chamvi/app` calls it for every agent passed in code. Nothing happens without a marker, or for an agent held at a revision or not held | [Agent Folders](/guide/agent-folders) |
| `agentRevision` | The revision an agent was registered at; `undefined` for an agent without a revision | |
| `dispatch` | Stores a `queued` run (and its attachments as artifacts); deduplicates by `idempotencyKey` under `<agent>:<channel>[:<kind>:<id>]` | [Channels](/guide/channels#idempotency-keys) |
| `getRun` | Reads a run from the store | [Run Lifecycle](/guide/run-lifecycle) |
| `on` | Subscribes to `run.updated`, `step.appended`, `run.compacted`, `run.delta`, `agents.changed` or `agents.cancelled` (`AgentRunsCancelled { name, reason: 'agent_replaced' \| 'agent_removed', revision?, runIds }`, the runs whose cancel went through: a run on another replica only gets a cancel request and may still complete); returns an unsubscribe function | [Run Lifecycle](/guide/run-lifecycle#watching-runs) |
| `start` | Recovers, starts every channel (unless `{ channels: false }`; a throwing `start` stops those already started and rejects), starts polling and starts queued runs: only runs of an agent it holds, a folder agent only at the stored revision (the others stay `queued`) | [Recovery](/guide/recovery) |
| `stop` | Stops every channel, then polling only | [Recovery](/guide/recovery) |
| `drain` | Stops every channel first (a throwing `stop` goes to `onError`), waits for in-flight runs (default 30 s), then marks the rest `interrupted` | [Recovery](/guide/recovery#drain) |
| `idle` | Resolves when nothing runs and nothing more can start | |
| `cancel` | Cancels locally, in the store, or requests it from the owning replica | [Recovery](/guide/recovery#cancel) |
| `approve` | Answers the current wait point by `approvalId`, once | [Approvals](/guide/approvals#answering) |
| `tick` | Denies expired approvals and re-sends approval messages a channel has not delivered; runs every poll | [Approvals](/guide/approvals#asking-through-a-channel) |
| `recover` | Requeues abandoned runs and fails one at its crash limit; runs on start and every poll | [Recovery](/guide/recovery#recovery) |

<<< ../../../core/src/engine/types.ts{ts}

| Option | Default |
|---|---|
| `channels` | `[]` |
| `owner` | `` `${hostname}-${pid}` `` |
| `concurrencyMaxRuns` | `4` |
| `claimTtlMs` | `60_000`, renewed and polled every `claimTtlMs / 3` |
| `recoveryMaxCrashes` | `5`, `false` for no limit ([Crash limit](/guide/recovery#crash-limit)) |
| `clock` | `systemClock` |
| `onError` | logs to `console.error` |


## Runs

`RunContext`:

<<< ../../../core/src/run/types.ts{ts}

```ts
function reportUsage(ctx: Pick<ToolContext, 'run'>, usage: Usage): void;
```

`reportUsage()` adds tokens a tool spent on models outside the run's own calls to `run.usage`, so `budget.maxTokens` and the dashboard include them. It throws `InvalidRunStateError` outside an executing tool call of the run.

The records `Run`, `RunStatusLiteral`, `WaitPoint`, `Usage`, `Budget`, `Step` and `Checkpoint`, from `@chamvi/core-kit`:

<<< ../../../core-kit/src/domains/run/types.ts{ts}

<<< ../../../core-kit/src/domains/step/types.ts{ts}

<<< ../../../core-kit/src/domains/checkpoint/types.ts{ts}

The `RunStatus` enum (`@chamvi/core-kit`), whose values `RunStatusLiteral` is built from:

<<< ../../../core-kit/src/domains/run/constants.ts{ts}

## Services and repositories

There is no store aggregate: `RunService`, `StepService`, `CheckpointService`, `EffectService`, `ArtifactService`, `StateService`, `LockService`, `IdempotencyService` and `AgentRevisionService` hold the rules of runs, steps, checkpoints, effect results, artifacts, agent state, locks, idempotency keys and agent revision markers over the ports of `@chamvi/store`; `EngineOptions` takes each (`runService`, `stepService`, `checkpointService`, `effectService`, `artifactService`, `stateService`, `lockService`, `idempotencyService`, `agentRevisionService`). `ConnectionService` holds the connection rules over `IConnectionRepository`; `EngineOptions` takes it as an optional `connectionService` (exposed, unused by the engine), the connection vault and config store take it. `ConnectionConfigService` holds the rules for saving a connection's settings and secrets over the config store; `EngineOptions` takes it as an optional `connectionConfigService`, and every caller saves through `engine.connectionConfigService`. `ConversationService` holds the conversation rules over `IConversationRepository`; `EngineOptions` takes it as an optional `conversationService`, required by the `conversations` capability. The ports are listed on the [Repository Contract](/repositories/) page.

## Artifacts

`Artifact` (metadata) and `ArtifactInput` (a file to store), from `@chamvi/core-kit`, and `IRunArtifacts` (the tool context's `artifacts`):

<<< ../../../core-kit/src/domains/artifact/types.ts{ts}

<<< ../../../core/src/artifact/types.ts{ts}

`isArtifactMediaType(value: unknown): value is string` (`@chamvi/core-kit`) is the media type rule `dispatch` and `artifacts.put()` apply: `type/subtype` (RFC 6838 restricted names) without parameters. An intake layer can check attachments with it before dispatching (`@chamvi/http` does).

`artifactFilePart(artifact)` is the file item a tool's `toModelOutput` returns to show an artifact of the run to the model (an image it stored with `artifacts.put()`): its data is the artifact's marker, so the tool step and the checkpoints keep the id while the engine hands the model the bytes before each model call.

See [Files](/guide/agents#files) and [Attachments](/guide/channels#attachments).

Optional artifact discovery and processing tools are in [`@chamvi/tool-files`](/reference/tool-files). They use these native artifact types.

## Tools

```ts
function defineTool<I, O, S extends StateSchema = StateSchema>(
    def: Tool<I, O, ToolContext<S>> & {
        execute: ToolExecuteFunction<I, O, ToolContext<S>>;
        contextSchema?: never;
        prepare?: ToolPrepare<I, S>;
    },
): Tool<I, O, ToolContext<S>>;

function toolCallKey(ctx: Pick<ToolContext, 'run'>): string;
function toolPrepared<T>(ctx: Pick<ToolContext, 'run'>): T | undefined;

const toolContextSchema: StandardSchemaV1<ToolContext, ToolContext>; // vendor 'chamvi'
```

`defineTool()` is `tool()` with `contextSchema: toolContextSchema`; the engine hands the run's `ToolContext` to every tool carrying that schema (by reference, so a copy of the tool keeps it). Its `validate` returns the context unchanged and rejects a missing one, which fails the run (`validation_error`) with `Type validation failed for tool context (<tool>): No chamvi tool context: the tool was built by another copy of @chamvi/core, or runs outside a chamvi agent.` (the marker is the schema object itself, so a tool from a second copy of `@chamvi/core` gets no context).

`toolCallKey(ctx)` returns an opaque key for the active run, model step and tool call. It stays the same when that call replays and differs for calls in later steps even if a provider reuses `toolCallId`. Use it when run-local artifact keys must preserve earlier results. It throws `InvalidRunStateError` outside an active call or with another run's context. It does not record an effect or prevent computation from repeating.

`toolPrepared(ctx)` returns what the tool's `prepare` returned when the call was first made, the same on every replay ([Recording before anyone is asked](/guide/approvals#recording-before-anyone-is-asked)); `undefined` for a tool without one. It throws like `toolCallKey(ctx)`.

<<< ../../../core/src/tool/types.ts{ts}

See [Tools and their context](/guide/agents#tools-and-their-context).

## Context

```ts
function defineContextKey<T>(name: string): ContextKey<T>;                      // a new frozen key per call; empty name -> InvalidAgentDefinitionError
function inject<T>(ctx: ToolContext, key: ContextKey<T>): T;                    // else ContextNotProvidedError ('context_not_provided')
function tryInject<T>(ctx: ToolContext, key: ContextKey<T>): T | undefined;
function injectClock(ctx: ToolContext): IClock;                               // the engine's clock inside a tool; ContextNotProvidedError on a context the engine did not pass
```

`engine.provide(key, value)` (`Engine` implements `IContextProvider`) keeps the value by reference and refuses a foreign key, `undefined` and a second value for one key (`InvalidAgentDefinitionError` naming the key). `inject` reads the engine's values for the `ToolContext` the engine built for the execution (tool `execute`, the tools factory, `alreadyApplied`, `effectKey`); `ToolContext` (`{ run, state, artifacts, channels }`) gains no field for a provided value, and nothing provided is stored or serialized. A missing value is a tool error in `execute` and the effect hooks and fails the run in the factory. See [Context](/guide/tools#context-shared-instances-for-tools).

<<< ../../../core/src/context/types.ts{ts}

## Models

```ts
function resolveModel<S extends StateSchema = StateSchema>(ctx: ToolContext<S>, ref?: ModelRef): LanguageModel;
function checkAgentModel(agent: Agent, options: ModelCheckOptions): void;      // InvalidAgentDefinitionError
function resolveContextWindow(agent: Agent, options: ModelCheckOptions): number | undefined;
```

A `ModelRef` is a `'<provider>/<model id>'` string or an AI SDK `LanguageModel` object (used as is). An agent's `model` falls back to `EngineOptions.model`; the engine refuses an agent with neither, a ref of another shape, a string without `EngineOptions.models` (`IModelResolver`; pass a `LanguageModel` object then) and a string the resolver refuses, at construction and in `putAgent` (`checkAgentModel` is that check; a string default without a resolver is refused at construction too). Strings resolve through `models.resolve()` when an execution starts; the engine never hands the AI SDK a string. `@chamvi/app` passes both from its [model settings](/guide/models) (`MODEL`, `chamvi.json`, `createApp({ model, providers })`).

`resolveModel(ctx, ref?)` gives tool code (`execute`, the tools factory, the effect hooks) a model: `ref`, else the run's agent model from the live registry, else the default. An object is returned as is; a string needs `models` (`resolveModel(): the model string "<ref>" needs a model resolver (EngineOptions.models).`) and a ref it cannot resolve is an `InvalidAgentDefinitionError` too, a tool error in `execute`. It reads the engine's models through the context mechanism, so `ToolContext` keeps its shape and a hand-built context throws `ContextNotProvidedError`.

`resolveContextWindow(agent, options)` is the window [compaction](/guide/context-management) works with: the agent's `context.contextWindow`, else the optional `contextWindow?(ref)` of the resolver for its model string; undefined when neither knows one, for `context: false` and for an agent that is no model agent. `checkAgentModel` checks a string `context.summaryModel` like the model itself. The defaults are exported as `DEFAULT_CONTEXT_THRESHOLD_PERCENT` (`0.9`) and `DEFAULT_CONTEXT_KEEP_RECENT` (`10`).

<<< ../../../core/src/model/types.ts#public{ts}

## Effect tools

```ts
function defineEffectTool<I, O, S extends StateSchema = StateSchema>(def: Tool<I, O, ToolContext<S>> & {
    execute: ToolExecuteFunction<I, O, ToolContext<S>>;
    contextSchema?: never;
    effectKey?: (input: I, ctx: ToolContext<S>, options: ToolExecutionOptions<ToolContext<S>>) => string;
    alreadyApplied?: (effectKey: string, input: I, ctx: ToolContext<S>) => Promise<O | undefined>;
}): EffectTool<I, O, S>;

function effectMarker(effectKey: string): string; // '<!-- chamvi:effect=<key> -->'

function wrapToolsForRun(
    tools: ToolSet,
    ctx: ToolContext,
    effects: Pick<EffectService, 'findOne' | 'save'>,
    options?: { allow?: (toolName: string) => boolean; hooks?: AgentHooks },
): ToolSet;

const EFFECT: unique symbol; // marks a tool as an effect tool
```

See [Effect Tools & Reconciliation](/guide/effect-tools).

## Approvals

```ts
function approve(ctx: ToolContext, request: ApprovalRequestInput): Promise<ApprovalDecision>; // inside a tool call only

function answeredApproval(ctx: Pick<ToolContext, 'run'>): Promise<{ title: string; body?: string } | undefined>; // what the owner was shown

const DEFAULT_APPROVAL_TIMEOUT_MS: 86_400_000; // 24 hours
const APPROVAL_TIMEOUT_MAX_MS: 2_147_483_647;
const APPROVAL_OPTIONS_MAX: 20; // @chamvi/core-kit
const APPROVAL_OPTION_ID_PATTERN: RegExp; // /^[A-Za-z0-9@][\w.:/@+-]{0,127}$/
const APPROVAL_OPTION_LABEL_MAX_LENGTH: 200;
const APPROVAL_OPTION_DETAIL_MAX_LENGTH: 20_000;
const APPROVAL_OPTIONS_DETAIL_MAX_LENGTH: 100_000; // all details of one request
```

<<< ../../../core-kit/src/domains/approval/types.ts{ts}

<<< ../../../core/src/approval/types.ts{ts}

`approve()` outside a tool call, or in a streaming tool's body, throws `InvalidRunStateError`; a `timeoutMs` that is no positive integer up to `APPROVAL_TIMEOUT_MAX_MS` is a `ValidationError`, as are options outside the limits above (see [Offering options](/guide/approvals#offering-options)). `ChannelHandle.approve()` is the same with the request delivered through the channel. `answeredApproval()` returns the request behind the last answered `approve()` of the tool call, never one the outbound gate or a tool limit asked ([when to compare it](/guide/approvals#what-the-owner-was-shown)). The agent hooks (`AgentHooks`, `ToolCallInfo`) are on `AgentDefinition` above. See [Approvals & Hooks](/guide/approvals).

## Dispatch

```ts
const agent: AgentSubscriber; // agent.on(options?): a role of the channel 'agent'
function agentChannel(): IChannel; // name 'agent', no in, no out
function dispatch(ctx: ToolContext, input: DispatchInput): Promise<DispatchResult>; // the own agent
function dispatchTo(ctx: ToolContext, input: DispatchToInput): Promise<DispatchResult>; // another agent
function waitForDispatch(ctx: ToolContext, run: string | DispatchResult, options?: DispatchWaitOptions): Promise<DispatchOutcome>;
function waitForDispatch(ctx: ToolContext, runs: Array<string | DispatchResult>, options?: DispatchWaitOptions): Promise<DispatchOutcome[]>;
function normalizeWaitPoint(raw: Record<string, unknown>): WaitPoint; // for repositories: a legacy approval gets its id
function waitIdOf(waiting: WaitPoint | undefined): string | undefined; // id, else approvalId
function dispatchTools(options: DispatchToolsOptions): ToolSet; // dispatch_<role>, dispatch_<agent>_<role>

const DEFAULT_DISPATCH_ROLE: 'default';
const DEFAULT_DISPATCH_MAX_DEPTH: 1;
const DISPATCH_DEPTH_MAX: 8; // @chamvi/core-kit
const DEFAULT_MAX_DISPATCHES_PER_RUN: 100;
const DEFAULT_DISPATCH_WAIT_TIMEOUT_MS: 86_400_000; // 24 hours
```

`AgentSubscriptionOptions`, `AgentSubscriber`, `DispatchInput`, `DispatchToInput`, `DispatchOutcome`, `DispatchWaitOptions` and `DispatchToolsOptions` (`DispatchHost`, `DispatchRunSnapshot`, `DispatchWaitRecord`, `RoleToolInput` and `DispatchToolTarget` are internal):

<<< ../../../core/src/dispatch/types.ts{ts}

`dispatch()`, `dispatchTo()` and `waitForDispatch()` run inside a tool call (or a simple agent's `run()`) only (`InvalidRunStateError` elsewhere; `waitForDispatch()` also in a streaming tool's body). A missing role, a caller not in `from`, a too deep child, the per-run limit, an invoker without `chamvi_agent_run` for the target, a held concurrency key and a run this run did not dispatch are `ValidationError` tool errors (a simple agent's run fails instead); a reached `budget.maxSubtreeTokens` is a `BudgetExceededError` tool error. `dispatchTools()` throws `InvalidAgentDefinitionError` for no role, a bad name, a name over 64 characters, a role listed twice or a bad `wait`. See [Dispatch](/guide/dispatch) and [Generated dispatch tools](/guide/dispatch#generated-dispatch-tools).

## State

```ts
function createAgentState<S extends StateSchema = StateSchema>(
    agent: string,
    schema: S | undefined,
    state: Pick<StateService, 'findOne' | 'set' | 'findDocuments' | 'upsertDocument' | 'deleteDocument'>,
): IAgentState<S>;

function createStateTools<S extends StateSchema>(schema: S): ToolSet; // the tools read context.state
```

<<< ../../../core/src/state/types.ts{ts}

See [Agent State](/guide/state).

## Clock

```ts
const systemClock: IClock;
```

<<< ../../../core/src/clock/types.ts{ts}

`now()` is wall time in epoch milliseconds. A `systemClock` timer keeps the process alive until its `unref()` is called; chamvi unrefs every timer of its own except the drain deadline, the `runJob()` poll and the shutdown and force-exit deadlines.

## Errors

`ChamviError`, `InvalidAgentDefinitionError`, `AgentNotFoundError`, `ChannelNotFoundError`, `ContextNotProvidedError`, `InvalidRunStateError`, `RunNotFoundError`, `ArtifactNotFoundError`, `BudgetExceededError`, `TimeoutError`, `CrashLimitError`, `FatalToolError`, `IncompleteResponseError`, `ModelStalledError`, `ToolNotAllowedError`, `ToolDeniedError`, `LeaseLostError`, `SandboxError`, `ValidationError` and `ErrorCode`:

<<< ../../../errors/src/constants.ts{ts}

See [Errors](/guide/errors) for when each is thrown.

`errorClassName(error)` returns the class name of an error, at most 64 characters, and `unknown` for something that is no error: what a log line or a status may show of an unexpected error, whose message and settable `name` may quote a value.
