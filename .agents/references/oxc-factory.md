# Reference: oxc-factory

- **Project:** [oxc-project/oxc-factory](https://github.com/oxc-project/oxc-factory), agents that maintain open source repositories: triage, plan, build, review, rebase, dependency bumps. An application on Cloudflare Workflows and `@cloudflare/think` (see [cloudflare-agents.md](cloudflare-agents.md)), not a library.
- **Docs:** `docs/agents/` in the repository.
- **Why referenced:** a worked example of GitHub agents that merge without a human, and of the guards that takes.
- **Verified against:** tag `v1-final`, commit `2917626` (2026-12-27). Source read only, nothing run. Paths are relative to `apps/factory/src` unless they start with `docs/` or `.agents/`.
- **Careful:** no `LICENSE` file at that tag: take ideas, copy no code.

## Concept map (oxc-factory -> chamvi)

| oxc-factory | chamvi | Differences / notes |
|---|---|---|
| A refused or missing report is asked for again in the same conversation, at most twice per phase, naming the failing fields and never their values (`report-again.ts`, `schema-issues.ts`) | `output` fails with `validation_error` at once (`packages/core/src/engine/execute/run/settle.ts`) | #453. |
| All agent text reaches GitHub through `neutralize()`, `inlineCode()`, `fence()` (`markdown.ts`): no mentions, closing keywords or forged markers | `neutralizeTitle()` and fences in `packages/github/src/channel/helpers/render.ts` | #456, for the body of `github_propose_change`. |
| Skills and `AGENTS.md` come from the default branch, for a review from the base commit, never from the pull request's head or the sandbox (`guides-read.ts`, `skills-read.ts`, `docs/agents/review.md`) | `readRepositoryInstructions()` reads the checked-out workspace | A chamvi agent that reviews a pull request's checkout gets that pull request's own instructions. |
| Agents hold no credentials and write nothing: they return a report, the workflow does every write | effect tools, `approve()`, the trust gate | chamvi lets the model call the write and gates the call. |
| Merge policy: allowed paths per kind of change (`.agents/policy.json`, `review/report.ts` `mergeDecision()`) | the path allowlist of `github_propose_change` | |
| Eval: real past tasks at their original commit, scored with the production checks (`eval/`, `docs/agents/eval.md`) | none | A measurement, never a gate. |
| Permissions read live from GitHub, checked again in the run; an outsider's event never replaces a queued one (`run-queue-decision.ts`) | subscriptions, `concurrencyKey` | |
