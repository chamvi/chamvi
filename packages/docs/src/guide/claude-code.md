# Claude Code

An agent can hand a whole coding task to [Claude Code](https://code.claude.com/docs): the CLI works in the run's [workspace](/guide/workspaces) on its own, and the agent gets a status, a summary and the diff back. The workspace never holds your provider key.

Two packages do this: `@chamvi/coding-claude-code` runs the CLI, `@chamvi/model-gateway` gives it a model.

## Setup

```bash
npm install @chamvi/coding @chamvi/coding-claude-code @chamvi/model-gateway @chamvi/sandbox @chamvi/sandbox-docker
```

<<< ../snippets/claude-code.ts#app{ts}

```bash
MODEL=claude/claude-opus-5-6
PROVIDER_CLAUDE_TYPE=anthropic
PROVIDER_CLAUDE_API_KEY=sk-ant-...

ENCRYPTION_KEYS="k1:<base64 of 32 random bytes>"
MODEL_GATEWAY_URL=http://host.docker.internal:3000

SANDBOX_PROVIDER=docker
SANDBOX_IMAGE=ghcr.io/chamvi/sandbox-claude-code:trixie
```

- The provider is any [model provider](/guide/models) of type `anthropic`: from env, `chamvi.json`, `createApp({ providers })` or the [dashboard](/guide/agent-settings). One given as an AI SDK object (`createApp({ models })`) does not work, since chamvi does not know its key.
- `MODEL_GATEWAY_URL` is the address of the app as a sandbox sees it, base path included. It defaults to `PUBLIC_URL` and `BASE_PATH`. In a container `localhost` is the container itself: the start warns about such a value.
- The image is `sandbox-dev` with a pinned version of the CLI.

## What a task returns

| `status` | Meaning |
|---|---|
| `done` | The CLI ended well and reported the task as solved |
| `stuck` | Everything else, with the reason in `summary`: it gave up, an error, a timeout, no more turns or tokens |

`diff` holds everything that changed since the checkout, in both cases. A long one is cut and names the log with the whole of it.

The changes stay in the workspace. A second `coding_task` continues on them, and so does a task that runs again after a crash.

## Limits

| Limit | Default | Change it with |
|---|---|---|
| Time | 30 minutes, and at most what the run has left | `budget.timeoutMs` of the agent. **Raise it: the default of a run is 15 minutes** |
| Model turns | 200 | `claudeCode({ maxTurns })` |
| Tokens | 10,000,000 | `claudeCode({ maxTokens })` |

Each turn sends the whole session again. Tokens read from the provider's cache count in full here, although the provider charges less for them.

The tokens of a task are added to the usage of the run. An agent with `budget.maxTokens` needs room for them.

## The model gateway

`modelGatewayModule()` serves two paths of the Anthropic API under the app's base path:

```
POST /model-gateway/<provider>/v1/messages
POST /model-gateway/<provider>/v1/messages/count_tokens
```

They take a **run token** in place of a key. A tool gets one from `issueRunToken()`, for one provider, a list of models and a number of tokens:

<<< ../../../model-gateway/test/fixtures/readme-example.ts{ts}

A token stops working when it is closed, when it expires, when its tokens are used and when its run is no longer `running`. No other route of the app accepts it. Every replica with the same `ENCRYPTION_KEYS` does.

- **Tokens are counted across replicas.** The last call, and calls in parallel, can pass the limit by at most their own `max_tokens`. A call the client gives up on counts as its input and its whole `max_tokens`.
- **A request is checked against allowlists.** Tools the client runs and inline images pass. Web search, MCP servers, files stored at the provider and URLs the provider would fetch do not.
- **Every refusal is a 403**, with the reason as text. More than 120 requests a minute with one token get a 429.

## Security

- Code in the workspace can read the run token, and spend its tokens while the task runs. It cannot read the key.
- The tools of the CLI run without chamvi's taint, effects and approvals. The workspace is the boundary: use a container provider, and keep credentials that can push out of it.
- The result [taints](/guide/tools) the run, since it is made of repository content. Review the diff, then push with an effect tool.
- A sandbox must reach the app's port for the gateway. That opens the whole port to it, `/metrics` and webhooks included. To avoid it, run a second app without agents, with `modelGatewayModule()` on the same database, providers and `ENCRYPTION_KEYS`, and point `MODEL_GATEWAY_URL` to that one.

## Terms of Claude Code

Claude Code is Anthropic's software. Whoever runs it accepts [Anthropic's terms](https://code.claude.com/docs/en/legal-and-compliance), also when it comes with the chamvi image. Use your own key for your own agents. Paying for the usage of your customers, or reselling it, needs an agreement with Anthropic.

## When it does not work

| `summary` or error | Reason |
|---|---|
| `The workspace image has no Claude Code` | `SANDBOX_IMAGE` is another image |
| `The run token is not valid for this request` | The run was cancelled, or the replicas have different `ENCRYPTION_KEYS` |
| `The run token has used all its tokens` | Raise `maxTokens`, or make the task smaller |
| `The model provider refused the configured key` | The key of the provider is wrong or has no access |
| `did not finish within ... minutes` | Raise `budget.timeoutMs`, or make the task smaller |
| `Connection refused` or another network error, after about 3 minutes | The sandbox does not reach `MODEL_GATEWAY_URL` |
