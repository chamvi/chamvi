# hubwire

[tada5hi/hubwire](https://github.com/tada5hi/hubwire), package `hubwire`. Pinned to **0.2.4** (tag `hubwire-v0.2.4`, commit `2f081ff`); `@hubwire/test` 0.1.4 is a devDependency of `@chamvi/channel-cron`. `@chamvi/core` and `@chamvi/http` never depend on hubwire: they type what they read structurally.

## Map

| hubwire (`packages/hubwire/src/`) | chamvi caller | Notes |
|---|---|---|
| `clock/types.ts` `IClock`, `ClockTimer`; `clock/module.ts` `systemClock` | `packages/core/src/clock/types.ts` `IClock` | Same shape (`now()` epoch ms, `setTimeout(fn, ms)` returning `{ clear, unref? }`), so `engine.clock` passes straight into every `clock` option; no adapter. A wall-time clock only: a `performance.now()` clock drifts and must not drive a locked cron job. |
| `component/scheduled.ts` `defineScheduledComponent` | `packages/channel-cron/src/scheduler/helpers.ts` (`buildComponentOptions`, one component per cron subscription), `scheduler/module.ts` (`assertSchedulable`, a throwaway component without a clock) | Default `unref` (timers hold the process). `runOnStart: false`. `hooks.onSkip` is not wired: N - 1 replicas skip every tick as `locked`. |
| `component/types.ts` `IScheduleLock` | `packages/channel-cron/src/lock/module.ts` `createRepositoryScheduleLock()` | Over core's `LockService.acquire`, never released. |
| `component/interval.ts` `defineIntervalComponent` | `packages/app/src/modules/service/purge.ts` (`store-purge`), `modules/agents/watcher.ts` (`agents-watcher`), `modules/agents/retry.ts` (`agents-packages`), `packages/knowledge/src/knowledge/module.ts` (`knowledge-managed`, `runOnStart: true`) | Every one passes `unref: true` and `engine.clock`. A pass that failed throws after logging (no `hooks.onError`, except knowledge's), so `lastErrorAt` is set and `lastSuccessAt` is not. |
| `group/module.ts` `defineComponentGroup` | `packages/app/src/modules/components/module.ts` | Start in add order, rollback of a failed start, the reverse stop sweep and `status()` are hubwire's; chamvi bounds the group's `stop()` by `DRAIN_TIMEOUT_MS`. |
| `component/types.ts` `ComponentStatus` | core `ChannelStatus` (`channel/types.ts`), http `HttpComponent` (`components/types.ts`) | Structural: epoch ms `lastSuccessAt`, `lastErrorAt`, `lastRunAt`, `runningSince`. |

## Clock changes (croner 11, inside 0.2.4)

croner fires a fixed-time expression (one hour, one minute) skipped by the gap at the first valid time after it, cron-parser (behind `GET /schedules`) an hour later; an expression with several hours or minutes runs at both occurrences of a repeated hour and not in the gap. Both rules are checked in `packages/channel-cron/test/unit/hubwire.spec.ts`.

`trigger()` of `defineIntervalComponent` does not replace `createWake()` of `@chamvi/knowledge`: its loop needs the reason of a pass (a wake or the interval) and a backoff a wake does not cut.
