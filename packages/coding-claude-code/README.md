<p align="center">
    <img src="https://raw.githubusercontent.com/chamvi/chamvi/master/.github/assets/logo.svg" alt="@chamvi/coding-claude-code" width="128" height="128" />
</p>

<h1 align="center">@chamvi/coding-claude-code</h1>

<p align="center">
    <b>Claude Code as a coding backend of chamvi agents.</b><br>
    An agent hands a whole task to the CLI in the run's sandbox and gets a diff back;<br>
    the sandbox never holds a provider key.
</p>

<p align="center">
    <a href="https://www.npmjs.com/package/@chamvi/coding-claude-code"><img src="https://img.shields.io/npm/v/@chamvi/coding-claude-code" alt="npm version" /></a>
    <a href="https://github.com/chamvi/chamvi/actions/workflows/ci.yml"><img src="https://github.com/chamvi/chamvi/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
    <a href="https://github.com/chamvi/chamvi/blob/master/packages/coding-claude-code/LICENSE"><img src="https://img.shields.io/npm/l/@chamvi/coding-claude-code" alt="License" /></a>
</p>

---

## Installation

```bash
npm install @chamvi/coding-claude-code @chamvi/coding @chamvi/model-gateway @chamvi/sandbox --save
```

ESM only, Node.js `>=26.0.0`. The packages above and `@chamvi/core` are peer dependencies.

It needs three things around it:

- `modelGatewayModule()` of [`@chamvi/model-gateway`](../model-gateway) in the app, with `ENCRYPTION_KEYS` and an address the sandbox reaches (`MODEL_GATEWAY_URL`);
- a model provider of type `anthropic`, by name: from the dashboard, `chamvi.json`, `createApp()` or env;
- a workspace image with the CLI: `ghcr.io/chamvi/sandbox-claude-code` (`SANDBOX_IMAGE`).

## Usage

```typescript
import { claudeCode } from '@chamvi/coding-claude-code';
import { codingTaskTools } from '@chamvi/coding';
import { defineModelAgent } from '@chamvi/core';
import type { ModelRef } from '@chamvi/core';
import type { IWorkspaceManager } from '@chamvi/sandbox';

export function createMaintainer(model: ModelRef, workspaces: IWorkspaceManager) {
    return defineModelAgent({
        name: 'maintainer',
        model,
        instructions: 'Check out the repository named in the payload and hand the work to coding_task. ' +
            'Answer with its summary, and say so when it is stuck.',
        tools: {
            ...workspaces.tools(),
            // the provider "claude" of the app, of type anthropic
            ...codingTaskTools(workspaces, claudeCode({ model: 'claude/claude-opus-5-6' })),
        },
        // a task takes up to 30 minutes, the default of a run is 15
        budget: { timeoutMs: 45 * 60_000 },
    });
}
```

## What happens

- The CLI runs once per task, headless, in the workspace of the run. It gets the task, the repository's `AGENTS.md` and `CLAUDE.md`, and a run token as its API key. The token is closed when the task returns.
- `done` means that the CLI ended well and reported so. Everything else is `stuck` with the reason: an error, a timeout, no more turns or tokens. The diff is there in both cases.
- A task takes at most 30 minutes, and no longer than the run has left. Raise the agent's `budget.timeoutMs`: the default is 15 minutes.
- Its tokens count for the run, so an agent with `budget.maxTokens` needs room for them.
- The CLI's own tools bypass chamvi's taint, effects and `approve()`. The workspace is the boundary: keep credentials that can push out of it, and push with an effect tool after a review of the diff.

## Options

| Option | Default | Purpose |
|---|---|---|
| `model` | required | `<provider>/<model id>` |
| `maxTurns` | `200` | Model turns of one task |
| `maxTokens` | `10_000_000` | Input and output tokens of one task. Each turn sends the session again, and tokens read from the provider's cache count in full |

The full page: [chamvi.dev/guide/claude-code](https://chamvi.dev/guide/claude-code).

## License

Made with 💚

Published under [Apache-2.0 License](./LICENSE).
