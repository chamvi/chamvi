---
name: release-chamvi
description: Release chamvi end to end - align and merge the release-please PR, wait for npm, adopt the release in chamvi/helm and chamvi/agent-template, release the helm chart and check the release notes the maintainer agent writes. Use when asked to "release chamvi", "ship the release PR", "bump helm and the template", or "do the downstream adoption".
---

# release-chamvi

> One chamvi release, from the open release-please PR to a published `agent-app` chart, in phases. Stop for the owner's OK at every ⛔.

Uses the plugin skill `skills:release-versions-align`; follow it where named, this file only adds what is chamvi-specific. Work in worktrees under `/opt/projects/chamvi/worktrees/<repo>-chamvi-<minor>` (the main clones of helm and agent-template often have feature branches checked out). Every merge is a squash merge with the PR title; no em dashes and no AI attribution in commits, PRs or release bodies.

## Phase 1: align the release PR

1. Run `skills:release-versions-align`.
2. chamvi-specific: `linked-versions` never aligns anything here. With `include-component-in-tag: false`, release-please's `getComponent()` returns `''`, so the plugin finds no group members (the release run warns `Multiple paths for : ...`) and each package gets the bump of its own commits: below 1.0 a `feat:` or `fix:` is a patch and only a breaking commit moves the minor, so a package without a breaking commit since the last tag lags (`0.<prev>.1`). Fix every lagging package with one direct `fix:` commit on master that touches each of them (the entry file's copyright year, else a comment line) and carries the footer `Release-As: <version>`: release-please pins the version of every package the commit touches, for this release only, so nothing needs unpinning afterwards. A plain `fix:` touch is not enough (it yields the patch). Do not use a top-level `"release-as"` in `release-please-config.json` (it freezes every later release until a second commit removes it), and do not turn on `include-component-in-tag`: it changes the single `v<version>` tag.
3. Re-check the PR until every `package.json` and the manifest show the group version.
4. ⛔ Ask before merging the release PR.

## Phase 2: publish

1. Watch the `release.yml` run of the merge commit (`gh run watch <id> --exit-status`); its `Publish` step logs `[success] Published @chamvi/<pkg>@<version>` per package.
2. Take the `Publish` log as the proof of publication. Every registry read (`npm view`, `/<pkg>/latest`, even the full `https://registry.npmjs.org/@chamvi%2f<pkg>` document) is a CDN copy that lags 15 minutes or more and mixes old and new versions; before Phase 4 only the packages the template installs must resolve (`npm install` then `npm ls --all | grep @chamvi`).

## Patch releases

A patch without a migration, env variable, route, CLI or image change touches nothing under `charts/agent-app`: helm gets the fixture and `Source:` bump only, titled `chore: track chamvi <version>` (release-please counts a commit for `agent-app` only under `charts/agent-app`, so a `fix:` elsewhere cuts no chart release anyway), the template a dependency bump without a README block, and Phases 5.2 and 5.3 are skipped.

## Phase 3: chamvi/helm

Read `.agents/references/helm.md` and the PR descriptions of the release for downstream notes ("Downstream: ..."). Then, in a worktree off `origin/master`:

| File | Change |
|---|---|
| `ci/app/package.json` | `@chamvi/app`, `@chamvi/cli` to `^<version>` |
| `scripts/tests/test_ci.py` | `test_fixture_installs_the_published_packages` pins the minor line (`^0.<minor>.`): move it with the fixture |
| `.agents/references/chamvi.md` | the `Source:` line (tag, short sha, date) plus a row per new env variable or route the chart touches |
| `charts/agent-app/README.md.gotmpl` | "Upgrading chamvi with CronJobs": one paragraph per minor (store migration or not, downtime steps, links to `https://chamvi.dev/guide/upgrading#upgrading-to-0-<minor>`); new optional features under their own section |

Run `make generate` (docker; a first run can fail while images pull, run it again), `make test`, commit, then `make drift` (it needs a clean tree). Title `fix(agent-app): document the chamvi <minor> upgrade`: `fix` makes release-please cut a chart release, a `docs:`/`chore:` would not.

## Phase 4: chamvi/agent-template

In a worktree off `origin/main`: bump `@chamvi/app`, `@chamvi/cli`, `@chamvi/ui` to `^<version>`, `npm install` (check `npm ls --all | grep @chamvi` all resolve to the version), add a "For 0.<prev> to 0.<minor>" block under "Upgrading chamvi" in `README.md`, and mention new env variables in `.env.example` and `.agents/deployment.md`. Verify as CI does:

```bash
npm run lint && npm run typecheck && npm run test && npm run build
ANTHROPIC_API_KEY=ci-placeholder-not-a-real-key SCHEDULER=false \
TOKENS='[{"value":"ci-placeholder-token-0001","id":"ci","permissions":[]}]' \
node node_modules/@chamvi/cli/dist/cli.mjs start --check
```

Title `chore: upgrade to chamvi <minor>`. The template has no release workflow and no releases: no release notes there.

## Phase 5: land and release helm

1. Open both PRs (evidence-based bodies: what changed, what was run), wait for `gh pr checks <n> --watch`, squash-merge both.
2. helm's `release` workflow (release-please) opens `chore: release master` with the root and `agent-app` at the next patch. ⛔ Ask before merging it.
3. The merge runs release-please plus `tada5hi/hevi`. A `failed to perform "Tag" on destination: sha256:...: not found` from the ghcr push is transient: `gh run rerun <id> --failed` (hevi is idempotent). Confirm with `helm show chart oci://ghcr.io/chamvi/helm/agent-app --version <chart>`.

## Release notes

Never write them by hand: the maintainer agent of tada5hi/agents-dev rewrites every bot-created stable release highlights-first (the chamvi `v<version>` release and helm's `agent-app-<chart>` component release in one run each) and marks the body `<!-- release-notes:rewritten -->`. Small patch releases are skipped. Check for the marker (`gh release view <tag> --repo <repo> --json body`); if a release that should have notes lacks it, ask the owner before forcing a run with a comment `/agent release-notes <tag>` (the exact tag) on any issue or PR of that repository.

## Finish

Remove the worktrees and their local branches, then report each published version and link (chamvi release, npm, chart release, OCI).
