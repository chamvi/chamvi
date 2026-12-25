<p align="center">
    <img src="https://raw.githubusercontent.com/chamvi/chamvi/master/.github/assets/logo.svg" alt="@chamvi/chat-telegram" width="128" height="128" />
</p>

<h1 align="center">@chamvi/chat-telegram</h1>

<p align="center">
    <b>A Telegram bot for chamvi agents.</b><br>
    Long polling and the Chat SDK Telegram adapter,<br>
    plugged into an <code>@chamvi/chat</code> channel.
</p>

<p align="center">
    <a href="https://www.npmjs.com/package/@chamvi/chat-telegram"><img src="https://img.shields.io/npm/v/@chamvi/chat-telegram" alt="npm version" /></a>
    <a href="https://github.com/chamvi/chamvi/actions/workflows/ci.yml"><img src="https://github.com/chamvi/chamvi/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
    <a href="https://github.com/chamvi/chamvi/blob/master/packages/chat-telegram/LICENSE"><img src="https://img.shields.io/npm/l/@chamvi/chat-telegram" alt="License" /></a>
</p>

---

**Table of Contents**
- [Installation](#installation)
- [Usage](#usage)
- [Policy](#policy)
- [Voice notes](#voice-notes)
- [Approvals](#approvals)
- [Delivery](#delivery)
- [`telegramModule()`](#telegrammodule)
- [Operations](#operations)
- [API](#api)
- [License](#license)

## Installation

```bash
npm install @chamvi/chat-telegram @chamvi/chat @chamvi/core @chamvi/http chat @chat-adapter/telegram@4.49.0 --save
```

ESM only, Node.js `>=26.0.0`. `@chamvi/chat`, `@chamvi/core`, `@chamvi/core-kit`, `@chamvi/errors`, [`chat`](https://www.npmjs.com/package/chat) (the Chat SDK, 4.49 or later in the 4.x line) and `@chat-adapter/telegram` are peer dependencies; the adapter is pinned to the one version chamvi was verified against (`4.49.0`). It only parses messages: every call to Telegram is chamvi's own.

## Usage

Create a bot with [@BotFather](https://t.me/BotFather). `createTelegramChat()` builds a Chat SDK `Chat`, the Telegram adapter and its `chatChannel()`. Contribute the channel with `chatModule()`, subscribe an agent with `channel.on()` and reply from a tool with `ctx.channels.findOneOrFail('chat').emit()`:

```typescript
import type { LanguageModel } from 'ai';
import { z } from 'zod';
import { createApp, defineModelAgent, defineTool } from '@chamvi/app';
import type { IApp } from '@chamvi/app';
import { chatModule } from '@chamvi/chat/module';
import { createTelegramChat } from '@chamvi/chat-telegram';
import type { TelegramChatOptions } from '@chamvi/chat-telegram';

export function createTelegramApp(
    model: LanguageModel,
    // state: a persistent Chat SDK state adapter, it keeps where the bot stopped reading
    options: Pick<TelegramChatOptions, 'state' | 'fetch'>,
): IApp {
    const {
        TELEGRAM_TOKEN,
        TELEGRAM_USERS,
        APP_URL,
    } = process.env;

    if (!TELEGRAM_TOKEN || !TELEGRAM_USERS || !APP_URL) {
        throw new Error('Set TELEGRAM_TOKEN, TELEGRAM_USERS (comma separated user ids) and APP_URL.');
    }

    const telegram = createTelegramChat({
        // a non-secret alias of the bot (the conversation account)
        account: 'assistant',
        // read from the environment per request; never stored or logged
        token: () => process.env.TELEGRAM_TOKEN ?? '',
        // ids only: private messages of these users
        policy: { users: TELEGRAM_USERS.split(',').map((id) => id.trim()) },
        resolveInvoker: (identity) => ({
            id: identity.author,
            kind: 'telegram',
            bindings: [],
        }),
        // a link to the approval in the chamvi UI: ids only, answered there
        approvalUrl: ({ runId, approvalId }) => `${APP_URL}/ui/approvals?run=${encodeURIComponent(runId)}&approval=${encodeURIComponent(approvalId)}`,
        ...options,
    });

    const reply = defineTool({
        description: 'Reply in the chat the message came from.',
        inputSchema: z.object({ text: z.string() }),
        execute: async ({ text }, { context }) => {
            // the source chat, and its topic if it has one: no address needed
            await context.channels.findOneOrFail('chat').emit({ body: text });

            return 'sent';
        },
    });

    const assistant = defineModelAgent({
        name: 'assistant',
        model,
        instructions: 'You are a personal assistant on Telegram. Answer with the reply tool.',
        // one memory per chat, and per topic
        conversation: true,
        channels: [telegram.channel.on()],
        tools: { reply },
    });

    // chatModule() contributes the channel; the engine starts and stops it
    return createApp({
        agents: [assistant],
        modules: [chatModule({ channel: telegram.channel })],
        conversations: { authorize: ({ agent }) => agent === 'assistant' },
    });
}
```

The app entry's default export is `createTelegramApp(model, { state })`. Nothing is called when the setup is built, and `chamvi start --check` sends nothing to Telegram. This example reads its variables when the app is loaded, so the check needs them too. The channel's start begins the poll and does not wait for Telegram, so an app starts while Telegram is out of reach. `setup.status()` is `stopped`, `connecting`, `connected`, `disconnected` (it retries), `held-elsewhere` (another replica polls) or `failed` (the token was refused; nothing retries).

`resolveInvoker` must be fast and must not throw for an outage: a message it throws for is passed without a retry, one it hangs on is given up after 5 minutes.

`token` is the bot token or a provider of it, read per request; it never reaches a store, a run, a log, `onError` or an error message. A provider has to keep to one bot: a new token of the same bot is taken, one of another bot ends the poll as `failed`.

The message text agents get is Markdown: Telegram's formatting is written into it (`**bold**`). Replies are sent as written, without a `parse_mode`.

## Policy

Who may start runs is `policy`, by Telegram ids only, never by names:

| Policy | Allows |
|---|---|
| `users: [...]` | Required. The user ids that may start runs, in a private chat and in the groups (empty: nobody) |
| `chats: [...]` | Group and supergroup ids (negative) whose messages may start runs; default none |
| `requireMention` | Default `true`: a group message must address the bot: a mention Telegram marked as one (`@name`), a command addressed to it (`/start@name`) or a reply to one of its messages. Plain text that contains the name does not count |

A message starts runs only when the policy allows it and `resolveInvoker` names an invoker. The policy decides on the raw message, before it is parsed and before any call: everything it refuses leaves no trace. Only text messages, and voice notes with `voice`, are taken. Captions, stickers, files, edits, channel posts, anonymous admins and other bots start nothing and are dropped silently, as a voice note is without `voice`.

An agent with `conversation` gets `{ account, chat, audience }` with the audience `direct:<user id>` in a private chat and `group:<chat id>` in a group. Each topic is a conversation of its own, also in a private chat, and an answer goes back into it.

## Voice notes

With `voice: { model }` a voice note is downloaded, transcribed and continues as a text message (see [`@chamvi/chat`](https://www.npmjs.com/package/@chamvi/chat)).

- One longer than `maxSeconds` or larger than `maxBytes` gets a notice and is not downloaded. A download is also capped at 20 MiB (`TELEGRAM_FILE_MAX_BYTES`), the Bot API's own limit, and at 30 s.
- `timeoutMs` is at most 180 000.
- The notice may be sent twice, when the message comes again.
- **In a group with `requireMention` a voice note passes only as a reply to the bot**, as it has no text to mention it in.
- A note Telegram delivers again is recognised before it is downloaded, once it was accepted.
- A local Bot API server (`apiUrl`) that answers absolute file paths is not supported for voice notes.

## Approvals

An approval is a link into the chamvi UI (`approvalUrl`); a long text is cut, the link never. With `answers` an approval in a private chat can be answered there (one too long to be sent whole is then refused): a plain message answers when exactly one approval is open in that chat. A reply to a message never answers, as Telegram assigns the message ids and chamvi keeps no record of them. A topic of a private chat counts as a chat of its own: its only reader is the same user, and only a message in that topic answers an approval sent there. Telegram's send times have whole seconds, so an answer in the same second as the approval starts a run instead.

## Delivery

**Inbound** is at least once, and one run per message and agent. The poll confirms a batch of updates to Telegram only after each was accepted (its run stored) or refused, and remembers each accepted update in `state`. After a crash or a stop Telegram delivers the batch again: what was remembered is dropped, a message whose run was stored just before the crash is found by its idempotency key. Exceptions:

- A bot's first start skips what was sent before it. Later, messages sent while the app was down are processed; Telegram keeps them for 24 hours.
- A message that could not be accepted (a store that failed three times, about 3 seconds) is reported to `onError` and passed: a longer store outage loses the messages of that window.
- One whose accept takes longer than 5 minutes is given up: aborted, reported and dropped. A store write already in flight may still create the run. An accept that a stop or a changed configuration interrupts is not: that message comes again.

**Outbound** is at least once. The Bot API takes no nonce or idempotency key, so Telegram drops no duplicate.

- What protects against a second message: core records an `emit()` per run, channel and message key, and an approval's delivery, so a resumed run does not send again; and a send is one request that is never retried here, whatever Telegram answers.
- What does not: an answer lost after Telegram accepted the message (a timeout, a network failure, a crash before the record). A caller that tries again then posts a second message.

A text is at most 4096 characters (`TELEGRAM_TEXT_MAX_CHARS`, counted in UTF-16 units). A longer one is refused, never split; only the prose of an approval answered in the UI is cut. Link previews are off. Telegram links URLs and `@usernames` in plain text and may notify the mentioned user: the Bot API has no switch for it.

## `telegramModule()`

`telegramModule()` from `@chamvi/chat-telegram/module` builds the same channel from code, env or the connection store (`@chamvi/app` is an optional peer there). It takes `state`, `resolveInvoker` and the other `createTelegramChat()` options except `account`, which is its `name`, and `lock`, which it always sets from the app's store. `token` (a string here), `policy` and `approvalUrl` are optional:

```typescript
import { telegramModule } from '@chamvi/chat-telegram/module';

const telegram = telegramModule({
    state,
    resolveInvoker: (identity) => ({ id: identity.author, kind: 'telegram', bindings: [] }),
});

// subscribe with telegram.on(); reply with ctx.channels.findOneOrFail('telegram')
createApp({ agents, modules: [telegram] });
```

| Variable | Field |
|---|---|
| `TELEGRAM_TOKEN` | Bot token, required |
| `TELEGRAM_USERS` | Comma-separated user ids; none: nobody may start runs |
| `TELEGRAM_CHATS` | Comma-separated group ids (negative); none: private chats only |
| `TELEGRAM_REQUIRE_MENTION` | Default `true` |

- `name` (default `telegram`) names the connection, the channel, the account and the env prefix: a named module reads `TELEGRAM_<NAME>_*` (upper-cased, `-` as `_`). The names `bot` and `webhook-secret` are refused, as their variables would be the adapter's own.
- Each variable also exists as `<variable>_FILE`. Code wins over env, env over the store, field by field; a given `policy` fixes all its fields.
- Any variable set without a token anywhere fails the start, and so does a malformed value, naming the variable and never the value.
- With nothing set the channel stays idle: it polls nothing and its `out` throws `ConnectionNotConfiguredError`.
- A saved change applies without a restart. A change to the token, the users, the chats or the mention rule reconnects the bot; saving again retries one that is `failed`. Values from env or code, a rotated `_FILE` secret included, change with a restart only.
- [`@chamvi/chat-telegram-ui`](https://www.npmjs.com/package/@chamvi/chat-telegram-ui) adds the dashboard page: the status of the bot and a form for its token and policy.

## Operations

- **One poller per bot.** Telegram ends all but one `getUpdates` call of a bot. Run one process per token, or pass `lock: { service: engine.lockService }`: then one replica polls and the others are `held-elsewhere` until it stops, or at most about 100 s after it died. Sending works on every replica.
- **`state` must be persistent** (and shared between replicas): it holds the poll's offset, and for 48 hours a mark per accepted update. Without it every start is a first start. With `telegramModule()` it is disconnected and connected again on every reconnect after a saved change; whether a real state adapter survives that is not verified (tested with an in-memory fake only).
- **A conflict (409)** means another process polls the bot, or a webhook is set. chamvi removes no webhook: call `deleteWebhook` yourself. The poll keeps retrying.
- **Outages** are retried without an end, at most 30 s apart. Only a refused token (`telegram_auth`: status 401 or 404, a malformed one, a failing provider) is `failed`.
- **Groups.** A bot starts in Telegram's privacy mode: in a group it is documented to receive the commands meant for it (`/start@name`) and the replies to it. Turn the mode off with @BotFather, or make the bot an admin, so that plain `@name` mentions reach it, and for `requireMention: false`.
- **Stop** ends the poll within 25 s.
- **Not run against the real Telegram yet.** The [Telegram guide](https://chamvi.dev/deployment/telegram#not-verified) lists what is assumed and not verified.

## API

| Export | Holds |
|---|---|
| `createTelegramChat(options)` | `{ chat, ingress, channel, status() }` |
| `telegramModule(options)`, `TelegramModule`, `TELEGRAM_MODULE_NAME`, `TELEGRAM_CONNECTION_TYPE`, type `TelegramModuleOptions` | On `@chamvi/chat-telegram/module` |
| Types `TelegramChatOptions`, `TelegramChatSetup`, `TelegramPolicy`, `TelegramIdentity`, `TelegramConnectionStatus`, `TelegramPollLock` | |
| `TELEGRAM_ADAPTER_NAME` `'telegram'`, `TELEGRAM_API_URL`, `TELEGRAM_TEXT_MAX_CHARS` 4096, `TELEGRAM_FILE_MAX_BYTES` 20 MiB, `TELEGRAM_RECONNECT`, `TELEGRAM_SHUTDOWN_TIMEOUT_MS` 20 000, `TELEGRAM_POLL_LOCK_PREFIX`, `TELEGRAM_POLL_LOCK_TTL_MS` 90 000 | |
| Error codes `telegram_auth`, `telegram_connection` (`TELEGRAM_*_ERROR_CODE`) | Failed sends and downloads are `chat_request` |

The full option reference is the [Telegram guide](https://chamvi.dev/deployment/telegram).

## License

Made with 💚

Published under [Apache License 2.0](./LICENSE).
