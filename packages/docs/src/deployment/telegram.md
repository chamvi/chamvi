# Telegram

[`@chamvi/chat-telegram`](#createtelegramchat) connects an agent to a Telegram bot: private chats, groups and topics. chamvi polls the Bot API itself, so the app needs no public address and no webhook. The Chat SDK's [`@chat-adapter/telegram`](https://www.npmjs.com/package/@chat-adapter/telegram) `4.49.0` only parses messages: it is never initialized, never gets the token and makes no call.

```bash
npm install @chamvi/chat-telegram @chamvi/chat @chamvi/core @chamvi/http chat @chat-adapter/telegram@4.49.0 --save
```

`@chamvi/chat`, `@chamvi/core`, `@chamvi/core-kit`, `@chamvi/errors`, `chat` and `@chat-adapter/telegram` are peer dependencies; the adapter is pinned to exactly `4.49.0`, the version chamvi was verified against. The channel is a [`chatChannel()`](/reference/chat#chatchannel) with the Telegram hooks passed as [`platform`](/reference/chat#platform-packages), so subscriptions, replies, approvals, memory and trust work as described there.

::: warning Not run against Telegram yet
The package is tested against a fake Bot API and against the installed adapter, never against Telegram itself. [Not verified](#not-verified) lists the assumptions. Try your setup before you rely on it.
:::

## BotFather

1. **Create the bot.** Send `/newbot` to [@BotFather](https://t.me/BotFather) and put the token into your secret store.
2. **Decide what the bot sees in groups.** A bot starts in Telegram's privacy mode. In a group it is then documented to receive the commands meant for it (`/start@name`) and the replies to it, not plain mentions. Turn the mode off with BotFather, or make the bot an admin, if a plain `@name` should reach it, and for `requireMention: false`.
3. **Collect the ids.** The allowlists take numeric ids only: user ids (positive) and group ids (negative).
4. **Leave the webhook unset.** Telegram refuses polling while a webhook is set. chamvi never removes one: call `deleteWebhook` yourself.

## Readiness checklist

1. **Users.** List the user ids that may start runs. With a token and no users the bot still polls and confirms messages to Telegram, and answers nobody: what is sent before the list exists is gone.
2. **A persistent `state`.** The Chat SDK state adapter holds the [poll position and the marks of accepted messages](#state). With one in memory, every start is a first start and skips what was sent meanwhile.
3. **One poller per token.** `telegramModule()` takes a [lock in the app's store](#replicas). Two deployments with separate stores do not see each other's lock.
4. **An approval URL** into the chamvi UI and an owner who can answer there. `telegramModule()` builds it from `PUBLIC_URL`.
5. **Outbound network**: `api.telegram.org`, port 443. Nothing has to reach the app.
6. **Memory**, if the agent uses `conversation: true`: a store with conversations and a `conversations.authorize` policy.
7. **Trust.** Runs are tainted by default: tools marked `guardWhenTainted` need approval. Replies to the source chat are not gated.

## Connection and recovery

| `status()` | On the dashboard | Means |
|---|---|---|
| `stopped` | `disconnected` | Not started, or idle because nothing usable is configured |
| `connecting` | `connecting` | Started, no poll answered yet |
| `connected` | `connected` | The last poll was answered |
| `disconnected` | `disconnected` | Something failed and is retried: Telegram out of reach, a conflict, a rate limit, the state or the lock not available, or a batch that took more than 10 minutes |
| `held-elsewhere` | `held_elsewhere` | Another replica or instance polls this bot; this one takes over when it stops |
| `failed` | `failed` | The token was refused, or the poll ended on an unexpected error. Nothing retries |

The channel's start does not wait for Telegram, so the app starts while Telegram is out of reach.

- **Outages are retried without an end**, at most about 30 seconds apart, and reported to `onError` once per outage (`telegram_connection`). A rate limit (429) is waited out as long as Telegram asks, at most an hour.
- **Only a refused token is final** (`telegram_auth`: status 401 or 404, a malformed or empty token, or a token provider that throws or changes to another bot). Save the connection again to [retry it](#changing-the-connection-while-the-app-runs). A token from env must be fixed there, and the app restarted.
- **A conflict (409)** means that another process polls the bot, or that a webhook is set. The poll backs off and goes on by itself once the cause is gone.
- **A first start skips the backlog.** Messages sent before the bot's first start are not answered. Every later start continues from the stored position, so messages sent while the app was down are processed. Telegram keeps them for 24 hours.
- **Stop** ends the poll within 25 seconds.

### State

The Chat `state` adapter holds, per bot, the poll position (`chamvi:telegram:offset:<bot id>`) and for 48 hours a mark per accepted message (`chamvi:telegram:accepted:<bot id>:<update id>`). While the state cannot be read at a start, the bot does not poll: it could not tell a first start from a restart. A new token of the same bot keeps its position, another bot starts fresh.

### Changing the connection while the app runs

With `telegramModule()`, a saved change applies [without a restart](/guide/ui#when-a-saved-change-applies), within about one poll of the store (`CONNECTIONS_POLL_MS`). A bot that was not configured at the start goes live on its first save.

- **Any change to the token, the users, the chats or the mention rule reconnects the bot.** Reordering a list, or saving the same values, does not.
- **Messages sent during the switch are not lost** when the bot has a stored position: the new poll continues from it, and a message whose accept the switch interrupted comes again. A token of a bot that never ran here is a [first start](#state): what was sent to it before is skipped, also during the switch.
- **Saving again retries a bot that gave up**, also without a change. For a bot set from env that save stores a row, so it needs `ENCRYPTION_KEYS`. With several replicas the save counts as a retry only when it reaches a replica whose bot failed.
- **The switch can take up to about 50 seconds** when a poll and an accept both hang. Until the new channel started, sends fail with `chat_request` and can be retried.
- **Removing somebody from an allowlist is not instant.** The old list stays in force until the change was applied.
- **A refused value leaves the bot idle** and the connection `incomplete`, naming the option. A stored token of the wrong form is accepted, and the bot is `failed`.
- **Values from env or code never change while the app runs**, a rotated `_FILE` secret included: restart the app.

::: warning Not verified: a real Chat state adapter
Each switch disconnects the `state` adapter and connects it again, so the adapter must survive that. This was tested with an in-memory fake only, not with a real one such as Redis. Try a saved change before you rely on it.
:::

### Editing it in the dashboard

[`@chamvi/chat-telegram-ui`](/guide/ui#connection-pages) is the bot's page. Install it and add its module next to `telegramModule()`:

```bash
npm install @chamvi/chat-telegram-ui @chamvi/ui --save
```

```ts
import { chatTelegramUiModule } from '@chamvi/chat-telegram-ui/module';
import { uiModule } from '@chamvi/ui/module';

const modules = [telegramModule({ state, resolveInvoker }), uiModule(), chatTelegramUiModule()];
```

**Telegram** then appears in the sidebar, served at `<uiBase>/ext/chat-telegram`, with one entry per `telegramModule()`. Without the page the connection is still listed under **Connections** with its status, but cannot be edited there.

- **The status of the bot** is on top and live, for a principal with `chamvi_connection_write`; anybody else sees it refreshed every 15 seconds.

  | Status | |
  |---|---|
  | `connecting` | The poll is starting |
  | `connected` | The bot is polled here |
  | `disconnected` | Not configured, or Telegram, the lock or a hand-over failed: it is tried again |
  | `held elsewhere` | Another replica or instance [polls this bot](#replicas); this one takes over when it stops, and sends as usual. A replica of this app that polls the bot for the same connection applies a saved change within its own poll of the store; another connection or app with the same token keeps its own users and chats, so a user removed here can still start runs there; the page here can only say that the change is applied, not that the bot is connected |
  | `failed` | The token was refused, or the poll ended on an unexpected error; the app's log names the cause. Nothing is tried again until you save |

- **The form** below takes the token, the users and chats, and the mention rule. The token is write-only: once saved the page shows "Set", with **Replace** and **Clear**. A field from env or code is locked and names its variable; it changes with a restart only.
- **Users and chats are numeric ids.** Some Telegram clients show them, and so does a bot that reports ids; both work at any time. While no app polls your bot yet you can also write to it (in a group `/start@name`) and call the Bot API's `getUpdates`: `message.from.id` is the user, `message.chat.id` the group. **Do not call `getUpdates` on a running bot**, which one with a token from env is from the start: it ends the app's poll with a conflict (409), so the bot turns `disconnected` until the poll recovers, and it may show you nothing.
- **A bot with a token and no users polls and answers nobody.** Messages it gets meanwhile are confirmed at Telegram and lost, so save the users together with the token.
- **After a save** the page [follows the bot](/guide/ui#when-a-saved-change-applies) until it is connected or has failed. For a failed one it says that saving again retries it, with several replicas only when the save [reaches one whose bot failed](#changing-the-connection-while-the-app-runs). That does not repair a wrong token from env or code: correct it there and restart the app.
- **Test** checks the saved token with `getMe`.
- **Reset connection** shows when the stored token [can no longer be read](/guide/ui#when-stored-secrets-cannot-be-read), for example after its key was removed from `ENCRYPTION_KEYS`: reset, then enter the token again.

The same can be done over the [HTTP API](/guide/http), with `chamvi_connection_write`: read `GET /connections/telegram/config`, then send `PUT /connections/telegram/config` with its `revision` (and its `generation`, if there is one). `settings` replaces all stored settings:

```json
{
    "revision": 0,
    "settings": { "users": ["100000001"], "chats": [], "requireMention": true },
    "secrets": { "set": { "token": "<bot token>" } }
}
```

Saving needs [`ENCRYPTION_KEYS`](/reference/app#environment). `POST /connections/telegram/test` checks the saved token with `getMe`.

## createTelegramChat

```ts
function createTelegramChat(options: TelegramChatOptions): TelegramChatSetup; // @chamvi/chat-telegram
// TelegramChatSetup = { chat, ingress, channel, status(): TelegramConnectionStatus }

const TELEGRAM_ADAPTER_NAME: 'telegram';
const TELEGRAM_API_URL: 'https://api.telegram.org';
const TELEGRAM_TEXT_MAX_CHARS: 4096;       // UTF-16 units
const TELEGRAM_FILE_MAX_BYTES: 20_971_520; // 20 MiB
const TELEGRAM_RECONNECT: { initialMs: 2000; factor: 1.8; maxMs: 30_000; jitter: 0.25 };
const TELEGRAM_SHUTDOWN_TIMEOUT_MS: 20_000;
const TELEGRAM_POLL_LOCK_PREFIX: 'telegram-poll:'; // and the bot id
const TELEGRAM_POLL_LOCK_TTL_MS: 90_000;
// error codes: 'telegram_auth', 'telegram_connection' (TELEGRAM_*_ERROR_CODE)
```

<<< @/snippets/chat.ts#telegram

| Option | |
|---|---|
| `account` | Required. A non-secret alias of the bot (the conversation account) |
| `token` | Required. The bot token, or a function that returns it, read per request; never in a store, run, log, `onError` or error message. A function has to keep to one bot: a token of another one ends the poll as `failed` |
| `policy` | Required. `{ users, chats?, requireMention? }` ([below](#policy)) |
| `resolveInvoker(identity)` | Required. The invoker of an allowed message's runs; `undefined` denies the message. **It must be fast and must not throw for an outage**: a message it throws for is passed without a retry, one it hangs on is given up after 300 seconds |
| `state` | Required. The Chat SDK `StateAdapter`, a persistent one ([above](#state)) |
| `approvalUrl(ref)` | Required. The approval link, `ref = { runId, approvalId, agent }` (ids only) |
| `lock` | `{ service, owner? }`: one poller per bot across processes, with the engine's `lockService`. Without it, run one process per token |
| `answers` | `{ model?, timeoutMs? }`: approvals [answered in a private chat](#approvals); off by default |
| `voice` | As for [`chatChannel()`](/reference/chat#voice-messages), `timeoutMs` at most 180 000 ([below](#voice-notes)); off by default |
| `name`, `untrusted`, `timeoutMs` | As for [`chatChannel()`](/reference/chat#chatchannel) |
| `apiUrl`, `fetch` | Another Bot API base, another `fetch`. In code only: neither has a variable or a stored field |
| `clock` | The clock of the poll and the intake; default the engine's |
| `onError`, `onStatusChange` | Failures nobody awaits (default `console.error`); called after every change of `status()` |
| `logger`, `userName` | The Chat SDK logger (default level `warn`) and bot user name (default `chamvi`; mentions are matched by the name Telegram gives the bot) |

Throws `InvalidAgentDefinitionError` (`createTelegramChat: ...`) for a missing or malformed option, without echoing the value. The factory reads no token and calls nothing, and `chamvi start --check` sends nothing to Telegram (variables your app entry reads itself have to be set for it). None of the adapter's own variables (`TELEGRAM_BOT_TOKEN`, ...) is read.

### Policy

Ids only, compared exactly. Names and usernames are never consulted. An empty list admits nobody, and there is no open mode.

| Message | Starts runs when |
|---|---|
| Private chat | The sender is in `users`, and `resolveInvoker` names an invoker |
| Group or supergroup | The group is in `chats`, the sender is in `users`, the bot is addressed (unless `requireMention: false`), and `resolveInvoker` names an invoker |
| Channel post, anonymous admin, another bot | Never |

The bot is addressed by a mention Telegram marked as one (`@name`), a command addressed to it (`/start@name`), or a reply to one of its messages. Plain text that happens to contain the name does not count, and neither does a command without `@name`.

With `requireMention: false` a message that does not address the bot arrives as the event `message`, which a subscription does not take by default: `channel.on({ events: ['direct', 'mention', 'message'] })`.

When a group becomes a supergroup its id changes. A send to the old one fails and names the new id: update `chats`.

Only text messages are taken, and voice notes with `voice`. Everything else (photos and captions, stickers, files, edits) is dropped silently, as is everything the policy refuses: no run, no reply, no call, no report.

### Conversations

The conversation of a message is `{ account, chat, audience }`, `chat` being `telegram:<chat id>[:<topic>]` and the audience `direct:<user id>` in a private chat, `group:<chat id>` in a group. **Each topic is a conversation of its own**, also in a private chat, and an answer goes back into its topic. The text agents get is Markdown: Telegram's formatting is written into it.

### Voice notes

With `voice: { model }` a voice note is downloaded, transcribed and handled as a text message. Without `voice` it is dropped silently.

- In a group with `requireMention` a voice note passes **only as a reply to the bot**: it has no text to mention it in.
- A download is limited to `maxBytes`, at most 20 MiB (the Bot API's own limit), and to 30 seconds. Two notes are accepted at a time.
- A refused note gets a notice, which may be sent twice when the message comes again.
- **Not with a local Bot API server** (`apiUrl`) that answers absolute file paths: those are refused.

### Approvals

An approval is a link into the UI. With `answers`, one sent to a private chat can also be answered there, by a user the policy lets in whose invoker may approve the agent's runs.

- A plain message answers when exactly one approval is open in that chat. **A reply never answers**: Telegram assigns the message ids, and chamvi keeps no record of them.
- A topic of a private chat counts as a chat of its own: only a message in that topic answers an approval sent there.
- Telegram's send times have whole seconds, so an answer in the same second as the approval counts as sent before it, and starts a run instead.

### Delivery

**Inbound is at least once**, and one run per message and agent. A batch is confirmed to Telegram only after each of its messages was accepted (its run stored) or refused. What was accepted is marked for 48 hours and dropped when it comes again.

| What happens | The message |
|---|---|
| A crash before its run is stored | Comes again and is accepted |
| A stop or a changed configuration during its accept | Comes again |
| Its accept takes longer than 300 seconds | Is given up: aborted, reported to `onError` and dropped, so one message cannot block the bot. A store write already in flight may still create the run |
| The store fails for all three attempts (about 3 seconds) | Is reported and passed. A longer store outage loses the messages of that window |

Messages of one chat are accepted one after another, chats side by side.

**Outbound** is at least once. The Bot API takes no nonce or idempotency key, so Telegram drops no duplicate.

- What protects against a second message: core records an `emit()` per run, channel and message key, and an approval's delivery, so a resumed run does not send again; and a send is one request that is never retried here, whatever Telegram answers.
- What does not: an answer lost after Telegram accepted the message (a timeout, a network failure, a crash before the record). A caller that tries again then posts a second message.

A text above 4096 characters (UTF-16 units) is refused, never split. Only the prose of an approval that is answered in the UI is cut to fit, its link never. Text is sent as written, without a `parse_mode` and with link previews off.

**Telegram links URLs and `@usernames` in plain text, and a mentioned user can be notified.** The Bot API has no switch for it, so an agent that repeats a stranger's text can ping people.

### Replicas

Telegram takes one `getUpdates` consumer per bot. With `lock` (always set by `telegramModule()`) the poll runs under the store lock `telegram-poll:<bot id>`: one replica polls, the others are `held-elsewhere` and take over when it stops, or at most about 100 seconds after it died. Sending works on every replica. All of them need the same store and a shared `state`.

The lock is per bot, not per connection. Two instances configured with the same token are not refused: the second one stays `held-elsewhere`, and the first one's users and chats decide who may start runs.

### With @chamvi/app

`telegramModule()` (`@chamvi/chat-telegram/module`) configures the bot from code, env or the connection store and contributes the channel itself, without `chatModule()` (`replyOn` is the reply tool of [Memory and trust](/reference/chat#memory-and-trust)):

<<< @/snippets/chat.ts#telegram-app-module

It takes the options of `createTelegramChat()` without `account` and `lock`. `token` (a string here), `policy` and `approvalUrl` are optional. `name` (default `telegram`) names the connection, the channel, the account and the env prefix.

| Variable | Field | |
|---|---|---|
| `TELEGRAM_TOKEN` | Bot token | Required, a secret |
| `TELEGRAM_USERS` | Users | Comma-separated user ids; none: nobody may start runs |
| `TELEGRAM_CHATS` | Chats | Comma-separated group ids (negative); none: private chats only |
| `TELEGRAM_REQUIRE_MENTION` | Require mention | `true`, `false`, `1`, `0`; default `true` |

- **Each also as `<variable>_FILE`**, the path of a file with the value. Setting both forms fails the start.
- **A module with `name` reads `TELEGRAM_<NAME>_*`** (upper-cased, `-` as `_`). The names `bot` and `webhook-secret` are refused: their token variables would be `TELEGRAM_BOT_TOKEN` and `TELEGRAM_WEBHOOK_SECRET_TOKEN`, which the adapter reads as its own.
- **Order**: code, then env, then the store, field by field. A field from code or env is locked: a saved value does not replace it. A given `policy` fixes all three of its fields.
- **A partial env fails the start**: with any of the variables set and no token from code, env or the store, the error names `TELEGRAM_TOKEN`.
- **A malformed value fails the start**, naming the variable (or the option) and never the value. That includes a token that is only whitespace; whitespace around a token is removed.
- **Nothing set** starts an idle channel: it polls nothing, and its `out` throws `ConnectionNotConfiguredError`.
- **Without `approvalUrl` and `PUBLIC_URL`** an env or code deployment fails the start; a stored connection stays idle and `incomplete`.

With `createTelegramChat()`, contribute the channel yourself:

<<< @/snippets/chat.ts#telegram-module

## What is not guaranteed

- **Exactly-once delivery**, in either direction ([above](#delivery)).
- **Messages older than 24 hours** after a long downtime: Telegram no longer has them.
- **Text only.** No files, buttons, reactions, edits, inline mode or business chats.
- **Not in this version**: webhooks, a login as a user account.

### Not verified

- That Telegram answers a second poller, and a poll with a webhook set, with status 409. The documentation does not say; Telegram's published server does it.
- That the hosted Bot API answers a malformed token with 404. chamvi treats 401 and 404 alike, so a proxy that answers 404 during an outage also ends in `failed`.
- That a message in a topic carries the topic's first message as the one it replies to. This comes from the adapter; chamvi does not count it as a reply to the bot.
- What Telegram counts as a character of the 4096. chamvi counts UTF-16 units, which is never more generous than counting code points.
- That a real Chat `state` adapter survives the disconnect and connect of a [saved change](#changing-the-connection-while-the-app-runs).
