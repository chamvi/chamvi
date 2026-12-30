# Errors

Every error chamvi throws extends `ChamviError`, which extends ebec's `BaseError`. Each carries a `code`; the codes are exported as `ErrorCode`. `ChamviError`, `ErrorCode`, `ValidationError` and the generic HTTP errors (`BadRequestError`, `NotFoundError`, ..., `InternalError`) come from [`@chamvi/errors`](https://github.com/chamvi/chamvi/tree/master/packages/errors), which `@chamvi/app` re-exports; the engine errors below are in `@chamvi/core`. `httpStatusOf(error)` gives the HTTP status of an error (`ERROR_CODE_TO_STATUS` by code, else the built-in class), and `isChamviError()` and the `is<Name>Error()` guards also match an error that went through JSON.

| Class | `ErrorCode` | Code | Thrown when |
|---|---|---|---|
| `InvalidAgentDefinitionError` | `INVALID_AGENT_DEFINITION` | `invalid_agent_definition` | An agent or channel name, subscription id or cron expression is invalid; duplicate agent or channel names; a subscription to an unknown channel; a tool with `needsApproval` |
| `AgentNotFoundError` | `AGENT_NOT_FOUND` | `agent_not_found` | `dispatch()` for an agent the engine does not hold; `@chamvi/http` answers 404 |
| `AgentReplacedError` | `AGENT_REPLACED` | `agent_replaced` | `dispatch({ checked })` while the engine holds another agent object under the name (it was replaced after the caller's permission check); thrown before anything is stored, so a retry with the same idempotency key is safe; `@chamvi/http` answers 409 |
| `InvalidRunStateError` | `INVALID_RUN_STATE` | `invalid_run_state` | A run is not in the status an operation needs: resuming a run that is not waiting, cancelling a settled run, a store guard (`expectStatus`, `expectOwner`) that does not match; `approve()` outside a tool call or in a streaming tool's body; `emit()` outside a tool call |
| `RunNotFoundError` | `RUN_NOT_FOUND` | `run_not_found` | `resume()`, `cancel()`, `runService.update()` or `runService.findOneOrFail()` for an unknown run |
| `ArtifactNotFoundError` | `ARTIFACT_NOT_FOUND` | `artifact_not_found` | An execution cannot read an artifact its messages refer to (the run fails); `@chamvi/http` answers 404 with it for an unknown artifact |
| `BudgetExceededError` | `BUDGET_EXCEEDED` | `BudgetExceeded` | A run hit `maxSteps` or `maxTokens` while the model still wanted tools |
| `TimeoutError` | `TIMEOUT` | `Timeout` | An execution exceeded `timeoutMs` |
| `CrashLimitError` | `CRASH_LIMIT` | `crash_limit` | The process executing a run died or lost its lease `recoveryMaxCrashes` times (default 5): recovery fails the run instead of requeueing it ([Crash limit](/guide/recovery#crash-limit)) |
| `FatalToolError` | `FATAL_TOOL` | `FatalToolError` (or a custom code) | A tool decides the run must fail |
| `IncompleteResponseError` | `INCOMPLETE_RESPONSE` | `incomplete_response` | The model gave no complete answer and the run fails: its stream ended without a finish part, or (with [structured `output`](/guide/agents#structured-output)) the answer was cut off at the output token limit or the loop ended on a tool call nothing executed |
| `ModelStalledError` | `MODEL_STALLED` | `model_stalled` | A model call went silent for longer than the agent's [`modelTimeout`](/guide/budgets#a-model-that-goes-silent); the run fails and the message names the limit |
| `ToolNotAllowedError` | `TOOL_NOT_ALLOWED` | `tool_not_allowed` | A call to a tool the agent's `toolPolicy` refuses: recorded on the tool step for a model's call to it, and returned to the model for a pending call that runs after an approval; a tool error, the run goes on |
| `ToolDeniedError` | `TOOL_DENIED` | `tool_denied` | A gate refused a tool call, e.g. a `beforeToolExecution` hook after a denied [approval](/guide/approvals); the message is the gate's, a tool error, the run goes on |
| `ChannelNotFoundError` | `CHANNEL_NOT_FOUND` | `channel_not_found` | `ctx.channels.findOneOrFail()` named a channel the engine does not hold, or one without `out`; an approval delivery through a channel the engine no longer has (to `onError`) |
| `LeaseLostError` | `LEASE_LOST` | `lease_lost` | Reported to `onError` when an engine stops executing a run whose claim it lost (carries `runId`); a write to a [connection](/deployment/whatsapp#session-store) whose lease expired or was taken over, which writes nothing (carries `lock`, no `runId`) |
| `ConnectionHeldError` | `CONNECTION_HELD` | `connection_held` | Opening, deleting or [resetting](/guide/ui#when-stored-secrets-cannot-be-read) a connection whose lease another owner holds (carries `connection`); the WhatsApp connector shows `held-elsewhere` and retries |
| `DecryptionFailedError` | `DECRYPTION_FAILED` | `decryption_failed` | Sealed bytes do not open: a wrong or tampered value, or a data key wrapped under a key the keyring lacks (carries that `keyId`); the message never holds key material; http answers 409. A stored connection is then `failed` and [can be repaired](/guide/ui#when-stored-secrets-cannot-be-read) |
| `SandboxError` | `SANDBOX` | `sandbox_error` | A [workspace](/guide/workspaces) or its provider failed: a create, start or checkout (with git's stderr), a missing or oversized file, an unknown, expired or disposed workspace, a Docker or Kubernetes API error, a reached per-run workspace cap; a tool error, the run goes on |
| `ValidationError` (`@chamvi/errors`) | `VALIDATION` | `validation_error` | A state document fails its schema (carries `issues`); an invalid attachment at `dispatch()` or `artifacts.put()`; a final answer that still does not parse as the agent's [structured `output`](/guide/agents#structured-output) after two asks (the run fails); a workspace path, repository or ref the sandbox rules refuse (a tool error); an `emit()` without an address off the source channel (a tool error) |
| `PeerStartBusyError` | `PEER_START_BUSY` | `peer_start_busy` | A [peer](/guide/remote-agents) start while another replica counts a start of the same calling run and role (`maxPerRun`); nothing is written and a resend is safe; `@chamvi/http` answers 503 with `Retry-After: 1` |
| `RepositoryNotFoundError` | `REPOSITORY_NOT_FOUND` | `repository_not_found` | A repository `OrFail` query has no result; single run/artifact lookups use their specific not-found errors |

## Run errors

A failed run stores `{ code, message }` in `run.error`. For budget, timeout and fatal tool failures the code is the error's code. Any other thrown value gets its own `code` if it has a string one, else `Error`.

A run the registry cancelled stores why in `run.error` too (`AgentReplacedError` shares the `agent_replaced` code, but no run stores the error itself):

| `ErrorCode` | Code | Stored when |
|---|---|---|
| `AGENT_REPLACED` | `agent_replaced` | A folder change (a new revision) or a replaced agent without a revision cancelled the run while it was unsettled; or the run was dispatched with `checked` and its agent was replaced since (see [Many agents per engine](/guide/agents#many-agents-per-engine)) |
| `AGENT_REMOVED` | `agent_removed` | The agent was removed (its folder deleted) while the run was unsettled |

A [remote agent](/guide/remote-agents)'s stand-in that fails with its remote run stores the remote run's error; when the peer reports none, it stores `remote_failed` (`ErrorCode.REMOTE_FAILED`, no class).

A run cancelled on another replica keeps the reason once its owner settles it; a run that completes anyway ends without one. A user's cancel stores no error.

<<< @/snippets/errors.ts#run-error

## Errors without a caller

Some errors happen where nobody awaits: a lost lease, a failed approval message, a listener that throws, a failed recovery pass. They go to `onError(error, run?)`, by default `console.error`. Pass your logger. A `LeaseLostError` there is informational: another replica carries the run on.

<<< @/snippets/errors.ts#on-error

`@chamvi/peer` adds `PeerRequestError` (`peer_request`): a peer request (start, read, cancel, wake) that failed for now, a 5xx, a 429, a retryable 409 or a network error, with the peer's `Retry-After` of a 429 or 503 as `retryAfterMs`. The engine retries it until the remote run's deadline and reports a failed read to `onError`; a permanent refusal is a `ValidationError` instead (a refused start fails the stand-in at once).

`createEngine` stands for the engine of your app, built on the repositories every replica shares ([Database store](/repositories/database)); with [`@chamvi/app`](/guide/app) the app builds it.
