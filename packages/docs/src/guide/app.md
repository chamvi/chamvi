# Apps & Modules

An agent repository is one entry file: `export default createApp({ agents, modules })`. [`@chamvi/app`](/reference/app) boots config, store, engine, channels and HTTP from environment variables and shuts them down in order; [`@chamvi/cli`](/reference/cli) turns that into a process with `chamvi dev | build | start | run-job | migrate`, signals and exit codes.

```bash
npm install @chamvi/app @chamvi/cli ai @ai-sdk/anthropic typeorm pg
npm install --save-dev tsdown   # for chamvi build and a TypeScript entry
```

`@chamvi/app` is a library without process concerns: it registers no signal handlers, never calls `process.exit` and reads no argv. Everything about the process lives in the CLI.

## The entry

<<< @/snippets/app.ts#entry

- The entry is `src/index.ts`. `dev`, `build` and `start --dev` take `--entry`, else the `package.json` field `"chamvi": { "entry": "<path>" }`, else `src/index.ts`. The built commands (`start`, `run-job`, `migrate`) default to `dist/index.mjs` and never read that field. Without any entry file the commands run the default app, `createApp({})`, whose agents come from `./agents`: a folder of [agent folders](/guide/agent-folders) is a complete app.
- `createApp()` is synchronous and side-effect free: no env read, no I/O, no provider import. Everything happens in `start()`, `runJob()` and `migrate()`, which the CLI calls.
- An entry whose default export is not an app (checked with `isApp()`, which also recognizes an app of another installed copy) makes the CLI exit 2.
- `@chamvi/app` re-exports `@chamvi/core`, `@chamvi/access` (`Permission`, `can`, `canSome` and the binding types, see [Permissions and authup](/guide/permissions)) and the common part of `@chamvi/http` (the `Authenticator`, `Principal`, `HttpRoute*` and `StaticToken` types, the [controller](/guide/controllers) helpers), so an agent repository imports one package.

`dev` transforms the source with the engine and the `tsconfig.json` that `build` bundles with (tsdown), so both compile the same syntax; Node resolves the imports, so relative imports carry `.ts` and tsconfig `paths` are not applied. Decorators need `experimentalDecorators` in that `tsconfig.json`, see [TypeScript entries](/reference/cli#typescript-entries). The template `tsconfig.json`:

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

## Env variables

An env variable is named after what it configures. chamvi's own settings have no prefix (`MODEL`, `TOKENS`, `PUBLIC_URL`, `MAIL_ACCOUNTS`, `SANDBOX_PROVIDER`), a setting for an external system carries that system's name (`AUTHUP_URL`, `GITHUB_APP_ID`, `DISCORD_TOKEN`, `OPENCLAW_BASE_URL`, `ANTHROPIC_API_KEY`), and conventional names keep their meaning (`PORT`, `HOST`, `DATABASE_URL`, `NODE_ENV`).

## Models

An agent's `model` is optional: without one it uses the app's default (`MODEL`, `chamvi.json` or `createApp({ model })`). Model strings `'<provider>/<model id>'` resolve through the providers the app declares (env, `chamvi.json`, `createApp({ providers })`), never through the Vercel Gateway or the AI SDK's global provider; `chamvi start --check` checks them before a deploy. See [Pick a Model](/guide/models).

## Modules

Modules are [orkos](https://github.com/tada5hi/orkos) `IModule`s on an [eldin](https://github.com/tada5hi/eldin) container, unwrapped. Nine built-in modules are always there; listing a module with a built-in's name (`ModuleName`) replaces it, which is also how you configure one (`storeModule({ dataSource })`, `httpModule({ cors })`). A module can bring sub-modules in `modules`: each is a module of the app like any other, so list it in `dependencies` when the module needs it first. Two modules of one name, a built-in's included, throw `InvalidAgentDefinitionError` from `createApp`.

| Module | Does |
|---|---|
| `configModule()` | Reads every variable once ([environment](/reference/app#environment)) and registers the config, the clock and the JSON line logger |
| `storeModule()` | The database repositories over `DATABASE_URL`, migrated unless `MIGRATE=false`; without `DATABASE_URL` memory repositories (warned outside dev). The app builds every service from the registered repositories, plus the `store-purge` component: hourly `purgeExpired()` of the lock, idempotency and limit services (also on memory). A module of the same name that registers the repository tokens replaces it |
| `staticTokensModule()` | The `staticTokens()` authenticator from `TOKENS` |
| `engineModule()` | Reads the [model settings](/guide/models) (env, `chamvi.json`, code) into the default model and the provider resolver, builds the `Engine` (which checks every agent's model) with every contributed channel (`AppToken.CHANNELS`) and starts it, which starts the channels |
| `agentsModule()` | Loads the [agent packages](/guide/agent-packages) (createApp's specifiers, `chamvi.json`, `AGENTS`) and the [agent folders](/guide/agent-folders) of `AGENTS_DIR` (else `./agents` when it exists) before the engine starts and watches the folders (the `agents-watcher` component; a package whose skill preparation failed retries in `agents-packages`); an app with no agent at all starts with a warning |
| `connectionsModule()` | Polls the stored [connections](/guide/ui#when-a-saved-change-applies) every `CONNECTIONS_POLL_MS` and calls the reload hook of the ones that changed (the `connections-watcher` component, in start mode only) |
| `componentsModule()` | Runs every [component](#background-components) (`AppToken.COMPONENTS`) in start mode, after the engine and before the server listens, and stops them in the `stopping` phase, before the drain |
| `schedulerModule()` | The `cron` channel (`cronChannel()` from `@chamvi/channel-cron`); `SCHEDULER=false` leaves firing to Kubernetes CronJobs and `chamvi run-job` (`cron.on()` subscriptions still validate) |
| `httpModule()` | The `http`, `mcp` and `webhook` channels, `createHttpApp()` with every contributed route and authenticator, mounting every contributed channel with an `in` at `/channels/<name>`, the graceful shutdown, `serve()` on `HOST`:`PORT` |

An app's own tables live in a [database module](/guide/database) (`databaseModule()` of `@chamvi/app`): its own data source on the same `DATABASE_URL`, its own migrations, never chamvi's store.

The optional modules ship with the package they configure, on its `/module` subpath (`@chamvi/app` is an optional peer there, and the package's main entry never imports it), so install the feature package of each one you use. Each factory reads and checks its variables **when it is called**, that is when the entry is imported, so a malformed one fails before the app starts. The modules of a [connection page](/guide/ui#connection-pages) (`githubModule()`, `toolMailModule()`, `toolCalendarModule()`) resolve their connection in `setup`, from the env and the connection store; one not configured starts idle and its tools report it. `sandboxModule().manager` exists at once; `githubModule().app` is a facade at once, bound when the factory finds a complete env, else in `setup` (until then each use throws `ConnectionNotConfiguredError`); `knowledgeModule().knowledge` exists once `setup` built it. Each module also **provides its instance on the engine** before it starts, so a tools factory injects it per execution with the package's `inject*Context(ctx)` (see [Context](/guide/tools#context-shared-instances-for-tools)); a channel a module contributes is reached with `ctx.channels.findOne(name)`:

<<< @/snippets/app-modules.ts#modules

| Factory | Entry | Contributes | Context |
|---|---|---|---|
| `githubModule()` | `@chamvi/github/module` | `.app` (`IGithubApp`), the `github` channel: signed deliveries at `/channels/github`, comments out | `injectGithubContext(ctx)`, `ctx.channels.findOne('github')` |
| `sandboxModule()` | `@chamvi/sandbox/module` | `.manager` (`IWorkspaceManager`), attached on start, closed after the engine drained | `injectSandboxContext(ctx)` |
| `openclawModule()` | `@chamvi/channel-openclaw/module` | the `openclawChannel()` named `openclaw` (out only) | `ctx.channels.findOne('openclaw')` |
| `uiModule()` | `@chamvi/ui/module` | the [dashboard](/guide/ui) at `<basePath>/ui` | |
| `knowledgeModule({ collections?, repository?, owner?, embeddingModel?, routes? })` | `@chamvi/knowledge/module` | `.knowledge` (`IKnowledge`): the declared and [managed](/guide/knowledge#managed-collections) knowledge collections, indexed in the background once the app started; the REST routes under `<basePath>/knowledge` | `injectKnowledgeContext(ctx)` |
| `vectorStoreModule({ url? })` | `@chamvi/store-db-vector` | the knowledge collections in PostgreSQL with pgvector (the database `vector`, its own migrations), the repository `knowledgeModule()` uses when it gets no `repository` of its own ([Storage](/guide/knowledge#storage)) | |
| `toolMailModule({ accounts?, env? })` | `@chamvi/tool-mail/module` | one read-only IMAP client from `MAIL_ACCOUNTS` and `MAIL_<ID>_PASSWORD`, logged out after the engine drained | `injectMailContext(ctx)` |
| `toolCalendarModule({ accounts?, timezone?, fetch?, env? })` | `@chamvi/tool-calendar/module` | one read-only CalDAV client from `CALENDAR_ACCOUNTS`, `CALENDAR_<ID>_PASSWORD` and `CALENDAR_TIMEZONE` | `injectCalendarContext(ctx)` |
| `authupModule()`, `oidcModule(options)` | `@chamvi/app/authup` | the `authup()` and `oidc()` authenticators, after the static tokens; `authupModule()` reads the permission catalog and chamvi's realm with its own client (see [Permissions and authup](/guide/permissions#authup)) | |
| `consoleChannelModule({ name?, write? })` | `@chamvi/app` | the `consoleChannel()` named `console` (out only) | `ctx.channels.findOne('console')` |

Channel names are unique per app, so `openclawModule()` beside `openclawModule({ name: 'ops' })` contributes two channels (`ctx.channels.findOne('ops')`); two channels of one name fail the setup with `InvalidAgentDefinitionError`. `@chamvi/app/authup` stays in the app package, since `@chamvi/http` cannot depend on `@chamvi/app`.

With `PUBLIC_URL` set, the GitHub and OpenClaw modules link approvals to the dashboard: `<PUBLIC_URL><basePath>/ui/approvals?run=<runId>&approval=<approvalId>`, without a token. A missing required variable throws `InvalidAgentDefinitionError` naming it, from the factory or, for a module that also reads the connection store, from `setup` (a GitHub module with nothing set starts idle instead); no message ever echoes a value.

`TIMEZONE` (an IANA zone such as `Europe/Berlin`, default `UTC`) sets the zone `utilityTools()` from `@chamvi/tool-utils` reads dates in; it is read when the factory is called, and an invalid zone throws `InvalidAgentDefinitionError`. It is optional and needs no module.

## Setup contributes, onReady consumes

orkos sets every module up in dependency order, then calls every `onReady`. chamvi splits the work along that line:

- In **`setup`**, a module registers what it contributes on the container's collection tokens: `AppToken.HTTP_ROUTES`, `HTTP_CONTROLLERS` and `OPENAPI_DOCUMENTS` ([Controllers](/guide/controllers)), `CHANNELS`, `COMPONENTS` ([background components](#background-components)), `AUTHENTICATORS` (with an `order`, lowest first), `LIFECYCLE_HOOKS` and `AGENT_CHECKS` (an `(agent) => void` that throws `InvalidAgentDefinitionError` for a folder agent the module could not serve, run before the agent is registered).
- In **`onReady`**, the consumers build: the engine module collects the channels, the http module the routes, the controllers (their factories run here), the authenticators and the channels it mounts.

So a contribution never depends on module order. A module that resolves `ENGINE` or `SERVER` in its own `onReady` lists that module in `dependencies`. Nothing starts in `onReady`: the engine and the http module register start steps, which the app runs (the engine with its channels, then the components, then the `started` hooks and listening) only once every module's `onReady` ran, user modules included. So a configuration error any of them finds starts nothing: no queued run of the shared store executes on a replica that then exits 2.

## Start and stop

`app.start()` resolves once the server listens, so `/readyz` turns green only after everything runs:

1. config
2. store (and the migrations, advisory-locked, so every replica may run them)
3. every `onReady`: the engine is built with every contributed channel, the [agent folders](/guide/agent-folders) are loaded into it, the HTTP app is built, nothing runs yet
4. `engine.start()`: recovery, then every channel's `start()` (the cron schedule among them)
5. the [components](#background-components) (the store purge, the agents dir watcher, the connections watcher, the knowledge poll, your own), then the `started` hooks
6. `serve()` on `HOST`:`PORT`, listening last

`app.stop()` is memoized and also stops a start still setting up (which then never listens):

1. `/readyz` answers 503, then `READINESS_DELAY_MS` (0)
2. the `stopping` hooks, in setup order: the components stop among them, up to `DRAIN_TIMEOUT_MS` (a component that does not stop in time is logged and `stop()` rejects)
3. the app's closers (SSE streams, MCP waits)
4. `server.close()`
5. `engine.drain()`: every channel's `stop()` first, then the runs get what remains of the same `DRAIN_TIMEOUT_MS` (30 s) budget, which began with the components' stop: the two together never take longer than one timeout
6. up to `CLOSE_TIMEOUT_MS` (5 s) for the close, then `server.close(true)`
7. the workspace manager closes (with `sandboxModule`, up to 30 s)
8. the database modules' data sources (after the `drained` hooks) and the store's data source are closed

Every teardown error is logged and passed to the module's own `onError`, the other modules still tear down, and `stop()` then rejects with `app_stop_failed` (the CLI exits 1). An app runs one lifecycle: a second `start()`, `runJob()` or `migrate()` rejects with `app_in_use`.

`runJob({ agent, subscription? })` builds config, store and engine (with the folder agents, loaded once), starts no channel and no HTTP, fires the cron subscription once through [`runJob()`](/guide/scheduler) and tears down. `migrate()` only migrates the store and every [database module](/guide/database); it fails without `DATABASE_URL`.

## Background components

A job that runs beside the engine, such as a poll or a periodic cleanup, is a [hubwire](https://github.com/tada5hi/hubwire) component contributed to `AppToken.COMPONENTS` as `{ name, component }`. The components module runs them as one group, in start mode outside a check only: they start in contribution order (the order the modules set up, which follows their dependencies, not the order of the module list) after `engine.start()` and before the server listens (a failing `start()` fails the app start and stops the ones already started), and stop in the `stopping` phase, before the drain (a module set up before the components module runs its `stopping` hook first). Names follow the agent-name rule and are unique; a bad or duplicate name throws `InvalidAgentDefinitionError`. A `useFactory` contribution is built in the components module's `onReady`, so before the `onReady` of any module set up after it: resolve only what `setup` registered. Add `hubwire` to your app's dependencies:

<<< @/snippets/app-component.ts#component

Each component's last success, last error, last pass and a pass in flight are listed by [`GET /components`](/guide/http#routes) and on the dashboard's Components page, together with the channels that report a status (the `cron` channel).

## Writing a module

The module contract comes from the main entry of `@chamvi/app`: `AppToken`, `ModuleName`, `AppContext`, `ILifecycleHook`, the env readers and the orkos `IModule` and eldin `IContainer` types, so a module needs no direct orkos or eldin import. A module that shares an instance with tools provides it in the `engineCreated` hook and exports an `inject*` function next to it, keeping its key internal:

<<< @/snippets/app-module.ts#module

- **Hooks** (`LIFECYCLE_HOOKS`): `engineCreated(engine)` before `engine.start()` (the place for `engine.provide()`; a throwing hook, such as a second value for one key, is logged through `context.report()` and the app still starts), `started()` after `engine.start()` (channels started), before the server listens, `stopping()` first in the shutdown, before the drain stops the channels, `drained()` after the engine drained and before the store closes.
- **Failures:** orkos never tears down a module whose `setup` threw, so such a `setup` closes what it opened before rethrowing. A module whose `onReady` threw is torn down, so `teardown` tolerates state that `onReady` never built.
- **Stopping:** `AppToken.CONTEXT` holds the lifecycle's `signal`, aborted once `stop()` is called; `throwIfStopped(context)` before a long step keeps a stopped start from going on. `context.report(error)` logs an error and, during `stop()`, makes it reject.
- **Modes:** `AppToken.CONTEXT` holds the `mode`: `start` builds everything, `job` (`runJob`) config, store and engine, `migrate` only config, store and the database modules. A module that resolves `ENGINE` in `onReady` returns early in `migrate` mode, as the sample does, or `chamvi migrate` fails.
- **Testing:** `createModuleHarness({ modules, env?, agents?, clock? })` from `@chamvi/app/testing` runs the real module lifecycle (setup, `onReady`, the start steps) of the modules you list, built-ins included, without `start()` and a port: `harness.container` resolves what a module contributed, `harness.reported` holds every `context.report()` call, `harness.stop()` tears down. Components run only when the harness lists `componentsModule()` (a module whose work is a component, such as knowledge indexing, does nothing without it). The feature packages test their own modules with it.
- **Dependencies:** `dependencies` name modules the app registers (`{ name, optional: true }` for one it may lack). A missing one, a cycle or a version mismatch throws `InvalidAgentDefinitionError` from `start`, `runJob` and `migrate` before any module set up (the CLI exits 2).

## Connections that reload

A module that takes a connection from the store can apply a saved change without a restart. It offers a hook, `ConnectionReload` of `@chamvi/core` (`(signal: AbortSignal) => Promise<void>`), and the connections module calls it when the stored row is not the loaded one:

- **One connection**: `reload` on the declared connection, beside its `test`. Leave it out when the connection is not `editable`.
- **A type with several accounts** (`multiple`): `reload` on the `IConnectionTypeProvider`, for the whole account set. `loadConnectionAccounts()` of `@chamvi/app` builds it when its spec has `apply(accounts)`: it loads the accounts again and hands over the usable ones. When `apply` rejects, it is called again with an empty list, which it must accept, and the accounts are listed `incomplete`.

What the hook promises:

- Calls for one connection (or one account set) never overlap. A change saved during a reload is found by a later poll.
- Once it resolves, `connections()` returns `resolved`, `loadedRevision` and `loadedGeneration` of the row it read, both unset when the row is gone. A hook that resolves without that is given up until the next save, and the connection says `restartRequired`.
- **A refused value does not reject.** List the connection as `incomplete` or `failed` with a `reason` that holds no value, and stop using the old values.
- **A rejection means the store could not be read or `signal` aborted.** The hook is called again on the next poll, also after five failures in a row, from when on the connection says `restartRequired` until one succeeds. The signal aborts after 60 seconds and when the app stops; hand it to `readStoredConnections()`, so a database that never answers does not keep the hook from ending.
- Values from env and code keep what they were at the start.
- **An unexpected error is named by its class only.** Its message, and its `name`, which anyone can set, may quote a value. `connectionErrorClass(error)` of `@chamvi/app` returns the class name for a `reason`, at most 64 characters (`unknown` for something that is no error). `connectionErrorFields(error)` returns the fields for a log line: code and message of a `ChamviError`, else the class.

A save that changes nothing writes nothing, so the hook is not called. A provider that gave up for a cause outside the values (a login the platform refused) offers `wantsRetry(): boolean` on the declared connection: while it answers true, an unchanged save counts as a change and the hook runs again on every replica.

A chat channel goes behind [`createReloadableChatChannel()`](/reference/chat#createreloadablechatchannel): the engine keeps one channel while the module replaces what is behind it.

Put the client behind `createSwappableClient(initial, { onError? })` of `@chamvi/core` and provide its `client` on the engine: tools keep one reference while `swap(next)` replaces what is behind it. `swap()` returns at once and closes the old client when its last call settled. A tool call uses one client for everything it does; a call that outlives its execution and touches a replaced client gets `invalid_run_state`. Outside a tool call only the promise a method returned keeps its client open. `close()` closes the current client and the retiring ones without waiting for calls in flight.

A tool that asks an [approval](/guide/approvals#what-the-owner-was-shown) naming the account compares it with the account it finds after the answer.

## Testing an app

`start({ env })` takes the environment instead of `process.env` for the built-in modules, and `models` replaces a provider, so an app runs in a test without keys or network:

<<< @/snippets/app-testing.ts#testing

The optional module factories read `options.env ?? process.env` when they are called, never `start({ env })`: configure them in a test through their own `env` option, for example `githubModule({ env: { GITHUB_APP_ID: '1', ... } })`.

## Read next

- [Pick a Model](/guide/models): the default model, providers, gateways and `chamvi start --check`
- [`@chamvi/app` reference](/reference/app): every factory, option, token and variable
- [`@chamvi/cli` reference](/reference/cli): commands, exit codes, signals and `dev`
- [Deployment](/deployment/): the image, chart and template built on the CLI
