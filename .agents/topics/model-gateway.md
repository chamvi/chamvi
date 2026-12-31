# Model Gateway and Claude Code

Read before changing `@chamvi/model-gateway`, `@chamvi/coding-claude-code`, `AppToken.MODEL_UPSTREAM` or `images/sandbox-claude-code`.

- **The key stays in the app**: the gateway never gets it. `AppToken.MODEL_UPSTREAM` (`packages/app/src/models/upstream.ts`) sends a request to a named provider and adds base URL, key and headers itself: through the destination guard for a stored provider, never following a redirect, key and base URL cut out of refused answers. A provider given as an AI SDK object has no key to add and is refused.
- **Run token**: sealed claims under the app keyring with an AAD of their own, so any replica opens it and there is no table. Issued in process only (`issueRunToken(ctx)`), never by a route. Its `id` derives from run and tool call: a replay of that call shares the cap. Closing goes by the hash of the token instead, so closing one does not refuse the next of the same call.
- **Order of a request**: token, expiry, closed, provider of the path, run `running` without `cancelRequested`, rate per token, body limit, body rules, tokens used, forward. Nothing is read of the body before the token is good.
- **Every refusal is a 403**, a missing token and a refused provider key (upstream 401) included: Claude Code repeats a 401 until its timeout.
- **Allowlists** (`rules/constants.ts`): what they do not name is refused (paths, body keys, block types, sources, tools) or dropped (headers, betas), since a new vendor field could reach the operator's files or spend uncounted tokens. The parsed body is what is sent, not the received bytes (duplicate keys). They hold what the CLI version of the image sends: compare them when it changes.
- **Usage**: `LimitService` rows under the token id, input and output in scopes of their own. A call without its final usage counts as its input plus its whole `max_tokens`, else a client that disconnects early pays nothing. The count is written before the bytes that end the answer, so `usage()` after the CLI exited has it. Not in it: a call aborted a moment before.
- **No agent registry**: the module also runs in an app without agents on the same database and keyring (network isolation).

## Claude Code

- One `exec` per task. The token is the first line of stdin and goes into the environment of the CLI only: `exec` has no `env`, an argument shows in `ps`. Rejected: an env option on every provider.
- No `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB`: it needs bubblewrap, which breaks the CLI's `Bash` under the providers' capability set.
- `--bare` skips `CLAUDE.md`: `readRepositoryInstructions()` goes in through `--append-system-prompt-file`.
- `done` needs exit 0, `is_error: false` and a valid `structured_output`: an API error is a `subtype: "success"`.
- The timeout is what the run has left minus a margin for the diff, at most `EXEC_TIMEOUT_MAX_MS`. The token is closed before the usage is read and reported (`reportUsage()`).
- The CLI's tools bypass taint, effects and `approve()`: the workspace is the boundary, the result taints the run, pushing stays an effect tool.

## Module map

| Path | Purpose |
|------|---------|
| `model-gateway/src/token/` | `sealRunToken()`, `openRunToken()` (internal) |
| `model-gateway/src/rules/` | The allowlists, `checkRequest()`, the header filters (internal) |
| `model-gateway/src/usage/` | `UsageReader`, `meterStream()` (internal) |
| `model-gateway/src/gateway/` | `ModelGateway`: `issue()` and the route |
| `model-gateway/src/{context,module}/` | `issueRunToken()`, `provideModelGatewayContext()`; `modelGatewayModule()` |
| `coding-claude-code/src/backend/` | `claudeCode()`, the script, `readOutcome()` |

## Testing

`model-gateway/test/utils/app.ts` starts a real app (http server, engine, model settings) before a fake provider; `inRun()` rethrows what the work threw. The backend's specs run a shell script named `claude` on the local sandbox.
