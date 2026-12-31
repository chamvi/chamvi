<p align="center">
    <img src="https://raw.githubusercontent.com/chamvi/chamvi/master/.github/assets/logo.svg" alt="@chamvi/cli" width="128" height="128" />
</p>

<h1 align="center">@chamvi/cli</h1>

<p align="center">
    <b>The chamvi command line: dev, build, start (and start --check), run-job, migrate, migration and connections for an app built with <a href="https://www.npmjs.com/package/@chamvi/app">@chamvi/app</a>.</b>
</p>

<p align="center">
    <a href="https://www.npmjs.com/package/@chamvi/cli"><img src="https://img.shields.io/npm/v/@chamvi/cli" alt="npm version" /></a>
    <a href="https://github.com/chamvi/chamvi/actions/workflows/ci.yml"><img src="https://github.com/chamvi/chamvi/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
    <a href="https://github.com/chamvi/chamvi/blob/master/apps/cli/LICENSE"><img src="https://img.shields.io/npm/l/@chamvi/cli" alt="License" /></a>
</p>

---

## Installation

```bash
npm install @chamvi/app @chamvi/cli ai
npm install --save-dev tsdown   # for chamvi build and a TypeScript entry
```

## Usage

An app is one entry, `src/index.ts`, whose default export is `createApp()` from [@chamvi/app](https://www.npmjs.com/package/@chamvi/app):

```ts
import { createApp } from '@chamvi/app';
import { echo } from './agents.ts';

export default createApp({ agents: [echo] });
```

`package.json` scripts:

```json
{
    "type": "module",
    "scripts": {
        "dev": "chamvi dev",
        "build": "chamvi build",
        "start": "chamvi start"
    }
}
```

`chamvi dev` transforms the sources with the engine and the `tsconfig.json` that `chamvi build` (tsdown) bundles with, so both compile the same syntax (see [TypeScript entries](#typescript-entries)); Node resolves the imports, so relative imports carry `.ts` and tsconfig `paths` are not applied. The template `tsconfig.json`:

```json
{
    "compilerOptions": {
        "target": "ES2023",
        "module": "NodeNext",
        "moduleResolution": "NodeNext",
        "strict": true,
        "skipLibCheck": true,
        "verbatimModuleSyntax": true,
        "allowImportingTsExtensions": true,
        "erasableSyntaxOnly": true,
        "noEmit": true
    },
    "include": ["src", "test"]
}
```

## Commands

`chamvi <command> [args] [flags]`, plus `--help` and `--version`. Every command takes `--entry <path>`.

| Command | Arguments and flags | Does |
|---------|---------------------|------|
| `dev` | `--entry` | Runs `node --watch [--env-file-if-exists=.env] <cli> start --dev --entry <source entry>`: restarts on a change of the entry, its imports or `.env` (Node watches the env file itself, so no `--watch-path` is needed). The env flag is passed only when `.env` exists at start (on Linux, `node --watch` fails on a missing env file), so a `.env` created later needs a restart of `chamvi dev` |
| `build` | `--entry`, `--out-dir <dir>` (default `dist`) | Bundles the entry with tsdown into `<out-dir>/index.mjs` plus its source map: ESM, `node26`, every `dependencies` and `peerDependencies` package external, the app's own modules inlined. The out dir is emptied first, so one that is the project folder or above it, holds the entry, or holds anything but `.mjs` and `.mjs.map` files exits 2 |
| `start` | `--entry`, `--check` | Starts the app: store (and migrations), engine and its channels (cron among them), then HTTP. `--check` runs the same start path up to the start (`app.check()`: config, store connection, model settings, every module, the agent folders' load and checks) and exits, writing nothing to the store (no migration, revision marker or cancel), serving nothing, running nothing: `chamvi: start check passed` on stdout and exit 0, each agent folder issue on its own stderr line and exit 2, a configuration error exit 2, a store failure (unreachable, pending migrations with `MIGRATE=false`) exit 1; with the default `MIGRATE=true` a start would apply them, so pending migrations pass. It needs what a start needs (`TOKENS`, provider keys), so run it in CI with the production or staging env. See [Pick a Model](https://chamvi.dev/guide/models) |
| `run-job` | `<agent>`, `[subscriptionId]`, `--entry` | Fires one cron subscription once and waits for its run (a Kubernetes CronJob; no channel is started); `subscriptionId` defaults to the agent's only cron subscription |
| `migrate` | `--entry` | Migrates the Postgres store (`DATABASE_URL` required) |
| `migration` | `<generate\|run\|revert\|status\|drift>`, `--database <name>`, `--name <Name>`, `--entry` | The migrations of an app's database module, or of chamvi's own store with `--database store`: `generate` (in the throwaway database `MIGRATION_DATABASE_URL`, refused when it names `DATABASE_URL`'s database), `run`, `revert`, `status` (exit 1 with pending migrations) and `drift` (exit 1 on drift) on `DATABASE_URL`; see the [CLI reference](https://chamvi.dev/reference/cli#migrations) |
| `connections` | `rewrap`, `--entry` | Wraps the data key of every stored connection under the first key of `ENCRYPTION_KEYS`, so an older key can be removed (exit 1 when one does not open); see [key rotation](https://chamvi.dev/deployment/replicas#encryption-keys) |

The entry is `--entry`, else for the source commands (`dev`, `build`, `start --dev`) the `package.json` field `"chamvi": { "entry": "<path>" }`, else `src/index.ts`. The built commands (`start`, `run-job`, `migrate`) never read that field and default to `dist/index.mjs`, so an image built from a repository that sets it still starts; a `.ts` entry passed to them loads through the [TypeScript hooks](#typescript-entries) too. With none of them (no `--entry`, no `chamvi.entry`, no default file), `dev`, `start`, `run-job` and `migrate` run the default app, `createApp({})` configured by env alone, with its agents from `./agents` (or `AGENTS_DIR`), and say so on stderr; `build` exits 2 (nothing to build). A missing `dist/index.mjs` beside a `src/index.ts` still exits 2 with the build hint.

`chamvi dev` runs `start --dev`: the source entry, `.env` from the working directory (never overriding a set variable), memory repositories unless `DATABASE_URL` is set and, without another authenticator, one random `*` token, logged with a warning, and shorter timeouts (`DRAIN_TIMEOUT_MS` 5000, `FORCE_EXIT_MS` 15000).

## TypeScript entries

`dev` (through `start --dev`), `start` (also with `--check`), `run-job` and `migrate` load a TypeScript entry (`.ts`, `.mts`, `.cts`) through a `module.registerHooks()` pair registered once per process before the import: every TypeScript file outside `node_modules` the entry loads is transformed with rolldown's `transformSync`, taken from the tsdown `chamvi build` uses, with an inline source map. A JavaScript entry (the built `dist/index.mjs`) registers nothing and needs no tsdown.

- The transform reads the nearest `tsconfig.json` at or above the working directory, the file `chamvi build` (tsdown) finds; without one, rolldown's defaults apply (no decorators). Restart `chamvi dev` after changing it: `node --watch` does not follow the tsconfig.
- The app's `package.json` needs `"type": "module"` (or the file the extension `.mts`) for syntax Node cannot strip (an `enum`, a decorator): otherwise Node strips the file itself before the transform and fails with `ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX` (`TypeScript enum is not supported in strip-only mode`). The template's `erasableSyntaxOnly` makes the typecheck reject an `enum`: remove that setting to use one.
- Node resolves every import, so tsconfig `paths` are not applied (an alias import fails with `ERR_MODULE_NOT_FOUND`); use relative imports or `package.json` `imports`.
- Decorators (a `@routup/decorators` controller) need `"experimentalDecorators": true`; without it the import fails with `SyntaxError: Unexpected token 'export'` and no file name (a built `dist/index.mjs` fails the same way at start). `"emitDecoratorMetadata": true` with `import 'reflect-metadata'` as the entry's first import is the app's choice (TypeORM entities that omit their column types need it).
- tsdown must be installed to load a TypeScript entry: without it the command exits 2 (`The entry is TypeScript: install tsdown ^0.23.9 to load it.`). A built entry needs nothing.
- Files of an agents folder (`AGENTS_DIR`) are loaded by locter's transpiling module reader and cannot use decorators.
- `@oxc-project/runtime`, the helpers the transformed code imports, is a dependency of the CLI.

## Exit codes

| Code | When |
|------|------|
| `0` | Success: a clean stop, a built bundle, a migrated store, a `start --check` without issues; `run-job` for a completed, waiting, skipped, queued-behind-an-approval or signal-interrupted run |
| `1` | Runtime failure: a start, check, build or migrate error (a store unreachable or with pending migrations), a failed or cancelled job, a forced exit |
| `2` | Usage or configuration: an unknown command or flag, an entry that is missing or no chamvi app, missing or invalid env (named, its value never echoed), model settings with an issue, an agent with no model and no default or a model string whose provider is not configured or whose package is missing, a `start --check` that found an agent folder issue |

The CLI sets `process.exitCode` and lets Node exit; it calls `process.exit()` only for a forced exit.

## Signals

`start` and `run-job`:

- The first SIGTERM or SIGINT stops the app (`/readyz` 503, HTTP close, engine drain (channels stop first) up to `DRAIN_TIMEOUT_MS`, store close), then exits 0, or 1 when the stop reported an error.
- A second signal exits 1 at once. A signal within 1 s of the first counts as the same one, since `npm run dev` and `npm start` deliver one Ctrl-C twice (npm forwards SIGINT to the script while the terminal signals the whole group).
- `FORCE_EXIT_MS` (default 90000) after the first signal, a stop still running exits 1.

`migrate`, `migration` and `connections` install no handlers: Node's default ends them.

On Kubernetes keep `preStop + FORCE_EXIT_MS < terminationGracePeriodSeconds`. With a 5 s `preStop` sleep and a grace period of 120 s the worst case is 5 + 30 (drain) + 5 (close) + 30 (workspaces) = 70 s, the forced exit comes at 95 s and SIGKILL at 120 s.

`chamvi dev` runs its child in a process group of its own, so a terminal Ctrl-C reaches only the CLI, which forwards that one signal (the app then stops once, instead of getting the terminal's SIGINT plus the one `node --watch` forwards). SIGHUP (the terminal closed) and the CLI's own exit stop the child with SIGTERM, and the child's stdin is a pipe only the CLI writes: when the CLI dies without its exit hook (SIGKILL, the OOM killer), the pipe closes and the app ends the whole group, so it never outlives the CLI. The exit code is the child's, 0 when it ended by a forwarded signal.

## License

Published under [Apache License 2.0](./LICENSE).
