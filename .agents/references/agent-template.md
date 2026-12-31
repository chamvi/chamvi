# Reference: chamvi/agent-template

- **Project:** [chamvi/agent-template](https://github.com/chamvi/agent-template), the GitHub template repository behind "Use this template": one chamvi app (`src/index.ts` = `export default createApp({...})`), its image and its Flux deployment with the `agent-app` chart ([helm.md](helm.md)). Reference image `ghcr.io/chamvi/agent-template` (public), tags `main-<sha7>-<commit unix ts>` on `main` and `<semver>` from `v*` tags.
- **Why referenced:** it is the first code a new user copies, so it must track the current public API and the CLI. A monorepo change to the public API, the CLI, env names, the model string format or published versions must be checked here.
- **Verified against:** commit `2635c76` (2026-10-25), `@chamvi/app`, `@chamvi/cli`, `@chamvi/ui` `^0.2.1`.
- **How to maintain:** when a monorepo change touches a row below, update the template (a PR to chamvi/agent-template, then refresh its lockfile against the released packages) and correct the row here.

## Untrusted-content compatibility check (2026-10-30)

Read-only check at `3da2172220b91f8f5859b8f7ca8009abe5bf96a2`: package dependencies, app/modules/example agent, environment/deployment examples and relevant tests. Core trust/extraction exports are additive; GitHub proposals remain opt-in. The word-count example enables neither proposals nor outbound channels, so no immediate template compatibility change is required. Release adoption still needs the usual dependency/lockfile refresh. Upgrade guidance must require stopping all old ingress, workers and approval pollers across every replica and scheduled job, waiting for process exit, then migrating/backfilling, then starting only new binaries. Do not mix old/new runtimes on the store: old pollers can disclose new gates' private argument-bearing bodies to source channels and old workers can create untainted runs after the one-time backfill. Draining executions alone is insufficient. Manual migration (`MIGRATE=false` plus `chamvi migrate`) or automatic migration is safe only with that stopped-old-runtime sequence. Legacy unfinished runs become tainted and may pause on outbound approvals. Shell execution is excluded.

## Model-settings follow-up (2026-10-28, unreleased)

Checked the `feat/model-settings` worktree against base `272f04f`. App, CLI and UI dependencies now target published `^0.3.1`. `src/index.ts` supplies the app-wide model; `src/agents/example.ts` omits its own model so `MODEL` can override the default. `test/unit/example.spec.ts` verifies inheritance and runs a scheduled job against an alternate fake provider selected through the environment. CI builds and runs `chamvi start --check` with placeholder credentials, without serving HTTP or calling a model. Deployment examples retain the existing published chart range and generic env/Secret mechanism rather than depending on unreleased chart values.

## Channel concurrency compatibility check (2026-10-28)

Scoped read-only check at commit `272f04f449f9162003d264ba1974f932959305aa`: `src/index.ts`, `src/modules.ts`, `src/agents/example.ts`. This does not replace the broader verification above. `createApp({ agents: [example], modules })` and existing `defineModelAgent`, `http` and `cron` imports remain compatible. Agent/subscription `concurrencyMaxRuns` fields are additive; existing behavior is unchanged. The modules example has no `httpModule()` configuration example yet. Direct TypeScript engine configuration now uses `concurrencyMaxRuns` (a breaking option rename), while `MAX_CONCURRENT_RUNS` remains unchanged; the checked template does not configure that engine option.

Documentation follow-up in chamvi/agent-template: show `httpModule({ channelRateLimits, trustProxy })` with operator-supplied trusted proxy CIDRs for webhook bursts, and distinguish nested shared-store execution caps from the engine-local `MAX_CONCURRENT_RUNS`. No mandatory source migration, new env variable or dependency change is required. No downstream edits, tests or publication performed in this check; a downstream documentation PR remains outstanding.

## Contract map (monorepo -> template)

| Monorepo source | Template file | What the template relies on (and the test that pins it) |
|---|---|---|
| `@chamvi/app` re-exports (`defineModelAgent`, `defineTool`, `http`, `cron`, `createApp`, `AppOptions`, `consoleChannelModule`) | `src/agents/example.ts`, `src/index.ts`, `src/modules.ts` | Everything comes from `@chamvi/app` and the feature packages' `/module` subpaths; no `@chamvi/core` or `orkos` import (`example.spec.ts`, `app.spec.ts`, `entry.spec.ts`). |
| Model strings `<provider>/<model>`, the model registry (`packages/app/src/models/`) | `src/agents/example.ts` `EXAMPLE_MODEL`, `test/utils/model.ts` | Tests pass a fake provider keyed by `EXAMPLE_MODEL` as `models`; needs the v4 default provider (0.2.1, chamvi#41) (`model.spec.ts`, `app.spec.ts`). |
| CLI `dev`, `build`, `start` (and `start --check`, the read-only pre-flight, exit 1 also on a database with the pre-baseline schema; `doctor` is gone, the template never used it), `run-job` (exit 1 when its folder agent's revision conflicts), `migration <generate\|run\|revert\|status\|drift>` (exit 2 misuse, 1 drift or pending; `run`/`drift` load the built `dist/index.mjs` unless `--entry src/index.ts`), `connections rewrap` (additive, not used by the template; exit 1 when a data key does not open), exit codes, signals (`apps/cli/src/`) | `package.json` scripts, `Dockerfile` `CMD`, `test/unit/cli.spec.ts`, `build.spec.ts` | `chamvi build` writes `dist/index.mjs`; the image runs `node node_modules/@chamvi/cli/dist/cli.mjs start`; SIGTERM exits 0. |
| `tsdown` as optional peer of `@chamvi/cli` | `Dockerfile` | npm marks the toolchain devOptional, so the runtime stage deletes it and every extraneous package after `npm prune --omit=dev` (`scripts/image-smoke.sh` fails on leftovers). |
| Env names and defaults (`readConfig`, feature modules' env readers) | `.env.example`, `deploy/flux/secret.example.yaml`, `src/modules.ts` comments | Every variable in `.env.example` must exist in the app (`env-example.spec.ts`); no `RESUME_SECRET`. `MIGRATION_DATABASE_URL` is development only (read by `chamvi migration generate` alone); list it in `.env.example` only once `env-example.spec.ts` counts CLI variables. |
| `@chamvi/http` routes (`/readyz`, `/ui/`, `POST /agents/:name/runs`, `/channels/github`) | `README.md`, `scripts/image-smoke.sh` | The README's curl flow and the docker smoke. |
| `ghcr.io/chamvi/node:24` | `Dockerfile` (pinned by digest, Dependabot `docker`) | uid 1000, workdir `/app`, tini entrypoint; read-only root with `/tmp` tmpfs. |
| Chart `agent-app` values (chamvi/helm) | `deploy/flux/release.yaml`, `deploy/kind/values.yaml`, `deploy/flux/chart.yaml` (`>=0.1.0 <0.2.0`) | Only chart value keys (`deploy.spec.ts` `CHART_VALUE_PATHS`); CI renders the published chart with both value files. |

## Repo notes

- CI (`.github/workflows/ci.yml`): test, typecheck, lint on Node 22 and 24; actionlint and shellcheck; docker smoke; kubeconform on `deploy/flux` (Flux v2.9.6 CRDs) and a `helm template` of the published chart; image push through `tada5hi/craneship@v4` with tags from `scripts/image-tags.sh` (pushes to `main` and `v*` tags only).
- `package-lock.json` must resolve only to `https://registry.npmjs.org/` (`lockfile.spec.ts`).
- Template files carry no copyright header (starter code the user owns); no release-please, commitlint or husky.

## Bash-first migration (2026-10-28)

Reviewed local template commit 0374e2b. `.env.example:49-50` advertises CHAMVI_GIT_CREDENTIAL_MODE and dedicated Git tools. Since 0.4 (`fix/release-0.4-audit`) `@chamvi/sandbox/module` refuses a set `CHAMVI_GIT_CREDENTIAL_MODE` (and a `credentialMode` option) with `InvalidAgentDefinitionError`, so an app started from a `.env` that sets it fails startup: the template must drop those lines in a PR released with 0.4 (required downstream action, not yet opened). Keep token and author configuration. No source/test consumer found. Downstream follow-up is separate from the monorepo PR.

## Approved local skills compatibility check (2026-10-28, unreleased)

Scoped check against refreshed downstream base `a720d7a6caae5ad7ea8ab84ad92bf8478386d6e4` and monorepo implementation `556173d9` (`packages/app/src/skills/{bundle,module,tools,types}.ts`). The additive `hashSkillBundle`/`loadSkillBundles` API uses explicit reviewed local passive bundles; no CLI, env, routes, chart values, RBAC or existing agent API requires migration. This does not replace the broader historical verification above.

The current starter adopts this only after a release exports both helpers. Bundles need an explicit final-image `COPY` at their configured absolute paths, readable by uid 1000; the existing Dockerfile copies JS/dependencies only. Documentation follow-up `a43c6da631ff40203a7ee02454f7fd8c454aafcf` updates `README.md` and `.agents/deployment.md`. Both explain reviewing and updating bytes/pins together and restart mismatch behavior.

Verification recorded in the isolated downstream handoff: `npm ci`, lint fix, build, test (13 files/51 tests), typecheck and lint passed; the embedded README fixture stayed unchanged. No provider calls or publication. After independent audit, the documentation follow-up is open as [chamvi/agent-template#8](https://github.com/chamvi/agent-template/pull/8); it is not a released contract.

## First-class skills deployment requirements (2026-10-29, unreleased)

The filesystem helpers move from app to optional `@chamvi/skills`; `gitSkills` is exported from its main entry, with no `/module` entry or app dependency. `createApp({ skills })` forwards defaults to every code/folder agent and prepares globals/code sources before `engineCreated`, then folder extras before channels/HTTP/model execution. `start --check` skips skill providers, installation and remote content verification. Manual prebuilt catalogs remain supported.

Startup Git sources change the optional deployment path: install `@chamvi/skills` and Git in the runtime image (the base Node 24 image has no Git), use Node >=24.3.0, provide writable corpus/tmp mounts under uid 1000, source network access/credentials, and startup-probe time for clone/verification latency. Stop joins a noncancelable clone before cleanup, so size termination grace accordingly. A read-only root can use an explicit directory on the writable `/tmp` volume. Deployment and CronJob configurations must agree. Prebuilt local snapshots remain compatible with readable assets only. This remains an unreleased optional integration, not a newly published downstream contract.

Delivery check against monorepo `ffec9bdc` and starter follow-up `03de2648faf87a60316a41c03dd5f1aab23eab8c`
(local continuation of [PR 8](https://github.com/chamvi/agent-template/pull/8)): reviewed `README.md`,
`.agents/deployment.md`, `Dockerfile`, `package.json`, `scripts/image-smoke.sh`, and the existing Flux/kind values.
Docs now show main-entry imports and runtime installation, App globals/agent extras, the shared Node >=24.3.0 floor,
Git installation after the pinned runtime FROM with final uid 1000, writable `/tmp` corpora, source/auth app egress,
startup budget (existing probe values), static preflight, cleanup ownership and reviewed upgrades. Default source,
dependency lockfile, Dockerfile, manifests and embedded agent example stay unchanged because adoption is opt-in.
`npm run lint:fix`, build, test (13 files/51 tests), typecheck and lint passed against the existing installed lockfile
(no reinstall was needed). Logs: `/tmp/chamvi-first-class-template-{lint-fix,build,test,typecheck,lint}.log`.
Tests include the real CLI/app/HTTP and deployment documentation contracts with fake models. No live cluster,
Docker image build/smoke, push or publication was performed; remote skills are not enabled in the default smoke fixture.

PR94 review follow-up: README and deployment guidance use the requested `hash` skill descriptor property (SHA-256 remains the algorithm), in downstream commit `72ec9a8`. README/deployment checks passed 12 tests; runtime dependencies and image digest fields remain unchanged.

## Skill runtime ownership check (2026-10-30, unreleased)

Checked monorepo `de1f72e8`: all skill domain types (`Skill`, `SkillIdentity`, `SkillMetadata`, `ISkillSource`,
`SkillCatalog`, `LoadedSkill`), `createSkillCatalog()`, validation, catalogs, `load_skill` and per-engine source
caches/fingerprints now belong to `@chamvi/skills`. Core retains only the generic `SkillInput` preparation/contribution
contract and lifecycle coordination; core/app have no skills dependency. Built-in factories remain direct inputs,
with no module registration. Custom raw values/loaders use `defineSkill`/`defineSkillSource` from skills; custom
loaders own retrieval and verification against reviewed pins. The skills main entry remains app-free.

Downstream documentation commit `8ba3f4eecd80c01865e424a51ad7f611a8e26b53` updates only ownership/import guidance. README/deployment checks passed 12 tests across two files.
Existing dependencies, images, manifests, CLI/env/routes, probe settings, RBAC and fixtures require no changes.
No push, image build, live cluster or publication was performed in this scoped check.

## Structured instructions compatibility check (2026-10-30, unreleased)

Core `src/message/types.ts` now exports native SDK message/content types; `src/agent/types.ts` adds
`AgentInstruction` and string-or-readonly-array `AgentInstructions`. App's existing core barrel re-exports them.
`src/engine/execute/module.ts` maps only leading system blocks to SDK instructions, retaining later configured
blocks in order as a transient prefix outside checkpoints and pending replay. Skills runtime metadata is a separate
system block; manual `SkillCatalog.instructions` remains text. Existing string agents remain compatible.

Downstream commit `858f89bef52f6d369015f6a2b00ac2cb2fcbd2a2` updates only README and agent conventions.
the eight README contract tests passed. Existing sources, fixtures, dependencies, CLI/env, routes,
images, values, manifests, probes and RBAC need no changes. No push or publication was performed.

## Capability repositories compatibility check (2026-10-29)

Checked current GitHub HEAD `a720d7a6caae5ad7ea8ab84ad92bf8478386d6e4` from a read-only source archive. Reviewed `src/index.ts`, `src/modules.ts`, `src/agents/example.ts`, app/example/entry/env tests and the README. Its `createApp({ model, agents, modules, models? })` use remains valid. No consumer supplies custom repositories or conversation options, uses the removed store classes/aggregate interface, or reads the removed engine property/container tokens. Tests reading `config.store.url` and `config.store.migrate` use the unchanged environment configuration shape.

The monorepo then exposed `IStore`, `createMemoryStore()`, `createDatabaseStore()`, `Engine.store`, `storeModule({ store })` and `AppToken.STORE`; conversation storage is `store.conversations`, with authorization/limits kept in conversation policy. No downstream source migration is required for the usages above. CLI, env, route, image, model-format and chart contracts are unchanged. No downstream repository was modified, tested, or published for this check.


## Repository API and database package naming check (2026-10-29)

Rechecked the GitHub HEAD at that time against the source archive above: unchanged. The renamed persistence API (`IRunRepository`, `IStore`, `findOne`/`find` and their `OrFail` counterparts) and `@chamvi/store-db` package have no direct consumer in this downstream repository. Database environment settings and `config.store` remain unchanged; the app still supplies its backend by default. No downstream source migration is required for this refactor. This was a read-only source check, not a downstream build or test run.

## Store aggregate compatibility recheck (2026-10-30)

Fresh HEAD is `3da2172220b91f8f5859b8f7ca8009abe5bf96a2`. Read its downloaded source archive without modifying it: `src/index.ts`, `src/modules.ts`, `src/agents/example.ts`, and `test/unit/{app,env-example,entry,example}.spec.ts`, plus an archive-wide search for storage API consumers. There is no direct consumer of `IStore`, `Engine.store`, `AppToken.STORE`, `storeModule()` or the store factories. The template uses `createApp()` with the default backend; the `config.store.url` and `config.store.migrate` assertions remain unaffected. No downstream source edit or PR is needed for this change; no template tests were rerun.

## Node 24 minimum compatibility check (2026-10-30, unreleased)

Read-only GitHub `gh api` inspection at `3da2172220b91f8f5859b8f7ca8009abe5bf96a2`: `package.json`, `.nvmrc`, `.github/workflows/ci.yml`, `Dockerfile`, `scripts/image-smoke.sh`, README, AGENTS and `.agents/conventions.md`. Chamvi now requires Node >=24.3.0 across runtime and tooling, including CLI and skills; the earlier Node 22 compatibility descriptions above are historical downstream state, not current Chamvi support.

- The template still declares Node `>=22.18.0`, documents that floor, and tests `[22, 24]` in CI. Those contracts are incompatible with the new Chamvi floor and must change to `>=24.3.0`, with CI exercising minimum 24.3.0 and latest 24. Update the lockfile root engine metadata with npm and all associated runtime/CI guidance.
- `.nvmrc` already selects 24. The build stage uses rolling `node:24-trixie-slim`. Correction from the follow-up clone at the same source commit: the Dockerfile pins runtime `ghcr.io/chamvi/node:24@sha256:07e17a3b18e0d22bb5ab36b23ad7dd473b97b27b64580e1997e01484c94300b4`, not the digest recorded in the initial read-only note. Direct execution of that unchanged digest and the built image both report Node v24.22.1 on this host. No digest update was needed; the tini/uid 1000/read-only-root contract remains unchanged.
- Downstream follow-up opened: [chamvi/agent-template#11](https://github.com/chamvi/agent-template/pull/11), commit `8b2ae5d`, updates engines, CI, README/agent guidance and npm-generated lockfile metadata. Only the root engine changed in the lockfile; dependency resolutions and published `@chamvi/{app,cli,ui}` `^0.3.1` ranges are unchanged. `npm ci`, lint, typecheck, build and all 51 tests passed on Node 24.22.0 and exact minimum 24.3.0; Dockerized actionlint and `git diff --check` passed. Docker build and `scripts/image-smoke.sh` passed on retry after an initial timeout (read-only root, readiness/UI 200, graceful stop exit 0). `start --check` passed with the workflow's placeholder configuration; an unconfigured attempt correctly rejected the missing provider. No real provider call was made. GitHub CI also passed both Node jobs, workflow/script lint, Docker smoke and Flux validation; image push is intentionally skipped for PRs and CodeRabbit review was still running at handoff. The PR is open, not merged; this validates published packages, not unreleased Chamvi changes.

## Knowledge phase 1 contract check (2026-11-01, unreleased)

Checked against this file's contract map only (no fresh downstream checkout). `@chamvi/knowledge` phase 1 adds no env variable, CLI command, argument, exit code, signal, route, port, base image, sandbox RBAC or label and no model string format; the only `@chamvi/app` addition is the single-value token `AppToken.MODELS` (the engine module's model resolver), which is additive and not consumed downstream. No downstream change or PR is needed for phase 1.

## Knowledge phase 2 contract check (2026-11-02, unreleased)

Checked `main` at `80bd0bf0` (2026-11-02): `src/modules.ts` lists `uiModule()` and commented feature modules; nothing imports `@chamvi/knowledge`. Phase 2 adds the optional `KNOWLEDGE_MODEL` (read only by `knowledgeModule()`, `packages/knowledge/src/module/`) and routes under `<basePath>/knowledge`. Since the template shows no knowledge, no change is required; if it gains a commented `knowledgeModule()` example, its `.env.example` should list `KNOWLEDGE_MODEL` beside it. Any template PR is prepared after this PR merges, with the owner's go.

## Knowledge phase 3: the pgvector store (unreleased)

Checked against this file's contract map only (no fresh downstream checkout). `@chamvi/store-db-vector` adds no env variable, route, port, CLI command, exit code, base image or change to the public `@chamvi/app` API; `@chamvi/knowledge`'s breaking storage change (`IKnowledgeRepository` removed, `createMemoryKnowledgeRepository()` returning the root port) does not reach the template, which imports no knowledge. Its tests and docker smoke run on the in-memory store. No template PR is required; if the template gains a commented `knowledgeModule()` example, `vectorStoreModule()` belongs beside it with a note that the database needs pgvector.

## Agent packages (#118)

Checked against this file's contract map only (no fresh downstream checkout). `createApp({ agents })` widens compatibly to `(Agent | string)[]` (bare package specifiers); `IApp.packages` is additive. The new optional env variable `AGENTS` and the `chamvi.json` `agents` field are opt-in, and the template's existing `createApp({ agents: [example], ... })` is unchanged. No template PR is required; a documentation follow-up (the package form, `AGENTS` in `.env.example` if its env-example test lists every variable) is optional.

## Private agents, mail and calendar tools (#157, #158, #159; 0.7.2)

Checked `main` at `3664d9e7` (after agent-template#24): `src/modules.ts`, `.env.example`, `deploy/flux/secret.example.yaml`. No template change. Both example tokens hold every permission, so a `private: true` agent stays readable with the starter setup; the example agent reads no mail. `src/modules.ts` lists only github, sandbox, openclaw and console as commented examples (knowledge and tool-web are not listed either), so `toolMailModule()`/`toolCalendarModule()` stay out; `env-example.spec.ts` checks only the variables `.env.example` lists.

## UUID v7 primary keys and the store baseline (0.8.0)

Checked against this file's contract map only (no fresh downstream checkout). No env variable, route, port, image or CLI command changes, and the starter uses `createApp`, the example agent and the `start` path only: none of the removed core exports (`keyedArtifactId`, `attachmentIds`) is used, and the template's tests and docker smoke run on the in-memory store (no `DATABASE_URL`), so the new-database requirement does not touch them. `chamvi start --check` exits 1 also on a database with the pre-baseline schema (the row above); the template does not run it against a database. The Flux examples take `DATABASE_URL` from the secret: a deployment of the starter on Postgres points it at a new, empty database when it adopts this release. No contract breaks; no template PR needed. An optional README or deployment note on the new database (follow-up, not opened); the refusal is temporary and goes in the chamvi version after the baseline.

## Connection store keyring (#165, #166, #167; 0.8.0)

Checked `main` at `3664d9e`: `src/modules.ts` does not list `whatsappModule()`, so the starter never resolves the keyring and `ENCRYPTION_KEYS` stays optional. `.env.example` and `.agents/deployment.md` name it for apps that add the module.

## Connection configuration and provider pages (unreleased)

Checked `main` at `d993dd98`: `src/modules.ts`. No template change, and no existing env name or public `@chamvi/app` API changed. The starter lists `uiModule()` and only commented examples (github, sandbox, openclaw, console), none of which needs a `*-ui` module; `whatsappModule()` is not listed, so the pairing upgrade step does not reach it. The commented `githubModule()` stays valid: the comment's "reads `GITHUB_*` when called" still holds for format errors, while an unset env now starts idle instead of throwing, which a documentation follow-up may mention.

## Static permissions (#184, unreleased)

Checked `main` at `8aa1bba6` (2026-11-11): `.env.example` line 4, `deploy/flux/secret.example.yaml` line 10 and the `README.md` `kubectl create secret` example (line 236) hold `"permissions":["*"]`, which `TOKENS` now refuses at start (`InvalidAgentDefinitionError`, `TOKENS[0].permissions must be "*" or an array of permission bindings.`). Template PR after this one merges: `"permissions":"*"` in all three, and in `env-example.spec.ts` if it parses the value. No new env variable. An `authupModule()` example would need the client permissions `permission_read` and `token_introspect` with a realm scope of `ownOrNull` or wider (`own` does not reach the global definitions).

## authup snapshot and deadline (#206, #208, unreleased)

Checked `00ec8afc` (2026-11-12): the template names no `AUTHUP_*` variable and no `PermissionHolder` field, so neither the `permissions` to `bindings` rename of the holder (the `TOKENS` key stays `permissions`) nor the optional `AUTHUP_TIMEOUT_MS` (`authupModule()`, default 10 000 ms) needs a template change. An app reading `invoker.permissions` itself must call `can()`: an authup invoker keeps its grants in `authorization` and its `bindings` are empty.

## Permission owner client (#282, unreleased)

The template names no `AUTHUP_*` variable, so the optional `AUTHUP_PERMISSION_OWNER` (`authupModule({ permissionOwner })`, `realm` or `client`) needs no template change.

Defaults (same PR), checked `main` at `c9c8c174` (2026-11-24): the template sets no `AUTHUP_*` or `UI_AUTHUP_*` variable and registers `uiModule()` without `auth` (`src/modules.ts`), so nothing changes until an operator sets `AUTHUP_URL`: the dashboard then offers the authup login as client `chamvi` of realm `AUTHUP_REALM` (default `master`), and `authupModule()` (not registered by the template) would default `AUTHUP_SERVER_CLIENT_ID` to `chamvi-server`. Optional README follow-up: name both client defaults beside `uiModule()`.

## OpenAPI document and Swagger UI (unreleased)

Checked against this file's contract map: `<basePath>/openapi.json` and `<basePath>/docs` are new routes of every app, served by default; no env, CLI or public API change, so no template change is required; the template's image build does run the postinstall analytics script of `@scarf/scarf` (a dependency of `swagger-ui-dist`) unless it sets `SCARF_ANALYTICS=false`. After the release the README may link `/docs` next to its curl flow; an app route at `/docs` or `/openapi.json` is refused at construction.

## TypeScript entries in the CLI (#223, unreleased)

Checked 2026-11-15 against this file's contract map, not a template checkout: no CLI argument, exit code, signal or env name changes, and the image's `start` on `dist/index.mjs` registers no TypeScript hooks, so the deleted tsdown stays unneeded at runtime. `chamvi dev` and any command given `src/index.ts` load it through tsdown's rolldown with the template's `tsconfig.json`, so tsdown must stay a devDependency there. Adopting decorators (`experimentalDecorators`, a controller) is a later template PR.

## Services over repository ports, a database layer for apps (#231, unreleased)

Built the template against the branch on 2026-11-17: a fresh clone of `main` at `0c4fac6`, every `@chamvi/*` dependency and override pointed at `npm pack` tarballs of the worktree, then the CI steps. Nothing in the template names a removed storage API (`IStore`, `engine.store`, `AppToken.STORE`, `storeModule({ store })`, the store factories), so the layering itself needs no template change. What the next template PR must change, found by the run:

- `npm install` fails with `ERESOLVE`: `@authup/server-adapter-kit` 1.0.0-beta.75+ (the optional peer range of `@chamvi/app` since the permissions work) peers `ioredis ^6`, `typeorm` 1.1.3 peers an optional `ioredis ^5`. An `overrides` entry `"ioredis": "^6.0.0"` resolves it; not caused by #231.
- `TOKENS` refuses `"permissions":["*"]` (#184): `"*"` in `.env.example`, `deploy/flux/secret.example.yaml`, the README, and `permissions: '*'` in `app.spec.ts`, `cli.spec.ts`, `env-example.spec.ts`; `GET /me` answers no `permissions` (#217), so `app.spec.ts` asserts `{ id: 'test' }`. With those edits lint, typecheck, test (50 of 51; the 51st, `lockfile.spec.ts`, fails only because the lock names the local tarballs), build and the CI `start --check` pass. The docker smoke was not run (the tarballs lie outside the build context).
- Adopting `databaseModule()` (one entity, its repository on `EntityRepositoryAdapter`, a service on the port, `guide/database.md`): `experimentalDecorators` (and `emitDecoratorMetadata` plus `reflect-metadata` first in the entry when a column leaves its type to TypeScript), `better-sqlite3` (`^13.2.0`, store-db's peer range; a 12.x copy fails `npm install` with ERESOLVE) as a devDependency for `chamvi dev` and the tests, scripts `"migration:generate": "chamvi migration generate --name"` and `"migration:run": "chamvi migration run"`. The base image sets `NODE_ENV=production`, so the docker smoke and the CI `start --check` then need a `DATABASE_URL` (SQLite is refused in production, exit 2). CI may add `chamvi migration run` and `chamvi migration drift` against a service PostgreSQL, with the built entry or `--entry src/index.ts`. The Dockerfile's prune keeps working: the CLI's new dependency `@chamvi/store-db` is the one `@chamvi/app` brings.

## Components and their status (#235, unreleased)

Checked 2026-11-18 against this file's contract map, not a template checkout: no CLI, env or route the template uses changes; `@chamvi/app` only adds exports (`componentsModule()`, `AppToken.COMPONENTS`, `AppToken.COMPONENT_LIST`, `ModuleName.COMPONENTS`), and the template's `modules` list keeps the built-ins. `GET /components` is new and `components` is now a reserved route segment, so an app controller or route at `/components` is refused at start (the template has none). The `"*"` example tokens hold the new `chamvi_component_read`.

## Remote agents and peers (unreleased)

Checked 2026-11-19 against this file's contract map, not a template checkout: no CLI, env name or route the template uses changes. Additive only: `defineRemoteAgent()` (`@chamvi/core`, re-exported by `@chamvi/app`), `AppToken.PEERS`, the new package `@chamvi/peer` with `peerModule()` on `/module` (not a dependency of the template), one new route `POST /runs/:id/wake` and the error code `peer_start_busy`. `GET /agents` adds an optional `remote` to a remote agent's summary. No template change.

## Env variable names (#302, 0.12)

Every chamvi-owned `CHAMVI_*` name lost its prefix (see the 0.12 table in `guide/upgrading.md`). The template names them in `.env.example`, `README.md`, `deploy/flux/*`, `scripts/image-smoke.sh`, the CI workflow, the comments in `src/modules.ts` and its specs (`test/unit/{app,cli,deploy,entry,env-example,example}.spec.ts`); all move together with the `@chamvi/*` bump to `^0.12.0`.

## Stored connections: destination check and live reload (#239, #200, unreleased)

Checked 2026-12-24 against this file's contract map, not a template checkout: no CLI, route or existing env name changes. Two new optional variables, `CONNECTIONS_ALLOW_PRIVATE` (default `false`) and `CONNECTIONS_POLL_MS` (default 5000), which `.env.example` may list. `@chamvi/app` only adds exports (`connectionsModule()`, `ModuleName.CONNECTIONS`, `DEFAULT_CONNECTIONS_POLL_MS`). No template change.

## Telegram bot channel (unreleased)

Checked 2026-12-25 against this file's contract map, not a template checkout: no CLI, route or existing env name changes, and `@chamvi/app`'s API is unchanged; `@chamvi/chat-telegram` is a new package the template does not depend on. New optional variables, read only by an app that lists `telegramModule()`: `TELEGRAM_TOKEN` (a secret), `TELEGRAM_USERS`, `TELEGRAM_CHATS`, `TELEGRAM_REQUIRE_MENTION`, `TELEGRAM_<NAME>_*`, each also as `<variable>_FILE`. No change required. Follow-up PR after the release, if the template should offer the bot: a commented `telegramModule()` in `src/modules.ts` with the variables in `.env.example` (`env-example.spec.ts` checks that each exists in the app) and a persistent Chat state adapter as a dependency.

## Agent settings and stored model providers (unreleased)

Checked 2026-12-31 against this file's contract map, not a template checkout: no CLI argument, exit code, signal, env name or default, port, probe, image or sandbox RBAC changes, so the template needs no change. New routes under `basePath` (`/agents/:name/settings`, `/models`), one permission (`chamvi_agent_write`) and one store migration, run like any other. An agent without a model or with an unknown provider no longer fails the start on a database; `chamvi start --check` still exits 2 for it.

## Model gateway contract check (2026-12-31, unreleased)

Checked against this file's contract map only. `@chamvi/model-gateway` and `@chamvi/coding-claude-code` are optional packages: no change of the template is needed. New optional variable `MODEL_GATEWAY_URL` (only with `modelGatewayModule()`) and image `ghcr.io/chamvi/sandbox-claude-code`. Downstream action after the release: a README note.
