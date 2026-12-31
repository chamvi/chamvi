# WhatsApp

[`@chamvi/chat-whatsapp`](#createwhatsappchat) connects an agent to a WhatsApp account through WhatsApp Web, using [Baileys](https://www.npmjs.com/package/baileys) `7.3.1`. The account appears as a linked device; messages from allowed senders start runs, and tools reply in the same chat.

```bash
npm install @chamvi/chat-whatsapp @chamvi/chat @chamvi/core @chamvi/http chat baileys@7.3.1 --save
```

`@chamvi/chat`, `@chamvi/core`, `chat` and `baileys` are peer dependencies; `baileys` is pinned to exactly `7.3.1`, the version the adapter's identity rules were verified against. The package uses only `@chamvi/chat`'s public API: its channel is a [`chatChannel()`](/reference/chat#chatchannel) with the WhatsApp hooks passed as [`platform`](/reference/chat#platform-packages), so subscriptions, replies, approvals, memory and trust work as described there.

::: danger Unofficial protocol
WhatsApp Web through Baileys is not an official WhatsApp API. WhatsApp can change the protocol, and it can restrict or ban an account that automates it. Use an account you can afford to lose, keep the volume personal, and keep a way back (your previous setup) until the connector has run for a while.
:::

## Readiness checklist

Before a live cutover:

1. **A session store.** With `@chamvi/app`, [`whatsappModule()`](#with-chamvi-app) keeps the session sealed in the app store (PostgreSQL through `@chamvi/store-db` in production) under `ENCRYPTION_KEYS`. Without the app, `createStoreWhatsAppAuth()` does the same over a [connection vault](#session-store), or you write an `IWhatsAppAuthProvider` that persists the creds and every signal key write atomically, serializes writes, keeps the session secret (it is the account) and takes it exclusively. Baileys' `useMultiFileAuthState` alone is not that.
2. **One connector.** One deployment per account, `Recreate` (stop, then start), one replica. Two processes on one session replace each other (440) and can corrupt the signal state. The `agent-app` chart's Recreate strategy fits.
3. **The sender policy.** List phone number jids and group jids explicitly, in code or [on the dashboard](#the-policy-on-the-dashboard); `{ open: true }` lets anyone write, with `resolveInvoker` as the only gate.
4. **An approval URL** into the chamvi UI, and an owner principal that can answer there. Approvals are answered in the UI, or with `answers` by a reply in a direct chat (see [Answers in the chat](/reference/chat#answers-in-the-chat)): a swipe reply answers the approval it quotes, a plain reply only when exactly one approval is open in that chat; a swipe reply to any other message, to an approval that is no longer open, or whose quoted id WhatsApp does not carry, is an ordinary message.
5. **Memory**, if the agent uses `conversation: true`: a store with conversations (PostgreSQL through `@chamvi/store-db` for restart-durable memory) and a `conversations.authorize` policy. A group is one memory (`group:<group jid>`), shared by its members.
6. **Trust.** Runs are tainted by default: tools marked `guardWhenTainted` need approval. Replies to the source chat are not gated; do not set a `defaultAddress` unless that chat may receive whatever a tainted run produces.

## Pairing

The first start of an unpaired session emits a QR reference (it rotates periodically until scanned: Baileys shows the first for 60 s, each later one for 20 s). With `whatsappModule()` it shows on the WhatsApp page of the dashboard, live, to a principal holding `chamvi_connection_write` for the connection. That page ships in `@chamvi/chat-whatsapp-ui`: add [`chatWhatsappUiModule()`](/guide/ui#connection-pages) to the app's modules, open `<uiBase>/ext/chat-whatsapp?connection=<name>` under the app's `basePath` (`<uiBase>` is `/ui`; a dashboard elsewhere needs the same value in `chatWhatsappUiModule({ uiBase })`, see [Connection pages](/guide/ui#connection-pages)) and scan it with the phone (WhatsApp, Linked devices, Link a device). With `createWhatsAppChat()` it goes to `onPairing`; render it there. Either way it is never logged. There is no phone-number pairing code yet. Once paired, the session is stored and later starts connect without a QR.

## Session store

`whatsappModule()` stores the session as a **connection** of the app: one row per connection (its name, type `whatsapp` and data key) and one entry per Baileys value (`creds`, `key:<type>:<id>`), each sealed with AES-256-GCM under the connection's data key and bound to its connection and entry name. The data key is wrapped by the first key of `ENCRYPTION_KEYS`; the store holds sealed bytes only.

```bash
# one key: <id>:<base64 of 32 random bytes>
ENCRYPTION_KEYS="k1:$(openssl rand -base64 32)"
```

| Topic | What to know |
|---|---|
| The key | One `ENCRYPTION_KEYS` per app, shared by every replica and pod of it; keep it in a secret (the chart's `secrets`). Ids follow the agent-name rule. A malformed value fails the start and `chamvi start --check`, naming the variable, never echoing the value. `chamvi run-job` pods do not need it (a job resolves no keyring). |
| Rotation | Put the new key first and keep the old one: `k2:<new>,k1:<old>`. New connections use `k2`; rows wrapped under `k1` stay readable. There is no re-encrypt command, so keep `k1` while any row uses it (the column `key_id` of `chamvi_connections` names the key of each row). With several replicas see [Encryption keys](/deployment/replicas#encryption-keys). |
| Losing the key | The session cannot be opened and the connection shows `failed`: put the key back, or use **Reset session** and pair again. See [Losing the key](#losing-the-key). |
| Exclusive | A process holds the session through the store lock `connection:<name>` (TTL `leaseTtlMs`, default 60 s, renewed every third of it), each session under its own owner token; every write is fenced by that lease in the same transaction, so a session that lost it writes nothing. |
| kill -9 | The next start comes up, shows the connection `held_elsewhere` and retries on its own; once the old lease expires (at most `leaseTtlMs`, plus one backoff step of at most 30 s) it connects with the stored session. Every stored batch of signal keys is all or nothing. |
| Reset | A logged-out session, one that cannot be opened (a lost key), or one you want to drop: **Reset session** on the Connections page (`POST /connections/<name>/reset`, `chamvi_connection_write`, `202` once started) deletes the stored session under the lease, recreates it with a fresh data key and reconnects, so a new QR appears; no restart. While the connection is `held_elsewhere` the reset is refused (`409`) and nothing is cleared or queued: reset it on the replica that holds it, or once the stale lease expired. |

### Losing the key

A session sealed under a key that is not in `ENCRYPTION_KEYS` cannot be opened. The app starts, the WhatsApp page shows the status `failed`, and neither the page nor the log names the missing key. Look for:

- the status `failed` right after a start, with no QR code,
- the log entry `whatsapp error` with the error message `Acquiring the WhatsApp session failed; the connection retries.`, later `Acquiring the WhatsApp session failed <n> times in a row; retrying about every 5 minutes.` Another failure to open the session, such as a database error, logs the same lines,
- the key id: when the `key_id` of the connection's row in `chamvi_connections` is no id in `ENCRYPTION_KEYS`, the key is the cause.

Two ways out:

- **The key still exists:** add it back as a later entry of `ENCRYPTION_KEYS` and restart. The session stays paired.
- **The key is gone:** use **Reset session** on the WhatsApp page. It deletes the old session, creates a new data key under the first key of `ENCRYPTION_KEYS`, keeps the saved senders, groups and mention rule, and shows a new QR code to pair again.

The [Reset connection](/guide/ui#when-stored-secrets-cannot-be-read) of other connections is not offered here: it repairs stored secrets, and WhatsApp has none, only its session.

## Connection and recovery

| Event | What happens |
|---|---|
| WhatsApp Web version | Before every socket (each connect and reconnect) the current version is looked up at web.whatsapp.com (`lookupVersion`), bounded by `WHATSAPP_VERSION_LOOKUP_TIMEOUT_MS` (5 s) and the stop. A failure, a timeout or no version uses Baileys' built-in one, reported once (`whatsapp_connection`) until a lookup succeeds; when WhatsApp rejects an outdated version (a close with status 405), the next reconnect announces the current one. `socketOptions.version` turns the lookup off |
| Unexpected close (network, server restart) | Reconnects with backoff on the clock: 2 s growing by 1.8 to 30 s, ±25 %, 12 attempts in a row, then one `whatsapp_connection` report with the last status code and an attempt about every 5 minutes, without an end; an open starts over |
| Logout (401: the device was removed on the phone) | Status `logged-out`, `whatsapp_logged_out`, no reconnect. Reset the session (dashboard or `reset()`) and pair again; the lease stays held meanwhile |
| Session held at start (another process, or a crashed one within its lease TTL) | Status `held-elsewhere`; the start does not fail: it retries with the reconnect backoff, without a cap, until the lease is free or the channel stops (reported once per hold, `whatsapp_auth`) |
| Session store failing (the database, a wrong key) | Status `failed`, `whatsapp_auth` with the cause; retried with the backoff 12 times, then one `whatsapp_connection` report and an attempt about every 5 minutes, without an end or further reports. A reset still pending by then is dropped, since a late one could delete a session another process saved: reset again |
| Replaced (440: another client took the session) | `whatsapp_connection`, no reconnect: stop the other connector first |
| Stop | Ends the socket (at most 30 s), refuses later auth writes, then waits for pending ones and flushes the lease, then releases it, within another 30 s. A failed flush is reported (`whatsapp_auth`) and the lease released all the same (the failed writes are lost); writes past the 30 s are reported and the lease is released once they settle. A dead link that holds the socket's end for its 30 s does not keep the lease |

A stop takes at most the socket's end (30 s) and the auth settling (30 s), plus the channel's wait for messages still being accepted (`CHAT_STOP_TIMEOUT_MS`, 30 s) and the Chat's shutdown. Only when every phase runs to its bound does that reach the CLI's 90 s force exit (`FORCE_EXIT_MS`), which the chart's 120 s termination grace covers; raise `FORCE_EXIT_MS` (below the grace) if a stop must never be cut short.

`setup.status()` reports the connection (`connected` only after Baileys' `open`), `onStatus(status)` gets every change; poll or listen for a readiness signal. Sends fail while it is not `connected`.

While a connection runs, two sources are suppressed, because their lines carry pairing material and session keys: Baileys' own logger (this also hides its decrypt and LID warnings) and the console output of its `libsignal` dependency, which logs whole session objects, private keys included. Every other console call of the process is untouched. Errors reach `onError` without message text. Treat the pod logs of 0.8.0 as sensitive: that release let `libsignal`'s session logs through.

## createWhatsAppChat

```ts
function createWhatsAppChat(options: WhatsAppChatOptions): WhatsAppChatSetup; // @chamvi/chat-whatsapp
// WhatsAppChatSetup = { chat, ingress, channel, status(): WhatsAppConnectionStatus, reset(): Promise<void>,
//   setPolicy(policy): void, conversation(input): ConversationRef }

const WHATSAPP_ADAPTER_NAME: 'whatsapp';
const WHATSAPP_RECONNECT: { initialMs: 2000; factor: 1.8; maxMs: 30_000; jitter: 0.25; maxAttempts: 12; slowMs: 300_000 };
const WHATSAPP_SHUTDOWN_TIMEOUT_MS: 30_000;
const WHATSAPP_VERSION_LOOKUP_TIMEOUT_MS: 5000;
// error codes: 'whatsapp_auth', 'whatsapp_connection', 'whatsapp_logged_out' (WHATSAPP_*_ERROR_CODE)
```

<<< @/snippets/chat.ts#whatsapp

| Option | |
|---|---|
| `account` | Required. A non-secret alias of the account (the conversation account), not its phone number |
| `auth` | Required. An `IWhatsAppAuthProvider` (below), e.g. `createStoreWhatsAppAuth()` |
| `policy` | Required. `{ senders, groups?, requireGroupMention? }` or `{ open: true, groups?, requireGroupMention? }` (below) |
| `resolveInvoker(identity)` | Required. The invoker of an allowed message's runs; `undefined` denies the message |
| `state` | Required. The Chat SDK `StateAdapter` of the `Chat` |
| `approvalUrl(ref)` | Required. The approval link, `ref = { runId, approvalId, agent }` (ids only) |
| `answers` | `{ model?, timeoutMs? }`: approvals answered by a direct-chat reply (see above); off by default |
| `voice` | `{ model, maxBytes?, maxSeconds?, timeoutMs?, label? }`: voice notes transcribed into text ([Voice notes](#voice-notes)); off by default |
| `onPairing({ qr })` | Required. Gets the QR reference to render while the account is not paired; never a log or `onError` |
| `onStatus(status)` | Called on every status change; a throw is reported, the change stands |
| `name`, `untrusted`, `timeoutMs` | As for [`chatChannel()`](/reference/chat#chatchannel) |
| `clock` | The connector's clock (backoff, shutdown bound); default the engine's |
| `onError` | Failures nobody awaits; default `console.error` |
| `logger`, `userName` | The Chat SDK logger (default level `warn`) and bot user name (default `chamvi`) |
| `socketOptions` | Further Baileys `SocketConfig` fields (`version`, `browser`, ...); `auth` and `logger` are chamvi's. A `version` here is used as is and turns the version lookup off |
| `socketFactory` | Default Baileys' `makeWASocket`; tests pass a fake |
| `lookupVersion(signal)` | Resolves the WhatsApp Web version (`[2, 3000, <revision>]`) before every socket, or `undefined` for Baileys' built-in one; the signal aborts at `WHATSAPP_VERSION_LOOKUP_TIMEOUT_MS` (5 s) and on stop or reset. Default Baileys' `fetchLatestWaWebVersion` (web.whatsapp.com), through the HTTP agent or dispatcher of `socketOptions` (`fetchAgent`, `options.agent`, `options.dispatcher`); tests pass a fake |

Throws `InvalidAgentDefinitionError` for a missing or malformed option. The factory acquires nothing and builds no socket; neither does `chamvi start --check`.

### Sender policy

Policy entries are normalized jids, never names: senders are phone number jids (`<digits>@s.whatsapp.net`, no device suffix), groups group jids (`<id>@g.us`). Errors name the option and index, never the value.

| Message | Starts runs when |
|---|---|
| Direct | The sender is listed (or `open`), and `resolveInvoker` names an invoker |
| Group | The group is listed, the participant is listed (or `open`), the bot is mentioned (unless `requireGroupMention: false`), and `resolveInvoker` names an invoker |

The identity (`WhatsAppIdentity { account, chat, sender, group, mentioned }`) is authenticated: the sender of a group message is its participant, never the group jid; a device suffix is removed; a LID sender resolves to a phone number only through the stanza's server-provided alternative (`participantAlt`/`remoteJidAlt`) or Baileys' LID mapping store, else the message is denied (an unresolved identity never inherits another's permissions). The bot's own messages are ignored. Denied messages are dropped silently: no run, no reply, no download.

`setup.setPolicy(policy)` replaces the policy for the next message without touching the session. A malformed one throws `InvalidAgentDefinitionError` and changes nothing.

### Auth provider

```ts
interface IWhatsAppAuthProvider {
    readonly supportsReset?: boolean; // true when acquire honours reset; without it reset() is refused
    acquire(signal: AbortSignal, options?: { reset?: boolean }): Promise<WhatsAppAuthLease>;
}
type WhatsAppAuthLease = {
    auth: AuthenticationState;     // Baileys creds and signal key store (get, set, clear?)
    saveCreds(): Promise<void>;    // persists auth.creds, serialized with key writes
    flush(): Promise<void>;        // resolves once every accepted write is durable
    release(): Promise<void>;      // gives the location up
    lost?: Promise<unknown>;       // resolves when the provider lost the session (e.g. its lease)
};

function createStoreWhatsAppAuth(options: StoreWhatsAppAuthOptions): IWhatsAppAuthProvider; // @chamvi/chat-whatsapp
// StoreWhatsAppAuthOptions = { vault: IConnectionVault, connection: string, owner?: string, leaseTtlMs?: number }
const WHATSAPP_CONNECTION_TYPE: 'whatsapp';
```

`createStoreWhatsAppAuth()` is the provider `whatsappModule()` uses: over a vault (`createConnectionVault({ connectionService, lockService, keyring, clock })` from `@chamvi/core`, the connection service and the lock service on the same lock storage, `createKeyring()`/`parseKeyring()` for the keys) it opens the connection `connection` of type `whatsapp`, refused with `ConnectionHeldError` (`connection_held`) while another owner holds it, and maps every key-store write to one sealed, fenced batch.

`acquire` loads the session and takes its location exclusively (a second holder is refused with `ConnectionHeldError`: the connection shows `held-elsewhere` and retries). chamvi calls `saveCreds` and the key store only while the lease is in use: once the connection closes, every later call is refused (`InvalidRunStateError`). On stop it ends the socket (bounded by `WHATSAPP_SHUTDOWN_TIMEOUT_MS`), then waits for pending writes, `flush`es and `release`s, within a second `WHATSAPP_SHUTDOWN_TIMEOUT_MS` (no write is admitted after the close, so a dead link's end never eats into it); a failed `flush` is reported (`whatsapp_auth`) and the lease released all the same, and past the bound the lease is released once the pending writes settle. A lease that arrives after the stop is released at once. A reset acquires with `{ reset: true }`: once it holds the location the provider discards the stored session (creds and keys, also one it cannot load) and hands out an empty one; `createStoreWhatsAppAuth()` recreates the connection (`vault.open(..., { recreate: true })`).

### Connection

`status()`: `stopped`, `connecting`, `pairing` (a QR is out), `connected` (an `open` event), `disconnected`, `logged-out`, `held-elsewhere` (the session is held by another process), `failed` (the session store failed). `reset()` clears the session and pairs again without restarting the channel (`InvalidRunStateError` while it is not started, while it is `held-elsewhere`, or when its acquire finds the session held: nothing is cleared then, and nothing later). Sends go out only while `connected`. An unexpected close reconnects after `min(30 s, 2 s * 1.8^n)` ±25 % on the clock, 12 times in a row (reset by an open), then reports `whatsapp_connection` once, with the last status code, and goes on about every 5 minutes (`slowMs` ±25 %). A logout (401) reports `whatsapp_logged_out` and a replacing session (440) `whatsapp_connection`; neither reconnects.

### Cron runs in a conversation

`setup.conversation({ chat })` returns the `ConversationRef` of a chat for [`cron.on(expression, { conversation, text })`](/guide/scheduler#inside-a-conversation): the identity intake computes for a message there (audience `direct:<jid>` or `group:<jid>`), and the chat's address. `chat` is a normalized phone number jid (`<digits>@s.whatsapp.net`, a direct chat) or group jid (`<id>@g.us`); anything else throws `InvalidAgentDefinitionError`.

```ts
cron.on('0 7 * * *', {
    conversation: whatsapp.conversation({ chat: '491701111111@s.whatsapp.net' }),
    text: 'Send me my morning briefing.',
});
```

A send goes out only while the connection is `connected`, as any reply.

### Voice notes

With `voice`, a voice note (an audio message) is downloaded only after the sender policy and `resolveInvoker` allowed it, and only when an agent subscribes to its chat event (or, with `answers`, it is a direct reply that may answer an approval). The download is chamvi's own fetch and decrypt, read to at most `voice.maxBytes` (default 10 MiB) whatever size the sender claims: the fetch is aborted once more arrived or the body fails, and a truncated or altered body (its MAC does not match) is refused. It has no deadline of its own: after the channel's `timeoutMs` abandoned it, a stalled body ends at Node's idle body timeout (300 s by default); the note is then transcribed and handled like a typed message, `[Voice message] ` plus the transcript. A note too long or not understood gets a short notice and no run; the audio is never stored or logged. Options and bounds: [Voice messages](/reference/chat#voice-messages); the model: [Transcription models](/guide/models#transcription-models).

### Delivery

A send posts the raw text to the chat's jid with a message id derived from the send's key (`3EB0` + 36 hex of its SHA-256), so a retry reuses the id. Whether WhatsApp drops such a duplicate is not verified: delivery is at least once.

### With @chamvi/app

`whatsappModule()` (`@chamvi/chat-whatsapp/module`) is the production path: the session in the app store, pairing and reset on the dashboard. `chatWhatsappUiModule()` (`@chamvi/chat-whatsapp-ui/module`) adds the page that shows the QR; without it the connection is listed and can be reset, but cannot pair. `replyOn` is the reply tool of [Memory and trust](/reference/chat#memory-and-trust).

<<< @/snippets/chat.ts#whatsapp-store

```ts
function whatsappModule(options: WhatsAppModuleOptions): WhatsAppModule; // @chamvi/chat-whatsapp/module
// WhatsAppModuleOptions = WhatsAppChatOptions without auth, onPairing, onStatus, with policy optional
//   & { connection: string; leaseTtlMs?: number; approvalUrl?: WhatsAppChatOptions['approvalUrl'] }
// WhatsAppModule: { channel, handle, on(), to(), conversation(), status(), reset() }
```

The factory builds the channel at once (nothing read, acquired or connected), so agents subscribe with `module.on()`. In `setup` (start mode, `chamvi start --check` included) it resolves the keyring from `ENCRYPTION_KEYS` (unset or malformed: setup fails naming the variable) and builds the vault over the app store, contributes the channel to `AppToken.CHANNELS` and the connection to `AppToken.CONNECTIONS` (the dashboard's Connections page and `/connections`); `approvalUrl` defaults to the dashboard under `PUBLIC_URL` (one of them is required). A `run-job` contributes the channel only, a migration nothing. The lease is taken only when the engine starts the channel, so a check acquires and writes nothing. Use it instead of `chatModule()`, not with it.

With your own provider, `chatModule()` contributes a `createWhatsAppChat()` channel; it adds no env variable and constructs nothing, so `chamvi start --check` neither acquires the auth lease nor connects:

<<< @/snippets/chat.ts#whatsapp-module

#### The policy on the dashboard

Leave `policy` out of `whatsappModule()` to manage who may start runs on the WhatsApp page (`chatWhatsappUiModule()`): **Senders**, **Groups** and **Require mention**, with the rules of the [sender policy](#sender-policy).

- **A saved change applies to the next message**, within about one poll (`CONNECTIONS_POLL_MS`), without a restart. The session stays connected and does not pair again. Removing a sender is therefore not instant, and while the app cannot read the connection store the old policy stays in force.
- **Without senders nobody can start a run**, also when groups are saved. The connection is listed `not configured`, and the session can still be paired.
- **A refused policy admits nobody**, not the people of the previous one. The connection is `incomplete` with the reason, and `chamvi start --check` reports it as an issue.
- **A policy given in code cannot be edited on the dashboard.** `{ open: true }` exists in code only.
- **Reset session keeps the saved policy.**

## What is not guaranteed

- **No lossless or offline ingestion.** A message that arrives while the connector is down, or that the process loses before it is stored as runs, is not fetched later. Platform history is not read.
- **Stop during a decrypt.** A message whose signal key commit arrives after the stop refused auth writes is not processed; Baileys may retry the commit for about 30 s, refused each time.
- **At least once delivery.** A send that times out (30 s) may still be delivered; the retry reuses the message id, but whether WhatsApp drops the duplicate is unverified.
- **Text only.** Messages with media are refused (reported, no run), except voice notes with `voice` ([above](#voice-notes)), which are transcribed into text; replies are text up to 4096 characters, never split.
