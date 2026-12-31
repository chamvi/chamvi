# Reference: chamvi/helm (chart `agent-app`)

- **Project:** [chamvi/helm](https://github.com/chamvi/helm), the Helm chart that deploys one chamvi app (an image built from `createApp()`) on Kubernetes. Chart `charts/agent-app`, published to `oci://ghcr.io/chamvi/helm/agent-app` (public) and the `gh-pages` index.
- **Why referenced:** the chart hard-codes parts of the monorepo contract (CLI commands, env names, port, probe paths, image entrypoint, sandbox RBAC and labels). A monorepo change to any of them must be checked here, or deployments break silently.
- **Verified against:** `agent-app` 0.1.1 (`root-0.1.1`, commit `312eba4`, 2026-10-25), with `@chamvi/*` 0.2.1.
- **How to maintain:** when a monorepo change touches a row below, update the chart in the same breath (a PR to chamvi/helm) and correct the row here; pin the chart version.

## Untrusted-content compatibility check (2026-10-30)

Read-only check at `482f7de3759e43d61a7faedeb00547e9b3fc5202` (`agent-app` 0.1.2): chart values, Deployment/CronJob/helpers, RBAC/readiness templates and README. Plan 030 changes no CLI/env/route/image/RBAC/model-string contract, but its upgrade must not use a rolling deployment. Stop all old ingress, workers and approval pollers across every replica and scheduled job, wait for process exit, migrate/backfill, then start only new binaries. Old pollers can publish a new gate's private argument-bearing body to its source channel; old workers can create untainted runs after the one-time backfill. Draining executions alone is insufficient. Chart upgrade guidance needs this explicit stop/migrate/start constraint. Existing unfinished runs are conservatively tainted and can require outbound approval after resume. Shell execution remains outside this gate.

## Model-settings follow-up (2026-10-28, unreleased)

Checked the `feat/model-settings` worktree against chart base `79850ef` (0.1.2) and chamvi 0.3.1. `values.yaml` adds `model` and named `providers`; `templates/_helpers.tpl` maps them to `MODEL` and `PROVIDER_<NAME>_*` on both Deployment and CronJobs. API keys and credential headers use Secret references only. `templates/_model-validations.tpl` checks settings without echoing rejected values; generated env names cannot collide with generic `env`. The readiness hook receives no model settings or credentials. Coverage lives in `tests/models_test.yaml` and `scripts/tests/test_models.py`. This is a proposed downstream change, not a published chart contract.

## Channel concurrency compatibility check (2026-10-28)

Scoped read-only check at commit `79850ef48f264eb2d6dcd879b18ff016838520c3`: `charts/agent-app/values.yaml`, `templates/deployment.yaml` and README HTTP/Secrets sections. This does not replace the broader verification above. Env pass-through remains compatible: `MAX_CONCURRENT_RUNS` is local to each engine. Agent/subscription caps (`packages/core/src/engine/queue/admission.ts`) coordinate through the shared store; `httpModule({ channelRateLimits, trustProxy })` is code configuration, not a chart value or a new env variable. No template/schema migration is required. The TypeScript engine option is `concurrencyMaxRuns`; the chart continues to pass `MAX_CONCURRENT_RUNS` unchanged.

Documentation follow-up in chamvi/helm: explain known-source app `trustProxy` (Ingress annotations do not set it), separate channel request buckets or `github: false`, shared-store execution ceilings and unbounded queued backlog. No downstream edits, tests or publication performed in this check; a downstream documentation PR remains outstanding.

## Contract map (monorepo -> chart)

| Monorepo source | Chart file | What the chart relies on |
|---|---|---|
| `@chamvi/cli` commands (`apps/cli/src/commands/`) | `templates/deployment.yaml`, `templates/cronjob.yaml` | Value `command` (default `[node, node_modules/@chamvi/cli/dist/cli.mjs]`) renders into `args`, never `command:`, so the image's tini entrypoint stays PID 1; Deployment `args` = `command + [start]`, CronJob `args` = `command + [run-job, <agent>] (+ [<subscription>])`. |
| `run-job <agent> [subscription]`, cron subscription id `cron:<expression>` (`@chamvi/channel-cron`) | `templates/cronjob.yaml`, `values.yaml` `cronJobs[]` (`name`, `schedule`, `agent`, `subscription?`, `timeZone?`, `suspend?`) | One argv element per argument (no shell); `concurrencyPolicy: Forbid`, `backoffLimit: 0`, `restartPolicy: Never` (a Job retry would mint a new `<subscription>@<now>` idempotency key). |
| `run-job` revision rule (`packages/app/src/modules/agents/`, since `feat/app-start-check`) | `templates/cronjob.yaml` | A job never reloads a folder agent: no marker, or a different one without unsettled runs, is written; a different marker while the agent has unsettled runs fails the job's own agent with exit 1 (`invalid_run_state`). A CronJob of a folder agent therefore fails between a folder change and the Deployment applying it, and a CronJob-only install with unsettled runs never applies one. No template change; document it in the chart README (follow-up). |
| `chamvi start --check` (`apps/cli/src/commands/start.ts`; `chamvi doctor` is gone) | none (optional: a pre-install hook or CI step) | Read-only check of the start path: exit 0 clean, 2 configuration or agent folder issues, 1 store failure (unreachable, pending migrations with `MIGRATE=false`; with the default a start migrates, so they pass; also a database holding a schema from before the uuid baseline, whatever `MIGRATE` says). Needs the same env as the Deployment. The chart never used `doctor`. |
| `chamvi migration` (`apps/cli/src/commands/migration.ts`) | none | Development and CI only. `run` takes the same lock as a start's migrate (`chamvi:migrations` for `--database store`, `chamvi:db:<name>` for an app's database), so it is safe beside the Deployment; `MIGRATION_DATABASE_URL` is never a chart value (`generate` creates and drops that database). |
| `chamvi connections rewrap` (`apps/cli/src/commands/connections.ts`) | none (run it by hand or as a one-off Job) | Additive. Needs the Deployment's `DATABASE_URL` and `ENCRYPTION_KEYS`, the new key first and already on every replica; safe beside the running Deployment. Exit 0 all rows under the first key, 1 a data key does not open or a database failure, 2 configuration. |
| `SCHEDULER` (`packages/app/src/config/`) | `templates/_helpers.tpl` `agent-app.env` | Set to `false` on every pod whenever `cronJobs` is non-empty (start mode registers a cron channel that validates but never fires). |
| App config env (`readConfig`, `packages/app/src/config/`) | `templates/_helpers.tpl` `agent-app.env`, `templates/validations.yaml` | The chart owns `PORT` (`3000`), `BASE_PATH` (from `basePath`), `SCHEDULER`, `SANDBOX_NAMESPACE` and a derived `PUBLIC_URL` (origin only, from the Ingress, unless `env.PUBLIC_URL` is set); `env` may not name an owned variable; `env.HOST` only empty, `0.0.0.0` or `::`; numbers render without exponent notation (`agent-app.scalar`, the app's `envInteger` is `^\d+$`). |
| `FORCE_EXIT_MS` (CLI, default 90 000) | `templates/validations.yaml` | Render-time guard `preStopSleepSeconds * 1000 + FORCE_EXIT_MS < terminationGracePeriodSeconds * 1000` (defaults 5 s + 90 s < 120 s). |
| `@chamvi/http` routes under `basePath`: `/healthz`, `/readyz`, `/metrics` | `templates/deployment.yaml` probes, `templates/servicemonitor.yaml`, `templates/tests/test-readyz.yaml`, `templates/ingress.yaml` | Startup and liveness on `<basePath>/healthz`, readiness on `<basePath>/readyz`, ServiceMonitor on `<basePath>/metrics`; `basePath` guard `^(?:\/[a-z0-9._~-]+)+$` mirrors the app's `BASE_PATH` rule. |
| `approvalUrlOf()` (`packages/app/src/config/asserts.ts`) | `templates/_helpers.tpl` (derived public URL) | The chart passes an origin only; the app appends `basePath` itself. |
| `ghcr.io/chamvi/node:24` (`images/node`: tini entrypoint, uid 1000, workdir `/app`) | `templates/_helpers.tpl` `podCommon`/`containerCommon` | Pod Security `restricted`, uid/gid 1000, read-only root, `/tmp` emptyDir. |
| `@chamvi/sandbox-k8s` client calls, `SANDBOX_LABELS` (`packages/sandbox/src/provider/constants.ts`) | `templates/sandbox-rbac.yaml`, `templates/sandbox-networkpolicy.yaml`, `templates/sandbox-ciliumnetworkpolicy.yaml` | Role in `sandbox.namespace`: `pods` create/get/list/delete, `pods/exec` get/create, and with the app's `SANDBOX_PERSISTENCE=true` (optional `SANDBOX_STORAGE_CLASS`; #160, chart values `sandbox.persistence.enabled`/`storageClassName` to render them) `persistentvolumeclaims` create/get/list/delete (turning it off leaves the claims behind, removable by the `app.kubernetes.io/managed-by=chamvi` and `chamvi.dev/deployment` labels; `SANDBOX_DOCKER_SUSPEND` is Docker-only, no chart value); egress policies select `app.kubernetes.io/managed-by: chamvi` + `app.kubernetes.io/component: sandbox`; the app pod never carries the sandbox label. The chart does not set `SANDBOX_PROVIDER` (the app picks `kubernetes`). |
| Static tokens (`TOKENS`), provider keys, `DATABASE_URL`, `ENCRYPTION_KEYS` (only with a module resolving `AppToken.KEYRING`, e.g. `whatsappModule()`, or once the dashboard saves a connection or a stored secret is read) | `values.yaml` `secrets` (envFrom) | Secrets only through `secrets`; `env` is for non-secret values. Without an authenticator the app exits 2. |

## Repo notes

- CI (`.github/workflows/lint-test.yaml`): helm lint, yamllint, helm-unittest, a Python contract suite (`scripts/tests/`), values coverage, helm-docs/helm-schema drift, ct lint, ArtifactHub lint, a fixture app (`ci/app`, published `@chamvi/*` on `ghcr.io/chamvi/node:24`) and `ct install` on kind with Calico (kindnet's NetworkPolicy fails open on GitHub runners) plus `scripts/kind-smoke.sh` (CronJob run, egress policy enforcement).
- Release: release-please (`simple` root linked to the `helm` chart), `tada5hi/hevi@v2` publishes the GitHub release, the `gh-pages` index and the OCI artifact on every master push (idempotent).
- Its own map back to this repo: `.agents/references/chamvi.md` in chamvi/helm.

## Bash-first review (2026-10-28)

Reviewed local helm commit a8bf3b3: charts use generic env/envFrom and do not reference credential modes or dedicated Git tools. #59/#72 require no chart template change.

## Approved local skills compatibility check (2026-10-28, unreleased)

Scoped check against refreshed downstream base `482f7de3759e43d61a7faedeb00547e9b3fc5202` and monorepo implementation `556173d9` (`packages/app/src/skills/{bundle,module,tools,types}.ts`). The additive `hashSkillBundle`/`loadSkillBundles` API uses explicit reviewed local passive bundles; no CLI, env, routes, chart values, RBAC or existing agent API requires migration. This does not replace the broader historical verification above.

The shared Deployment/CronJob image, uid 1000 and read-only root remain compatible when bundles are included in the image at pinned absolute paths. The chart adds no mounts, installation, discovery or permissions. Documentation follow-up `68b84271ee2a3559e4abefa223c28a576037ab72` updates `charts/agent-app/README.md.gotmpl` and generated `README.md`, `.agents/references/chamvi.md`. Both explain reviewing and updating bytes/pins together and restart mismatch behavior.

Verification recorded in the isolated downstream handoff: `make generate`, `make test` and post-commit `make drift` passed. Helm checks: 15 suites/82 tests, Python 40 passed/2 existing fixture-gated skips (no `AGENT_APP_CI_IMAGE`), five render configurations and 59-path values coverage. No provider calls or publication. After independent audit, the documentation follow-up is open as [chamvi/helm#10](https://github.com/chamvi/helm/pull/10); it is not a released contract.

## First-class skills deployment requirements (2026-10-29, unreleased)

The filesystem helpers move from app to optional `@chamvi/skills`; `gitSkills` is exported from its main entry, with no `/module` entry or app dependency. `createApp({ skills })` forwards defaults to every code/folder agent and prepares globals/code sources before `engineCreated`, then folder extras before channels/HTTP/model execution. `start --check` skips skill providers, installation and remote content verification. Manual prebuilt catalogs remain supported.

Startup Git sources change the optional deployment path: install `@chamvi/skills` and Git in the runtime image (the base Node 24 image has no Git), use Node >=24.3.0, provide writable corpus/tmp mounts under uid 1000, source network access/credentials, and startup-probe time for clone/verification latency. Stop joins a noncancelable clone before cleanup, so size termination grace accordingly. A read-only root can use an explicit directory on the writable `/tmp` volume. Deployment and CronJob configurations must agree. Prebuilt local snapshots remain compatible with readable assets only. This remains an unreleased optional integration, not a newly published downstream contract.

Delivery check against monorepo `ffec9bdc` and Helm follow-up `2354ffb54977c1c2224092981c1a477310b573de`
(local continuation of [PR 10](https://github.com/chamvi/helm/pull/10)): reviewed
`charts/agent-app/templates/{_helpers.tpl,deployment.yaml,cronjob.yaml,sandbox-networkpolicy.yaml}`,
`values.yaml` probe fields, README source/generated docs and `.agents/references/chamvi.md`.
The docs now show main-entry `gitSkills`, globals/extras, explicit runtime Git installation while restoring uid 1000,
distinct `/tmp/chamvi-skills/{common,maintainer}` corpora, source/auth app egress, existing startup probe timing
(example 150 failures at 2 seconds), read-only preflight and clone-settlement shutdown. No template/schema/value
changes were needed. `make generate`, `make test` and post-commit `make drift` passed: 15 Helm suites/82 tests,
42 Python cases (40 passed, 2 existing `AGENT_APP_CI_IMAGE`-gated skips), five renders and 59 referenced values paths.
Logs: `/tmp/chamvi-first-class-helm-{test,drift}.log`. Generation emitted only the existing amd64-on-arm64 image
warning. No live cluster, published-app fixture image, push or publication was performed.

PR94 review follow-up: chart docs use the requested `hash` skill descriptor property (SHA-256 remains the algorithm), in downstream commit `4f2dba2`. Source/generated README agree; contract checks passed 40 cases with 2 existing image-gated skips. Image digest fields remain unchanged.

## Skill runtime ownership check (2026-10-30, unreleased)

Checked monorepo `de1f72e8`: all skill domain types (`Skill`, `SkillIdentity`, `SkillMetadata`, `ISkillSource`,
`SkillCatalog`, `LoadedSkill`), `createSkillCatalog()`, validation, catalogs, `load_skill` and per-engine source
caches/fingerprints now belong to `@chamvi/skills`. Core retains only the generic `SkillInput` preparation/contribution
contract and lifecycle coordination; core/app have no skills dependency. Built-in factories remain direct inputs,
with no module registration. Custom raw values/loaders use `defineSkill`/`defineSkillSource` from skills; custom
loaders own retrieval and verification against reviewed pins. The skills main entry remains app-free.

Downstream documentation commit `7247aa5873d39b5a8bc372bff0016a6f3bbabf6f` updates only ownership/import guidance. `caffeinate -is make docs` and the six `test_docs.py` documentation contract tests passed.
Existing dependencies, images, manifests, CLI/env/routes, probe settings, RBAC and fixtures require no changes.
No push, image build, live cluster or publication was performed in this scoped check.

## Structured instructions compatibility check (2026-10-30, unreleased)

Core `src/message/types.ts` now exports native SDK message/content types; `src/agent/types.ts` adds
`AgentInstruction` and string-or-readonly-array `AgentInstructions`. App's existing core barrel re-exports them.
`src/engine/execute/module.ts` maps only leading system blocks to SDK instructions, retaining later configured
blocks in order as a transient prefix outside checkpoints and pending replay. Skills runtime metadata is a separate
system block; manual `SkillCatalog.instructions` remains text. Existing string agents remain compatible.

Downstream commit `fc6bf888cc411ad544e86fc00dfd6587796a0394` updates only charts/agent-app/README.md.gotmpl and generated README.
`caffeinate -is make docs` plus all six `test_docs.py` documentation contract checks passed. Existing sources, fixtures, dependencies, CLI/env, routes,
images, values, manifests, probes and RBAC need no changes. No push or publication was performed.

## Capability repositories compatibility check (2026-10-29)

Checked current GitHub HEAD `482f7de3759e43d61a7faedeb00547e9b3fc5202` from a read-only source archive. Reviewed `ci/app/dist/index.mjs`, chart Deployment/CronJob/helpers, values and chart notes. The fixture imports `createApp`, `defineModelAgent`, `http` and `cron`; the chart uses env and CLI contracts. No executable consumer uses the removed store classes, aggregate interface, engine property, store module option or container token. Three prose/comment occurrences of the previous memory-store class name remain in CI values and NOTES; they do not affect rendering or runtime behavior.

The monorepo then exposed `IStore`, `createMemoryStore()`, `createDatabaseStore()`, `Engine.store`, `storeModule({ store })` and `AppToken.STORE`; conversation storage is `store.conversations`, with authorization/limits kept in conversation policy. No downstream source migration is required for the usages above. CLI, env, route, image, model-format and chart contracts are unchanged. No downstream repository was modified, tested, or published for this check.


## Repository API and database package naming check (2026-10-29)

Rechecked the GitHub HEAD at that time against the source archive above: unchanged. The renamed persistence API (`IRunRepository`, `IStore`, `findOne`/`find` and their `OrFail` counterparts) and `@chamvi/store-db` package have no direct consumer in this downstream repository. Database environment settings and `config.store` remain unchanged; the app still supplies its backend by default. No downstream source migration is required for this refactor. This was a read-only source check, not a downstream build or test run.

## Store aggregate compatibility recheck (2026-10-30)

Fresh HEAD verification still reports `482f7de3759e43d61a7faedeb00547e9b3fc5202`, unchanged from the read-only archive check above. The chart has no direct consumer of `IStore`, `Engine.store`, `AppToken.STORE`, `storeModule()` or the store factories. The singular `store` aggregate leaves CLI, env, routes, image and chart contracts unchanged. No downstream source edit or PR is needed for this change; no chart tests were rerun.

## Node 24 minimum compatibility check (2026-10-30, unreleased)

Read-only GitHub `gh api` inspection at `482f7de3759e43d61a7faedeb00547e9b3fc5202` (chart 0.1.2): `.github/workflows/{lint-test,release}.yaml`, `ci/app/{package.json,Dockerfile}`, `charts/agent-app/{Chart.yaml,values.yaml}` and Deployment/CronJob templates. Chamvi now requires Node >=24.3.0 for all runtime and tooling packages; Node 22 is no longer supported.

- The chart has no Node engine or Node CI matrix. Its CI uses Helm/Python/Docker and builds the fixture on `node:24-trixie-slim`, then runs it on `ghcr.io/chamvi/node:24`. These rolling Node 24 image contracts already align with the new major; no CLI command, env, probe, port or Kubernetes API change is required.
- The fixture has no `engines` declaration and still consumes published `@chamvi/app`/`@chamvi/cli` `^0.3.0`. The chart accepts arbitrary application images and cannot enforce their Node patch version. Operators must rebuild custom images with Node >=24.3.0 before upgrading Chamvi.
- Downstream follow-up opened: [chamvi/helm#11](https://github.com/chamvi/helm/pull/11), commit `33ae3cf`, documents >=24.3.0 and declares it on the fixture. No fixture lockfile was added: its Dockerfile intentionally uses `npm install`, with no existing lockfile contract. `make test` (82 Helm unit tests plus contract/render/coverage checks), `make drift ct-lint`, `make shellcheck actionlint`, and `git diff --check` passed. `make fixture` passed on retry after an initial build timeout, rebuilding the Docker image and passing all 42 Python tests including the cron-job execution contract. The resolved runtime image (`sha256:9cab68945f564db07761bbc2868953241aa3625fc5508e4519846e4e4471c2b8`) and built fixture both report Node v24.22.1. No chart version, dependency range or image reference changed. GitHub CI also passed lint, Artifact Hub lint, fixture and Kubernetes install jobs; CodeRabbit review was still running at handoff. The PR is open, not merged; validation uses currently published packages, not the unreleased Chamvi changes.

## Knowledge phase 1 contract check (2026-11-01, unreleased)

Checked against this file's contract map only (no fresh downstream checkout). `@chamvi/knowledge` phase 1 adds no env variable, CLI command, argument, exit code, signal, route, port, base image, sandbox RBAC or label and no model string format; the only `@chamvi/app` addition is the single-value token `AppToken.MODELS` (the engine module's model resolver), which is additive and not consumed downstream. No downstream change or PR is needed for phase 1.

## Knowledge phase 2 contract check (2026-11-02, unreleased)

Checked the chart's `charts/agent-app/values.yaml` at `057a72e6` (2026-11-02). Phase 2 adds one optional variable, `KNOWLEDGE_MODEL` (`'<provider>/<model id>'`, the managed collections' default embedding model), read only when the app lists `knowledgeModule()` (`packages/knowledge/src/module/`); unset, creating a managed collection answers 409 and nothing else changes. The chart carries it through its generic `env` map (plain values; the chart does not own the name, so no validation conflicts), and the provider key it needs through `secrets` like any model key. It also adds routes under `<basePath>/knowledge` (authenticated by the app's tokens, `chamvi_knowledge_read`/`chamvi_knowledge_write`); the chart's probes, ServiceMonitor and Ingress (a path prefix of `basePath`) need no change. Required downstream action: a chart README note (the variable, and that managed collections need a persistent repository across replicas), prepared after this PR merges with the owner's go; no template, schema or values change.

## Knowledge phase 3: the pgvector store (unreleased)

Checked against this file's contract map only (no fresh downstream checkout). `@chamvi/store-db-vector` (`vectorStoreModule()`, opt-in in the app's code) adds no env variable (it reads `DATABASE_URL`, or its own `url` option), route, port, CLI command, argument, exit code, base image, sandbox RBAC or label. Its migrations run with the store's (`chamvi migrate`, `MIGRATE`), so the chart's migrate path is unchanged. The database needs pgvector 0.8 or later (an image such as `pgvector/pgvector:pg18`) and a role that may run `CREATE EXTENSION vector`, or an operator who installed it. Required downstream action: the chart README's knowledge section names persistence through `vectorStoreModule()` and that the database needs a pgvector image; no template, schema or values change. Prepared after this PR merges, with the owner's go.

## Agent packages (#118)

Checked against this file's contract map only (no fresh downstream checkout). The new optional env variable `AGENTS` (comma-separated agent package specifiers, `packages/app/src/config/module.ts`) is not chart-owned: it passes through the generic `env` like `AGENTS_DIR`, so no template, schema or validation change is needed. The packages must be installed in the image (the app's `dependencies`), which is the image build's concern, not the chart's. `chamvi start --check` exit codes are unchanged (an unresolved package is one issue line, exit 2); `run-job` exits 1 with `package_agent_failed` for a failed package agent. No chart PR needed; an optional README row for `AGENTS` may follow.

## Private agents, mail and calendar tools (#157, #158, #159; 0.7.2)

Checked `main` at `75e74f2a` (after helm#26): `values.yaml`, `templates/deployment.yaml` and both sandbox network policies. No chart change. The new optional variables (`MAIL_ACCOUNTS`, `MAIL_<ID>_USER`/`_PASSWORD`, `CALENDAR_ACCOUNTS`, `CALENDAR_<ID>_USER`/`_PASSWORD`, `CALENDAR_TIMEZONE`) are read only by `toolMailModule()`/`toolCalendarModule()` and reach the pod through `secrets` (envFrom) or `env`. Their `_FILE` variants need a mounted file, which the chart cannot mount (no extra volumes); the plain variables suffice. The network policies select sandbox pods only, so the app pod's IMAP (993) and CalDAV (443) egress is unrestricted. The permission `agent:<name>:read` is token configuration, not a chart value.

## UUID v7 primary keys and the store baseline (0.8.0)

Checked against this file's contract map only (no fresh downstream checkout). The change adds no env variable, route, port, image, RBAC or label and no CLI command or argument. Two behaviors move: `chamvi start --check` also exits 1 on a database with the pre-baseline schema (the row above), and a deployment must point `DATABASE_URL` at a new, empty database (`migrateStore` refuses an old one with a message naming the upgrade guide). The chart never calls `start --check` itself and holds no database or schema (`DATABASE_URL` arrives through `secrets` or `env`), so no template, schema or test changes. Operators using the check as a pre-install hook get exit 1 on the old database until they switch it, which is the intended signal. No contract breaks; no chart PR needed. An optional README note in chamvi/helm: the first upgrade across this release needs a new database (follow-up, not opened). The refusal is temporary and goes in the chamvi version after the baseline.

## Connection store keyring (#165, #166, #167; 0.8.0)

Checked chart `master` at `39e1d30`: `charts/agent-app/values.yaml`, `templates/_helpers.tpl` and the README Secret table. `ENCRYPTION_KEYS` (`ENV_ENCRYPTION_KEYS`, `packages/app/src/keyring/constants.ts`) is optional and read only when a module resolves `AppToken.KEYRING` (`whatsappModule()`); a malformed value fails the start and `chamvi start --check`, naming the variable. It reaches the pods through `secrets` (`agent-app.envFrom`), so no template, values or schema change; helm#27 documents it. `chamvi run-job` pods resolve the keyring only to read stored secrets.

## Connection configuration and provider pages (unreleased)

Checked chart `master` at `ce1ffc81`: `values.yaml` and the Secret table. No chart change, and no existing env name changed (`GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY`, `GITHUB_WEBHOOK_SECRET`, `MAIL_*`, `CALENDAR_*` as before; a diff over `packages/*/src` removed no name). The new variables are optional and pass through `secrets` or `env`: `GITHUB_<NAME>_*`, `DISCORD_*` and `DISCORD_<NAME>_*`. `ENCRYPTION_KEYS` is required once the dashboard saves a connection, plain settings included (every row has a wrapped data key). The new routes (`/connection-types`, `/connections/:name/config`, `/ui-pages`, `/ui/ext/*`) sit under `basePath` and need no value; the network policies select sandbox pods only, so the app pod's Discord, IMAP and CalDAV egress is unaffected. CLI, port, probes, base image and sandbox RBAC are unchanged. A saved value takes effect at the next pod start, so a `Recreate` rollout is the restart.

## Static permissions (#184, unreleased)

Checked against this file's contract map (GitHub unavailable for a fresh checkout of the chart README): the chart passes `TOKENS` only through an existing Secret (`secrets`, envFrom) and never renders its value, so the new `permissions` format (`"*"` or a list of permission bindings; `["*"]` fails the start with `InvalidAgentDefinitionError`) needs no template change. Any README or NOTES example showing `"permissions":["*"]` becomes `"permissions":"*"`. No new env variable, route, port or RBAC change; an authup client for `authupModule()` needs `permission_read` and `token_introspect` with a realm scope of `ownOrNull` or wider (`own` does not reach the global definitions).

## authup snapshot and deadline (#206, #208, unreleased)

Checked `ce1ffc81` (2026-11-12): the chart names authup only in the Secrets table of `charts/agent-app/README.md.gotmpl` (`AUTHUP_SERVER_CLIENT_SECRET` with `AUTHUP_URL`, `AUTHUP_SERVER_CLIENT_ID`) and renders nothing authup-specific. The new optional `AUTHUP_TIMEOUT_MS` (`authupModule()`, positive integer ms, default 10 000, at most `TIMER_MAX_MS`) is a plain value for `env`; no template, schema or test change is needed. Optional chart README follow-up: name it beside the authup row. Operators upgrade the authup server to 1.0.0-beta.75 before chamvi (a policy type newer than the consumer denies). Runs stored before the upgrade carry an invoker without `bindings` and grant nothing; drain before upgrading.

## Permission owner client (#282, unreleased)

New optional env `AUTHUP_PERMISSION_OWNER` (`realm` default or `client`, anything else fails the start; `authupModule({ permissionOwner })`). In `client` mode the dashboard client (`AUTHUP_CLIENT_ID`, id or name) owns chamvi's permissions; without it the start fails. A plain value for `env`; no template, schema or test change. Chart README follow-up: a Secrets/env row for it (and the pending `AUTHUP_TIMEOUT_MS` row). With a dashboard client name, chamvi's client also needs `client_read`; a name that does not resolve fails the start (the pod crash-loops).

Defaults (same PR): `AUTHUP_SERVER_CLIENT_ID` defaults to `chamvi-server` (`AUTHUP_SERVER_CLIENT_SECRET` stays required), the new `AUTHUP_REALM` (realm name or id, default `master`) is sent as `realm_id` (a uuid) or `realm_name` (authup server beta.52 or later) on the client-credentials request and is the dashboard client's realm too, and the dashboard offers the authup login whenever `AUTHUP_URL` is set (client `AUTHUP_CLIENT_ID`, default `chamvi`). Plain `env`/`secrets` values; no template change. Chart README follow-up: `AUTHUP_SERVER_CLIENT_ID` optional with its default, an `AUTHUP_REALM` row, and the dashboard client note.

## OpenAPI document and Swagger UI (unreleased)

Checked against this file's contract map: `@chamvi/http` serves `GET <basePath>/openapi.json` and a Swagger UI under `<basePath>/docs` (unauthenticated, on by default). Both sit under `basePath`, so the Ingress prefix covers them and no chart value, template or probe changes.

## TypeScript entries in the CLI (#223, unreleased)

Checked 2026-11-15 against this file's contract map and `apps/cli/src/entry/module.ts`: the Deployment's `start` and the CronJob's `run-job` default to `dist/index.mjs`, a JavaScript entry that registers no TypeScript hooks and needs no tsdown; no CLI argument, exit code, signal, env name, route or image contract changes, so no chart change.

## Services over repository ports, a database layer for apps (#231, unreleased)

Checked 2026-11-17 against this file's contract map: no CLI argument, exit code or signal of an existing command, no env name or default, route, port, image or sandbox RBAC changes, so the chart needs no change. New: `chamvi migration` (row above) and `databaseModule()` of `@chamvi/app`, an app's own tables on the same `DATABASE_URL` (its own migrations table and lock `chamvi:db:<name>`, migrated at start with `MIGRATE` and by `chamvi migrate`, so the run-job CronJobs and a pre-upgrade `chamvi migrate` cover it). A start or run-job with `MIGRATE=false` exits 1 on pending store migrations (`store_not_migrated`), so a pod set that way crash-loops until a migrate job ran. An app with a database module needs `DATABASE_URL` in `secrets`: the image's `NODE_ENV=production` refuses its in-memory SQLite (exit 2). Optional chart follow-up: a documented pre-upgrade Job or CI step running `chamvi migration drift` with the Deployment's `secrets` (exit 1 on drift).

## Components and their status (#235, unreleased)

Checked 2026-11-18 against this file's contract map: no CLI argument, exit code, signal, env name or default, port, probe, image or sandbox RBAC changes, so the chart needs no change. `GET <basePath>/components` (permission `chamvi_component_read`) is a new route the chart does not use; `/healthz`, `/readyz` and `/metrics` are unchanged. The background jobs stop in the `stopping` phase, before the drain, and share one `DRAIN_TIMEOUT_MS` budget with it (the drain gets what the stop left), so the shutdown's worst case is unchanged (cli.md → *Signals*: 70 s with the defaults, under `FORCE_EXIT_MS` 90 s) and the grace guard holds.

## Remote agents and peers (unreleased)

Checked 2026-11-19 against this file's contract map: no CLI argument, exit code, signal, env name or default, port, probe, image or sandbox RBAC changes, so the chart needs no change. New: one route, `POST <basePath>/runs/:id/wake` (peers only), under `basePath` like every route, so the Ingress prefix covers it; the error code `peer_start_busy` (503 with `Retry-After`). A peer's incoming static token is an ordinary `TOKENS` entry (through `secrets`); its outgoing secret and the peer URLs are the app's own configuration of `peerModule()` (`@chamvi/peer/module`), which the app reads from whatever env names it chooses. The peer's approval link reuses the derived `PUBLIC_URL`.

## Env variable names (#302, 0.12)

Every chamvi-owned `CHAMVI_*` name lost its prefix (`MODEL`, `PROVIDER_<NAME>_*`, `TOKENS`, `PUBLIC_URL`, `BASE_PATH`, `SCHEDULER`, `MIGRATE`, `FORCE_EXIT_MS`, `DEPLOYMENT`, `SANDBOX_*`, `MAIL_*`, `CALENDAR_*`, `DISCORD_*`, `GITHUB_<NAME>_*`); `CHAMVI_GIT_TOKENS` is `SANDBOX_GIT_TOKENS`, `CHAMVI_UI_AUTHUP_CLIENT_ID` is `AUTHUP_CLIENT_ID` (the dashboard client), the server client is `AUTHUP_SERVER_CLIENT_ID`/`AUTHUP_SERVER_CLIENT_SECRET` and `CHAMVI_UI_AUTHUP_REALM_ID` is gone (`AUTHUP_REALM` for both). Unchanged: `PORT`, `HOST`, `DATABASE_URL`, `AUTHUP_*`, the default `GITHUB_*`, `OPENCLAW_*`. An old name is ignored, so the chart must set the new owned names (`BASE_PATH`, `SCHEDULER`, `PUBLIC_URL`, `DEPLOYMENT`, `SANDBOX_NAMESPACE`, `SANDBOX_PERSISTENCE`, `SANDBOX_STORAGE_CLASS`, `MODEL`, `PROVIDER_*`), check `env.FORCE_EXIT_MS` in the grace guard and refuse the new owned keys in `env`. A chart on the new names needs chamvi 0.12: with 0.11 the app ignores `SCHEDULER=false` and the Deployment fires every CronJob subscription a second time.

## Destinations of stored connections (#239, unreleased)

Checked 2026-12-24 against this file's contract map, not a chart checkout: no CLI argument, exit code, signal, route, port, probe, image or sandbox RBAC changes and no existing env name or default, so the chart needs no change. One new optional variable, `CONNECTIONS_ALLOW_PRIVATE` (`readConfig`, `true`/`1`/`false`/`0`, default `false`), not secret and not owned by the chart: it passes through `env`. A deployment whose dashboard-saved mail, calendar or GitHub connection points at an in-cluster server sets it before upgrading.

## Live reload of stored connections (#200, unreleased)

Checked 2026-12-24 against this file's contract map, not a chart checkout: no CLI argument, exit code, signal, route, port, probe, image or sandbox RBAC changes and no existing env name or default, so the chart needs no change. One new optional variable, `CONNECTIONS_POLL_MS` (`readConfig`, 1 to `TIMER_MAX_MS`, default 5000), not secret and not owned by the chart: it passes through `env`. A saved mail, calendar, GitHub or Discord change and a saved WhatsApp policy apply without a rollout; a value from env needs a new pod. Optional chart follow-up: any README or NOTES sentence that says a saved connection needs a new pod.

## Telegram bot channel (unreleased)

Checked 2026-12-25 against this file's contract map, not a chart checkout: no CLI argument, exit code, signal, route, port, probe, image or sandbox RBAC changes and no existing env name or default, so the chart needs no change. New optional variables of `telegramModule()` (`packages/chat-telegram/src/module/helpers.ts:variableOf`), each also as `<variable>_FILE`: `TELEGRAM_TOKEN` (a secret, through `secrets`), `TELEGRAM_USERS`, `TELEGRAM_CHATS`, `TELEGRAM_REQUIRE_MENTION` (through `env`), and `TELEGRAM_<NAME>_*` for a named instance. The app pod needs egress to `api.telegram.org:443`; no Ingress is needed. More than one replica needs `DATABASE_URL` (the poll lock) and a shared Chat state adapter. Follow-up PR after the release: a `TELEGRAM_TOKEN` row in the chart README's Secret table.

## Agent settings and stored model providers (unreleased)

Checked 2026-12-31 against this file's contract map, not a chart checkout: no CLI argument, exit code, signal, env name or default, port, probe, image or sandbox RBAC changes, so the chart needs no change. New routes under `basePath` (`/agents/:name/settings`, `/models`), one permission (`chamvi_agent_write`) and one store migration, run like any other. An agent without a model or with an unknown provider no longer fails the start on a database; `chamvi start --check` still exits 2 for it.

## Model gateway contract check (2026-12-31, unreleased)

Checked against this file's contract map only. New optional variable `MODEL_GATEWAY_URL`, read only by `modelGatewayModule()` (default `PUBLIC_URL` + `BASE_PATH`); it needs `ENCRYPTION_KEYS`. New route `POST <basePath>/model-gateway/<provider>/v1/messages[/count_tokens]`, authenticated by a run token. New sandbox image `ghcr.io/chamvi/sandbox-claude-code`. Required downstream action after the release: the sandbox egress policy must allow the app's port when the gateway is used (a new value, default off), which opens the whole port to the sandboxes, `/metrics` and the webhook mount included; `MODEL_GATEWAY_URL` from the release's Service.
