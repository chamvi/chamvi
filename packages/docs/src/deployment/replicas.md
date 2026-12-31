# Multiple Replicas

Running more than one replica of an agent app relies on the store. Core, the TypeORM store, HTTP intake and `@chamvi/channel-cron` coordinate through that shared store.

## Upgrading to untrusted-content gates

This upgrade requires downtime. **Do not run old and new runtimes against the same store**, even temporarily during a rolling deployment.

1. Stop **all old ingress, workers and approval pollers** across every replica and scheduled job. Wait for the processes to exit; draining executions alone is not sufficient.
2. With all old processes stopped, apply the custom-store migration and unfinished-run backfill. `@chamvi/store-db` needs neither: its baseline creates `chamvi_runs.taint`, and a database from before the [UUID baseline](/guide/upgrading#upgrading-to-0-8) is replaced by a new one. Suspend run-job CronJobs too: a pod they start at the old version creates untainted runs after the backfill.
3. Start **only new binaries** against the migrated store. Resumed legacy unfinished runs are conservatively tainted and may require outbound approval.

Old approval pollers do not understand the safe notification field: they can post a new gate's private argument-bearing `waiting.body` to its source channel. Old ingress and workers can create or checkpoint untainted runs after the one-time backfill. Shared claims and notification locks do not prevent either version-compatibility problem. See [Upgrading to 0.4](/guide/upgrading#upgrading-to-0-4) for the full procedure and [Writing a repository](/repositories/writing-a-repository#persist-run-taint) for the persistence requirements.

## What core already guarantees

With a shared, durable store such as the [database store](/repositories/database) (memory repositories cannot be shared), several `Engine`s coordinate without a leader:

- **One executor per run.** Run claims are leases (`claimTtlMs`, renewed every third of it). A replica that loses its lease stops writing.
- **One run per concurrency key.** Checked under a store lock, across replicas.
- **Shared numerical ceilings.** Agent and subscription `concurrencyMaxRuns` count running runs under an agent admission lock. Waiting approvals release numerical capacity but keep their keys. All replicas must use compatible definitions and complete admission operations inside the lock TTL. `MAX_CONCURRENT_RUNS` is still local to each engine, not a fleet cap. See [Concurrency](/guide/concurrency#shared-agent-and-subscription-ceilings).
- **One run per idempotency key.** `dispatch()` claims the key atomically; redeliveries to any replica return the same run.
- **Crash recovery.** Every replica's poll requeues runs whose claim expired, and the next execution continues from the latest checkpoint.
- **Graceful drain.** A terminating pod marks its unfinished runs `interrupted` and another replica picks them up.
- **Cross-replica cancel.** `cancel()` on any replica reaches the run's owner on its next poll.
- **One approval message.** A store lock per approval plus the message key (`<runId>:<approvalId>`) the channel dedupes on; a tool's `emit()` is recorded as an effect, so a redone step sends once.
- **Saved connections everywhere.** Each replica polls the stored connections (`CONNECTIONS_POLL_MS`) and applies a mail, calendar, GitHub, Discord, Telegram or WhatsApp policy change by itself, so for about one poll two replicas can use different values. See [When a saved change applies](/guide/ui#when-a-saved-change-applies).
- **One poller per Telegram bot.** [`telegramModule()`](/deployment/telegram#replicas) polls under a store lock per bot; the other replicas show `held_elsewhere`, send as usual and take over when the poller stops. The replicas also need a shared Chat `state` adapter, which holds the poll position.
- **Cron once per tick.** The cron channel ([`@chamvi/channel-cron`](/guide/scheduler)) takes a store lock per subscription and scheduled time (never released, so a late replica cannot fire the same tick again) and dispatches with an idempotency key built from the same pair. `engine.drain()` stops it before draining the runs.

Give each replica a distinct `owner` (the default `<hostname>-<pid>` already is in Kubernetes). See [Concurrency, Leases & Multi-Replica](/guide/concurrency).

## Encryption keys

**Every replica must run the same `ENCRYPTION_KEYS`.** Each replica judges with its own keys whether a stored connection can be read. One that lacks a key the others still hold lists the connection as `failed`, and a [reset](/guide/ui#when-stored-secrets-cannot-be-read) or repairing save it answers deletes secrets the others can still read. The app has no safeguard against this: only a running session (WhatsApp), which holds the connection's lease, is protected.

To rotate a key while replicas restart one after another:

1. Add the new key as a **later** entry on every replica: `k1:<old>,k2:<new>`. All can now read both.
2. Once every replica runs with it, put the new key first: `k2:<new>,k1:<old>`. New connections use `k2`; a save keeps the key of its row.
3. Once every replica runs with that, rewrap the existing rows, with the same env as the app (`DATABASE_URL`, `ENCRYPTION_KEYS`):

   ```bash
   npx chamvi connections rewrap
   ```

4. Remove `k1` on every replica once the command exits 0.

The command wraps each connection's data key under the first key and changes nothing else: secrets, sessions and settings stay as they are, no connection reloads, and the app can keep running. A dashboard save that meets it in the same moment can be refused as changed; save again. It exits 1 when a data key does not open, names that connection and leaves it unchanged ([what to do](/guide/ui#when-stored-secrets-cannot-be-read)). It can be repeated at any time. A replica that lacks `k2` cannot read a rewrapped connection, so do not run it before step 2 is complete everywhere.

## Webhooks and deployment

The HTTP app can accept deliveries on any replica. GitHub uses the delivery id as its default idempotency key, so a redelivery to another replica deduplicates through the shared store. A `202` means durable acceptance, not execution completion. Excess work remains queued, without a storage bound; use [channel HTTP policies](/reference/http#channel-http-request-limits) separately from execution ceilings.

The [Helm chart](https://github.com/chamvi/helm) defaults to one replica with the `Recreate` strategy. Raising the replica count requires a shared store and compatible definitions. Ingress settings do not configure the app's `trustProxy`; see [Ingress client addresses](/deployment/kubernetes#ingress-client-addresses-and-channel-bursts).
