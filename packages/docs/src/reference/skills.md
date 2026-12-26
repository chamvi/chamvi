# @chamvi/skills

Optional skill types, validation, catalogs, runtime loading and filesystem verification, including startup or setup/build preparation for explicitly selected Git skill sources. Requires Node >=26.0.0, like core/app, with Git for source preparation.

```bash
npm install @chamvi/skills @chamvi/core
```

## Runtime contracts

Skill data types and catalogs are exported by `@chamvi/skills`:

```ts
import type { ToolSet } from 'ai';

export type SkillIdentity = Readonly<{
    name: string;
    version: string;
    hash: string
}>;
export type SkillMetadata = SkillIdentity & Readonly<{ description: string; ignoredFields: readonly string[] }>;
export type Skill = SkillMetadata & Readonly<{ body: string; references: Readonly<Record<string, string>> }>;
export interface ISkillSource {
    readonly skills: readonly SkillIdentity[];
    load(options: { signal: AbortSignal }): Promise<readonly Skill[]>;
}
export type SkillCatalog = Readonly<{
    skills: readonly SkillMetadata[];
    instructions: string;
    tools: ToolSet
}>;
export type LoadedSkill = {
    name: string;
    version: string;
    hash: string;
    reference: string | null;
    content: string;
    references: string[];
};

function createSkillCatalog(skills: readonly Skill[]): SkillCatalog;
```

`SkillCatalog.instructions` remains metadata-only text for manual composition. The first-class runtime converts nonempty catalog text into a frozen system-message array (an empty catalog contributes `[]`), appended after the configured agent instructions. `SkillContribution.instructions` accepts core `AgentInstructions`, including legacy strings.

Core exports only the generic integration protocol. It coordinates preparation, cancellation and contributed tools; the optional runtime owns content validation, catalogs, source caches and fingerprints. Core/app work without skills installed, and the skills main entry has no app dependency.

<<< ../../../core/src/skill/types.ts{ts}

For custom reviewed values or loaders, adapt the raw contract before using a `skills` array:

```ts
import type { SkillInput } from '@chamvi/core';
import type { ISkillSource, Skill } from '@chamvi/skills';

function defineSkill(value: Skill): Skill & SkillInput;
function defineSkillSource(value: ISkillSource): ISkillSource & SkillInput;
```

Import both functions from `@chamvi/skills`. They validate/copy supplied values and attach the runtime without I/O or registration. They do not independently fetch or hash-verify supplied text; custom loaders own retrieval and verification against reviewed pins. `createSkillCatalog(rawSkills)` creates a standalone manual catalog, not a first-class engine input.

## gitSkills

```ts
import { gitSkills } from '@chamvi/skills';

function gitSkills(options: GitSkillsOptions): ISkillSource & SkillInput;
```

<<< ../../../skills/src/source/types.ts{ts}

This pure factory copies source configuration and reviewed headers. Pass its result to app/engine `skills` defaults or an agent's extra `skills`. Engine preparation verifies exactly the declared identities before publishing immutable results. No `/module` entry or app module is needed. See [Approved skills](/guide/skills) for startup ordering, cancellation, deployment and replay limits.

## Local snapshots and manual catalogs

```ts
type ApprovedSkill = {
    name: string;
    version: string;
    directory: string; // absolute runtime path
    hash: string; // independently reviewed lowercase SHA-256 digest
};

function hashSkillBundle(directory: string): string;
function loadSkillBundle(approved: ApprovedSkill): Skill & SkillInput;
function loadSkillBundles(approved: readonly ApprovedSkill[]): SkillCatalog;
```

The singular loader verifies and returns a ready snapshot for first-class `skills` arrays. The plural loader returns the supported manual catalog (`skills`, metadata-only `instructions`, `tools`); callers compose it explicitly and guard `load_skill` collisions. Hashing is a separate review aid and never grants approval. All helpers read only when explicitly called; imports do no I/O. Bundle bounds and digest framing are in the [guide](/guide/skills#bundle-format-and-bounds).

## prepareSkills

```ts
function prepareSkills(options: PrepareSkillsOptions): Promise<readonly PreparedSkill[]>;
```

<<< ../../../skills/src/prepare/types.ts{ts}

`source` is an operator-configured local Git repository path, Git URL or GitHub shorthand (`owner/repo`, or `owner/repo/sub/dir` to search only that folder). `revision` must be a full 40-character commit SHA; the source is cloned at that commit and the checked-out commit must match it. A source starting with `-`, embedded refs (`#ref`, `github.com/<owner>/<repo>/tree/<ref>` and GitLab `/-/tree/<ref>` URLs; the commit pin overrides a ref other hosts may carry, and the shorthand `owner/repo/tree/main` is read as the folder `tree/main`), query strings (`?version=`, `?path=`), skill filters and version suffixes (an `@` outside a URL and outside an scp-style `user@host:path`, such as `owner/repo@skill`), a subpath with `..` and Git remote-helper transports (`ext::`, any `<transport>::`) are refused before anything is fetched, and so is a source that is not a Git repository (a well-known endpoint, for example). Local repositories are cloned at that commit, excluding working-tree edits. Names use `^[a-z][a-z0-9-]{0,63}$`, must be unique, and must each resolve to exactly one discovered skill. Discovery reads the standard locations (the repository root, `skills/` and its `.curated`, `.experimental` and `.system` folders, agent skill folders such as `.claude/skills`, plugin manifests) and searches the whole tree only when those hold no skill. A skill outside the standard locations of a source that has standard-location skills is not found; a second folder deeper in the tree (a vendored copy) declaring a selected name does not make it ambiguous, while two standard-location folders declaring it do. The SDK initialises Git submodules inside the folders it searches, at the commits the pinned superproject records, and prints one `console.warn` when that fails. Only submodules on the source's own host are fetched: a `.gitmodules` naming another host never makes preparation contact it. Before anything is copied, preparation fetches the pinned commit a second time without file contents (plain `git fetch --filter=blob:none`) and inspects its tree: a tracked symlink anywhere in the source refuses it, and so does a submodule at, inside or around a selected skill folder (paths compared ignoring case). A copied skill folder that holds a `.git` entry is refused as well. Submodules elsewhere are allowed. The tree listing may be up to 64 MiB (some 250,000 files with long paths); a larger source is refused. For a GitHub source the SDK also makes an unauthenticated request to `https://api.github.com/repos/<owner>/<repo>` (privacy and the canonical repository name). Return order follows `names`; paths are absolute.

`directory` is a dedicated managed corpus, created if missing. Preparation refuses symlinks and nonempty unowned directories. A `.chamvi-skills` ownership marker lives at its root, outside the individual bundles. Successful replacement removes the previous corpus, including previously selected names. Do not put application files there.

Selected copies and optional `verify` callbacks run in sibling staging before promotion. A verifier must throw to reject and return no value on success; any returned value is refused, including a boolean comparison. A missing/ambiguous selection or failed verifier leaves old output intact. Promotion failure restores the previous directory; a filesystem failure that also prevents restoration preserves the backup in the sibling staging directory. A sibling `.<directory-name>.chamvi-skills-lock` guard refuses concurrent preparation of the same target. The guard records its owner (host, process id, process start, creation time). A held guard is refused with a `ChamviError` of code `SKILL_PREPARATION_LOCKED_ERROR_CODE` (`skill_preparation_locked`) whose message names the guard path. A guard a crashed preparer left (a force exit or an OOM kill during the uncancellable clone, on a persistent volume) is recovered on the next attempt when its process no longer runs on this host, when the same process id belongs to a restarted process or to this process without holding it (a failed release), or once it is older than the stale bound whatever host holds it: `SKILL_PREPARATION_LOCK_STALE_MS` (1 hour), or twice `SKILLS_CLONE_TIMEOUT_MS` when you raised the SDK's clone timeout above 30 minutes, so a live slow clone on another replica keeps its guard. Recovery takes a second `<guard>.recover` guard (itself removed after a minute), so two recovering processes never remove a guard a third took meanwhile. Cleanup normally removes checkout, staging and guard.

Failures carry no raw source URLs, credentials, file bodies or verifier errors, and fall in three classes:

| Error | When | Exit code of a `run-job` of the agent |
|-------|------|------|
| `InvalidAgentDefinitionError` | Invalid options or source, a commit other than the pin, a tracked symlink, a submodule at, inside or around a selected skill, a missing or ambiguous selection, a refused verifier, an unowned target, an authentication failure, a repository that does not exist (GitHub's "not found", a missing `file://` path, an HTTP 404) | 2 |
| `ChamviError` `skill_preparation_locked` | Another preparation holds the target's guard | 1 |
| `ChamviError` `skill_preparation_failed` (`SKILL_PREPARATION_FAILED_ERROR_CODE`) | Retryable: a clone or fetch that failed otherwise (network, timeout, a pinned commit the SDK could not fetch: the SDK reports a network failure and a missing commit alike), the second fetch of the pinned commit, a commit the SDK could not read, an unrecognised SDK failure, a filesystem failure while staging, copying, promoting or cleaning up | 1 |

While the SDK runs, the warnings of its YAML parser are dropped: they go through `process.emitWarning` as a `YAMLWarning` or as an untyped string with one of the parser's own texts, and quote the source frontmatter. Every other warning passes through. A cancellation that arrives while an SDK or Git call is running rejects with the abort reason once the call settled, even when the call then fails.

The agents folder treats all three alike: the agent is an issue, the others start, and polling retries with backoff. Importing the package performs no preparation. The package never changes the process cwd, invokes the skills CLI or executes source scripts. It copies source assets using the SDK's installer rules; independently reviewed bundle hashes detect omissions or changed bytes. Git LFS content remains pointer files. Preparation alone grants no runtime approval or tools.

## Verified runtime loading

Review and record content hashes independently, then verify staged copies before replacement. This example's imports and public types are Chamvi's own, independent of the source backend:

<<< ../../../skills/test/fixtures/readme-example.ts{ts}

The app owns source/commit configuration, role profiles and reviewed pins. Combine selected names and pins before constructing one manual catalog. Append `catalog.instructions` to role instructions and compose `catalog.tools` explicitly, checking for a `load_skill` collision. This manual workflow may run in a setup/build task with already deployed assets. For runtime installation, prefer `gitSkills()` and let the engine own preparation and cancellation. See [Approved local skills](/guide/skills) for runtime validation, permissions and deployment.

Chamvi prepares sources with the [`skills`](https://github.com/vercel-labs/skills) package, a dependency of `@chamvi/skills`. Consumers do not import it or its types.

`signal` is optional for `prepareSkills`. Cancellation is checked around clone/copy/verification phases and before promotion. The SDK receives it but cannot interrupt a running clone, so cloning is awaited to actual settlement before cleanup. Promotion/rollback is completed once entered. Stop may wait for cloning; no bounded-fast-shutdown guarantee is made. Git providers require runtime Git (absent from the base Node 26 image), writable corpus/tmp space, source credentials/network and sufficient startup probe time.

The SDK's clone falls back to the host's own credentials when an HTTPS clone of a GitHub repository fails authentication: it runs `gh auth status` and `gh repo clone` with the host's GitHub CLI login, then retries over SSH (`git@github.com:<owner>/<repo>.git`, `GIT_SSH_COMMAND` or `ssh -o BatchMode=yes`) with the host's SSH agent and keys. On a server this means a private source can be fetched with whatever `gh` login, `~/.ssh` keys or forwarded agent the process can reach, not only the credentials you configured for Git. Run the app as a user without a `gh` login or SSH keys (the base image's uid 1000 has neither), or give it exactly the read-only deploy credential the source needs. The second, file-less fetch of the pinned commit uses plain Git with that credential only, without these fallbacks: a private source the SDK can reach only through `gh` fails there with the retryable error.

The SDK's clone also reads tokens from the environment and sends them as an authorization header, to the matching host only:

| Variables (the first one set wins) | Sent to |
|------|------|
| `GITHUB_TOKEN`, `GH_TOKEN` | `https://github.com`, or the host in `GH_HOST` |
| `GITLAB_TOKEN`, `CI_JOB_TOKEN` | `https://gitlab.com`, or the origin in `CI_SERVER_URL` |

A token in these variables is **not enough** for a private source: the second fetch is plain Git, which does not read them, so preparation fails with the retryable error. Give Git itself the read-only credential, for example a `credential.helper` in the Git configuration of the app's user; the token variables are then not needed. A token set for another purpose (a `GITHUB_TOKEN` for the agent's tools) is offered to every GitHub source the app prepares, so scope it accordingly.

Prebuilt local snapshots need only the deployed readable bundle files.
