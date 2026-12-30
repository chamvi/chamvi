# Reference: cloudflare/agents

- **Project:** [cloudflare/agents](https://github.com/cloudflare/agents), Cloudflare's agent SDK on Durable Objects (TypeScript). Packages: `agents` (base), `@cloudflare/think` (the opinionated agent loop), `@cloudflare/ai-chat`, `@cloudflare/codemode`.
- **Docs:** https://developers.cloudflare.com/agents/, mirrored in the repository's `docs/`.
- **Why referenced:** the same problems (durable runs, approvals, effects, compaction) with production evidence on crash loops.
- **Verified against:** commit `1a37b48` (2026-12-30): `agents` 0.38.1, `@cloudflare/think` 0.26.1. Source read only, nothing run.
- **Careful:** the files in `design/` say of themselves that they are unmaintained. They explain reasons; check behaviour in the source or `docs/`.

## Concept map (cloudflare/agents -> chamvi)

| cloudflare/agents | chamvi | Differences / notes |
|---|---|---|
| Agent = one Durable Object with SQLite and alarms | `Engine` over a store, runs with leases | Fibers, alarms, keep-alive and hibernation solve platform limits (128 MB, eviction) chamvi does not have. |
| Interrupted attempts: counted when the next attempt is admitted, never reset, default 5 (`packages/agents/src/chat/recovery-incident.ts`, `DEFAULT_CHAT_RECOVERY_MAX_INTERRUPTED_ATTEMPTS`; reasons in `design/rfc-chat-recovery-interrupted-attempts.md`) | `EngineLifecycle.recover()` (`packages/core/src/engine/lifecycle/module.ts`), no limit | #452. Rejected there: counting on the failure path (the write dies with the process), a wall-clock limit (ends healthy long runs), a reset on progress (a crash loop makes progress too). |
| `contextOverflow.reactive`: compact and call again once (`docs/think/index.md`); `classifyContextOverflow()` (`packages/agents/src/harness/think/harness.ts`) | `ExecutionCompaction.answerOverflow()`, `isContextOverflow()` | One retry per successful step. |
| `contextOverflow.proactive`: at 0.9 of `maxInputTokens`, from the last step's usage | `ExecutionCompaction` | Same threshold. |
| `chatStreamStallTimeoutMs`, off by default, counts tool time as silence (`packages/think/src/think.ts`) | the run's `timeoutMs` only | #454. |
| `action()` with a ledger keyed by `idempotencyKey`, else by tool call id (`packages/think/src/action-tools.ts`, `docs/think/actions.md`) | `defineEffectTool()`, `alreadyApplied`, `effectMarker` | Its ledger has no check for an effect that was applied but not recorded. |
| `action()` caps the output shown to the model and times out after 30 s | per tool (`@chamvi/coding`), compaction trims old results | No engine-wide cap in chamvi. |
| Durable approval of an action: parks and resumes, authorized once when it parks | `approve()`, answered by run and approval id | |
| Codemode: the model writes TypeScript that calls tools in a sandbox without network (`docs/codemode/`) | none | Needs a secure JavaScript sandbox and its own approval replay. |
| Sessions: a message tree, compaction as an overlay, rows never deleted (`design/sessions.md`) | checkpoints rewritten by a compaction, a `compaction` step | |
