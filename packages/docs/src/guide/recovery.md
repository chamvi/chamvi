# Cancel, Drain & Recovery

## Starting and stopping

| Method | What it does |
|---|---|
| `start()` | Recovers abandoned runs, starts polling and starts queued runs |
| `stop()` | Stops the poll only. Runs in progress continue, and `dispatch()` still works |
| `drain({ timeoutMs })` | Graceful shutdown, see below |
| `idle()` | Resolves when nothing runs in this process and nothing more can start |
| `isDraining` | `true` from `drain()` until the next `start()` |

## Cancel

`engine.cancel(runId)` depends on where the run is:

| Run | Result |
|---|---|
| Executing in this engine | Aborted; settles `cancelled` and `cancel()` resolves once it settled |
| `queued` or `waiting` | Marked `cancelled` directly |
| `running` on another replica, or `interrupted` | Gets `cancelRequested: true`. The owner aborts it on its next poll (within `claimTtlMs / 3`); an interrupted run is settled `cancelled` on recovery, without a model call |
| Settled | Throws `InvalidRunStateError` |
| Unknown | Throws `RunNotFoundError` |

<<< @/snippets/shutdown.ts#cancel

If the local execution loses its lease while being cancelled, `cancel()` throws `InvalidRunStateError`: the run was not cancelled and may now execute on another replica. A cancel that races a pause cancels the run the pause left waiting, without sending the approval message.

## Drain

`drain({ timeoutMs })` is the shutdown path for a process that receives `SIGTERM`:

1. It stops polling and starting runs. `dispatch()` still stores runs as `queued`, for another replica.
2. It waits up to `timeoutMs` (default 30 s) for in-flight runs to settle.
3. It aborts the rest and marks them `interrupted`, with their claim released. The writes of a step that already completed land first.

<<< @/snippets/shutdown.ts#shutdown

`createEngine` stands for the engine of your app, built on the repositories every replica shares ([Database store](/repositories/database)); with [`@chamvi/app`](/guide/app) the app builds it.

Only the drain deadline keeps the event loop alive; the engine's other timers never do. Pick a `timeoutMs` below your platform's grace period (Kubernetes' `terminationGracePeriodSeconds`).

## Recovery

`recover()` runs on `start()` and on every poll. It looks at every `running` or `interrupted` run:

- A run executing in this engine is left alone (unless another replica requested its cancel).
- A run with a live claim of another owner is left alone.
- Any other run (claim expired or released) is claimed atomically and requeued.

The next execution continues from the latest checkpoint. A step whose checkpoint never landed runs again; [effect tools](/guide/effect-tools) keep its side effects from repeating. A checkpoint whose transcript is malformed (a tool result without its call, a call answered twice) fails the run with `validation_error` before any tool or model call. `recover()` resolves the number of runs it requeued.

### Crash limit

A run that kills its process before the next checkpoint (out of memory, a native crash) would start again from the same checkpoint after every restart, pay for the model call again and take the other runs of the process down with it. So `recover()` counts each time it finds a run `running` with an expired claim, in `run.crashes`, and the fifth crash fails the run with `crash_limit` instead of requeueing it. A run whose cancel was requested settles `cancelled` instead.

- A crash counts for every run the process executed, also the healthy ones, and so does a lease lost to a store outage. A drain never counts.
- The count is never reset, not by a checkpoint either.
- The stand-in of a [remote agent](/guide/remote-agents) that waits to send its start again does not count: its own deadline ends it.

`recoveryMaxCrashes` on the engine sets the limit: a positive integer (the crash that fails the run, default `5`), or `false` for none.

| Cause | Status left behind | Picked up |
|---|---|---|
| `drain()` | `interrupted`, claim released | on the next `recover()` of any engine |
| Crash or kill | `running`, claim expires | after the lease expires, on the next `recover()`, up to the [crash limit](#crash-limit) |
| Lost network to the store | `running` until the lease expires | as for a crash; the old owner stops writing once it notices |

The memory repositories lose everything with the process, so recovery across restarts needs a durable store.
