<p align="center">
    <img src="https://raw.githubusercontent.com/chamvi/chamvi/master/.github/assets/logo.svg" alt="@chamvi/chat" width="128" height="128" />
</p>

<h1 align="center">@chamvi/chat</h1>

<p align="center">
    <b>Chat channels for chamvi agents.</b><br>
    Chat SDK adapters start runs and get replies through one channel,<br>
    and platform packages plug into it through a public seam.
</p>

<p align="center">
    <a href="https://www.npmjs.com/package/@chamvi/chat"><img src="https://img.shields.io/npm/v/@chamvi/chat" alt="npm version" /></a>
    <a href="https://github.com/chamvi/chamvi/actions/workflows/ci.yml"><img src="https://github.com/chamvi/chamvi/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
    <a href="https://github.com/chamvi/chamvi/blob/master/packages/chat/LICENSE"><img src="https://img.shields.io/npm/l/@chamvi/chat" alt="License" /></a>
</p>

---

**Table of Contents**
- [Installation](#installation)
- [Usage](#usage)
- [Webhooks](#webhooks)
- [Platform packages](#platform-packages)
- [Subscriptions and replies](#subscriptions-and-replies)
- [Memory](#memory)
- [Trust](#trust)
- [Limits](#limits)
- [With @chamvi/app](#with-chamviapp)
- [API](#api)
- [License](#license)

## Installation

```bash
npm install @chamvi/chat @chamvi/core @chamvi/http chat --save
```

ESM only, Node.js `>=26.0.0`. `@chamvi/core`, `@chamvi/errors`, `@chamvi/http` (the webhook body reader) and [`chat`](https://www.npmjs.com/package/chat) (the Chat SDK, 4.45 or later in the 4.x line) are peer dependencies; `smob` is the only runtime dependency. `@chamvi/app` is an optional peer of `@chamvi/chat/module`. The package imports no platform SDK: WhatsApp Web lives in [`@chamvi/chat-whatsapp`](https://www.npmjs.com/package/@chamvi/chat-whatsapp).

| Entry | Holds |
|---|---|
| `@chamvi/chat` | `chatChannel()`, `createChatIngressAdapter()`, `chat.on()`/`chat.to()`, the platform seam `IChatPlatform`, the limits and error codes |
| `@chamvi/chat/module` | `chatModule()`, which contributes a prebuilt channel to a `@chamvi/app` app |

## Usage

Any Chat SDK `Adapter` works through the channel. Wrap it with `createChatIngressAdapter()` before registering it with the `Chat`, so chamvi's intake, not the SDK's handlers and pre-handler deduplication, accepts its messages; the channel owns that `Chat` alone. Register the channel on the engine, subscribe an agent with `channel.on()` and reply from a tool with `ctx.channels.findOneOrFail('chat').emit()`:

```typescript
import type { LanguageModel } from 'ai';
import { z } from 'zod';
import { Chat } from 'chat';
import type { Adapter, StateAdapter } from 'chat';
import {
    AgentRevisionService,
    ArtifactService,
    CheckpointService,
    ConversationService,
    EffectService,
    Engine,
    IdempotencyService,
    LockService,
    RunService,
    StateService,
    StepService,
    defineModelAgent,
    defineTool,
    systemClock,
} from '@chamvi/core';
import type { IClock, IEngine } from '@chamvi/core';
import { chatChannel, createChatIngressAdapter } from '@chamvi/chat';
import {
    MemoryAgentRevisionRepository,
    MemoryArtifactRepository,
    MemoryCheckpointRepository,
    MemoryConversationRepository,
    MemoryEffectRepository,
    MemoryIdempotencyRepository,
    MemoryLockRepository,
    MemoryRegistry,
    MemoryRunRepository,
    MemoryStateDocumentRepository,
    MemoryStateRepository,
    MemoryStepRepository,
} from '@chamvi/store-memory';

export function createChatEngine(
    model: LanguageModel,
    // adapter: any Chat SDK adapter whose platform posts webhooks; state: a Chat SDK state adapter
    options: {
        adapter: Adapter;
        state: StateAdapter;
        clock?: IClock
    },
): IEngine {
    const { CHAT_USERS, APP_URL } = process.env;

    if (!CHAT_USERS || !APP_URL) {
        throw new Error('Set CHAT_USERS (platform user ids, comma separated) and APP_URL.');
    }

    const allowed = new Set(CHAT_USERS.split(','));

    // chamvi's intake, not the Chat SDK's handlers, accepts the adapter's messages
    const ingress = createChatIngressAdapter(options.adapter);
    const chat = new Chat({
        userName: 'chamvi',
        adapters: { [ingress.name]: ingress },
        state: options.state,
        logger: 'warn',
        concurrency: 'concurrent',
    });

    const channel = chatChannel({
        chat,
        adapters: [ingress],
        // the platform posts to POST /channels/chat/<adapter> (the http app's channel mount)
        webhooks: [ingress.name],
        // only these users start runs; everybody else is ignored
        allowMessage: ({ message }) => allowed.has(message.author.userId),
        resolveInvoker: ({ message }) => ({
            id: message.author.userId,
            kind: 'chat',
            bindings: [],
        }),
        // a link to the approval in the chamvi UI: ids only, answered there
        approvalUrl: ({ runId, approvalId }) => `${APP_URL}/ui/approvals?run=${encodeURIComponent(runId)}&approval=${encodeURIComponent(approvalId)}`,
    });

    const reply = defineTool({
        description: 'Reply in the chat the message came from.',
        inputSchema: z.object({ text: z.string() }),
        execute: async ({ text }, { context }) => {
            // the source chat: no address needed
            await context.channels.findOneOrFail('chat').emit({ body: text });

            return 'sent';
        },
    });

    const assistant = defineModelAgent({
        name: 'assistant',
        model,
        instructions: 'You are the team\'s assistant. Answer with the reply tool.',
        // one memory per direct chat and one per group
        conversation: true,
        // direct messages and mentions in a group
        channels: [channel.on()],
        tools: { reply },
    });

    // runs, steps, checkpoints, effects, artifacts, state and conversations in memory, gone with the process: @chamvi/app keeps them in PostgreSQL
    const registry = new MemoryRegistry();
    const runs = new MemoryRunRepository({ registry });
    const locks = new MemoryLockRepository({ registry });

    return new Engine({
        runService: new RunService({ repository: runs, clock: options.clock ?? systemClock }),
        stepService: new StepService({ repository: new MemoryStepRepository({ registry }) }),
        checkpointService: new CheckpointService({ repository: new MemoryCheckpointRepository({ registry }) }),
        effectService: new EffectService({ repository: new MemoryEffectRepository({ registry }) }),
        agentRevisionService: new AgentRevisionService({ repository: new MemoryAgentRevisionRepository({ registry }) }),
        artifactService: new ArtifactService({ repository: new MemoryArtifactRepository({ registry }) }),
        stateService: new StateService({
            repository: new MemoryStateRepository({ registry }),
            documentRepository: new MemoryStateDocumentRepository({ registry }),
        }),
        lockService: new LockService({ repository: locks, clock: options.clock ?? systemClock }),
        idempotencyService: new IdempotencyService({
            repository: new MemoryIdempotencyRepository({ registry }),
            clock: options.clock ?? systemClock,
        }),
        // conversations in memory too; use @chamvi/store-db in production
        conversationService: new ConversationService({
            repository: new MemoryConversationRepository({ registry }),
            clock: options.clock ?? systemClock,
        }),
        agents: [assistant],
        channels: [channel],
        clock: options.clock,
        conversations: { authorize: ({ agent }) => agent === 'assistant' },
    });
}
```

Nothing initializes when the channel is built: the channel's `start` (the engine's) binds the adapters, initializes the `Chat`, then calls `connect`. `allowMessage` is required for every adapter (who may start runs); `resolveInvoker` names the runs' invoker (none by default); `connect`/`disconnect` hook a socket-style adapter into the channel's start and stop. A message starts runs only when `allowMessage` allows it; a refused message is dropped silently: no run, no reply, no download. Generic webhook adapters are covered by tests with fake adapters only: chamvi has verified no platform but WhatsApp Web.

## Webhooks

A webhook adapter's platform posts to `POST /channels/<channel>/<adapter>` (the http app's channel mount; only the adapters listed in `webhooks`, anything else 404). The body is read up to `CHAT_BODY_LIMIT_BYTES` (1 MiB, 413 above it) and handed to the adapter's own `handleWebhook`, which verifies the request. The answer waits until every message the adapter handed over is stored as runs (at most `CHAT_WEBHOOK_TIMEOUT_MS`, 30 s), and is a 503 when one could not be for a reason a redelivery may fix (a store failure, the channel not started or stopping, the timeout), so the platform redelivers. A message only refused (media, no text, invalid ids, a denied conversation, a throwing filter) is reported once and gets the adapter's own answer, since a redelivery would be refused again. GET challenge flows are not served. Only messages the adapter hands over within the request's async context are tracked: an adapter that passes them to a consumer started outside it (a queue, a pre-request listener) is not waited for, and its own 2xx stands. The mount sits under the http app's general rate limit unless `channelRateLimits` names the channel.

## Platform packages

A platform package (such as [`@chamvi/chat-whatsapp`](https://www.npmjs.com/package/@chamvi/chat-whatsapp)) builds its `Chat`, its wrapped adapter and a `chatChannel()` like any app, and passes what only the transport knows as `platform` (`IChatPlatform`, every hook optional and called on the platform object):

| Hook | Runs | Answers |
|---|---|---|
| `online()` | per send, after `prepare`, only while the channel is started | false refuses the send (`chat_request`, nothing posted); default true |
| `prepare({ adapter, threadId, text, key })` | per send, after the address decoded and the message rendered, before `online` | a throw refuses the target (its error as is); else the post `(signal) => Promise` the channel calls once, bounded by `timeoutMs` and the send's signal (a failure a `chat_request`); its `signal` aborts at whichever comes first, so the platform can cancel its request; `key` is the message key, so a transport can derive a stable message id. Default the adapter's `postMessage(threadId, { raw: text })` |
| `conversationTarget(incoming, payload)` | per agent with `conversation`, after `allowMessage`, the text checks and `resolveInvoker` | the conversation identity; undefined refuses that agent (`chat_intake_failed`), a throw fails the message. Default from the payload |
| `sentMessageId({ key })` | with `answers`, per reply that quotes a message | the platform id of the message sent under `key` (the id `prepare` sends), so a quote matches its approval; without it a quote never answers. Default none |
| `sentAccount(posted)` | per send, with what the post resolved | the platform id of the account it went out through (never a secret), recorded with a delivered approval. Default none: the approval is bound to no account |
| `receivedAccount(incoming)` | with `answers`, per reply while an approval is open | the id, in the same form, of the account the message arrived through; an approval bound to another account is not answered. Default none |
| `acceptSignal(incoming)` | once per message, before `allowMessage` | a signal that bounds accepting it: its abort ends the transcription and every wait, and nothing is dispatched after it. Default none |

The channel checks the platform at construction (`InvalidAgentDefinitionError` for one that is no object, a hook that is no function, or a plain object with a key that is no hook). Its socket lifecycle stays with `connect`/`disconnect`, its message policy with `allowMessage`/`resolveInvoker`.

## Subscriptions and replies

`channel.on({ adapter?, events?, id?, filter?, concurrencyMaxRuns? })` subscribes an agent; `events` are `direct` (a direct chat), `mention` (the bot mentioned in a group) and `message` (any other group message), default `['direct', 'mention']`. `chat.on()` does the same for the channel named `chat`. A run's payload is a small `ChatPayload` (`adapter`, `event`, `threadId`, `channelId`, `message: { id, text, author, sentAt? }`), never the platform's raw object; its address is the chat, so a tool's `emit()` without an address replies there. `channel.to({ adapter, threadId })` builds the address of another chat.

A message is accepted once per agent (the idempotency key hashes channel, adapter, thread, sender and message id), so a redelivery starts no second run; a transient store failure is retried twice (1 s, 2 s), then reported as `chat_intake_failed`.

Approvals (`ctx.channels.findOneOrFail('chat').approve()`) send a text with the title, the body (cut to fit), the options and the `approvalUrl` link (`Approve or deny: <link>`, with options `Choose and approve or deny: <link>`); the owner answers in the chamvi UI. The link carries ids only; there are no native buttons. Without `answers`, a reply in the chat does not answer an approval.

## Answers in the chat

`chatChannel({ answers: {} })` (off by default; `{ model?, timeoutMs? }`) lets the sender answer an approval by replying to it in a direct chat. A model reads the reply as approve, deny or unclear, in any language: by default the model of the approval's agent (else the engine's), bounded by `timeoutMs` (default `CHAT_ANSWER_TIMEOUT_MS`, 15 s). It sees only the approval's title and the reply, has no tools, and a model failure or timeout counts as unclear and is reported to `onError`. `answers` needs `resolveInvoker`. Only a direct message whose invoker holds `chamvi_agent_approve` for the run's agent answers, and only an approval that reached the chat before the reply was sent; the answer goes through `engine.approve()` with that invoker as approver, once per reply.

- A reply quoting an approval message answers that approval, when the platform names its sent messages (`IChatPlatform.sentMessageId`). A quote that names no open approval (any other message, an approval no longer open, or a quote without a usable id) is an ordinary message.
- A reply without a quote answers the one open approval of the chat; with several open, the sender is asked to quote the one meant (without quote matching, to answer in the dashboard).
- Only the account that delivered an approval takes its answer: through a replaced bot the reply gets `This approval cannot be answered here. Answer it in the chamvi dashboard.` (`CHAT_ANSWER_NOTICE_ELSEWHERE`) and the approval stays open.
- The reply's send time (the platform's clock) must not be before the approval's delivery (the server's clock): clock skew errs towards not answering.
- A redelivery of a reply that answered is dropped (no run). When the answer itself fails (a store failure), the reply's claim is released and a redelivery may answer. A redelivery of a reply whose first handling never finished (a crash, a store call that hangs across a stop) waits for it up to 10 s, then answers if the approval is still open. An approval answered elsewhere meanwhile gets `This approval is no longer open.`
- While a run that started in a chat (or its conversation) waits on an approval, the same agent's next run there waits behind it (per-chat and per-conversation run concurrency).
- Anything else (an unclear reply, a group message, a sender without the permission, a store failure before the answer, reported to `onError`) starts runs as usual.
- Approvals to a group chat (the adapter's `isDM` is not true), with options, and trust-gate approvals (`generic`), are not answerable in the chat, still need `approvalUrl` and are cut as without `answers`; an answerable approval ends with `Reply to this message to approve or deny.` (`CHAT_ANSWER_HINT`; without quote matching `Send a new message here (not a reply) to approve or deny.`, `CHAT_ANSWER_HINT_PLAIN`) and needs no link. An answerable approval is never cut: one that does not fit `maxTextChars` is refused before the run waits (the channel's `fits`), so the tool's `approve()` fails with a `ValidationError`; keep its title and body within the chat's limit. A reply answers an approval only if it renders whole under the channel's current options; raising `maxTextChars` or dropping `approvalUrl` can make an approval sent cut before the change answerable, so change those settings with no approvals open.

## Voice messages

`chatChannel({ voice: { model: 'stt/whisper-large-v3-turbo' } })` (off by default) transcribes a message whose only attachment is one audio file the platform can download, after `allowMessage` and `resolveInvoker`, and handles it as a text message: `[Voice message] ` plus the transcript. The model is a transcription model string resolved by the app's model resolver (or a `TranscriptionModel`) and must resolve when the channel starts. Options:

| Option | Default | |
|---|---|---|
| `model` | required | A `'<provider>/<model id>'` string or a `TranscriptionModel` |
| `maxBytes` | `CHAT_VOICE_MAX_BYTES` (10 MiB) | The largest note, by the platform's reported size before the download and by the downloaded body |
| `maxSeconds` | `CHAT_VOICE_MAX_SECONDS` (300) | The longest note by its reported duration, checked before the download |
| `timeoutMs` | `CHAT_VOICE_TIMEOUT_MS` (60 s) | Download and transcription together, on the engine's clock |
| `label` | `CHAT_VOICE_LABEL` (`'[Voice message] '`) | Put before the transcript |

A note that is too long or too large gets `Voice message too long: at most <N> minutes.` (`1 minute.` for N = 1), one that cannot be transcribed `I could not understand the voice message.`; neither starts a run. The audio is never stored. At most two notes per channel hold a slot (downloaded and transcribed) at once; a timed-out note releases its slot while its download is abandoned, not cancelled, so a platform should bound its own download in time and bytes. A notice is sent once per delivery: a redelivery can post it again. A note no agent subscribes to (by adapter and event; filters run on the transcript) and no answer could take, or audio with typed text, is refused as an attachment: nothing is downloaded, no notice is sent.

The channel checks the downloaded size only after the platform's `fetchData` returned and cannot cancel it, so `maxBytes` bounds memory only when `fetchData` bounds its own read (as those of `@chamvi/chat-whatsapp` and `@chamvi/chat-telegram` do); the Chat SDK's stock adapters download without a limit, which is why `@chamvi/chat-discord` removes theirs.

## Memory

An agent with `conversation: true` gets one memory per chat through core's [conversation memory](https://chamvi.dev/guide/conversations): the channel binds each message through the engine's trusted conversation intake, never through a payload field. It needs the engine's conversation service (`conversationService`, on memory or `@chamvi/store-db` repositories) and the engine's `conversations: { authorize }` (`createApp({ conversations })`). The identity is the channel, the `account` alias, the chat and an audience: `direct:<sender>` for a direct chat, `group:<channel id>` for a group, so a group shares one memory among its members. Accepted message text and replies emitted to the source chat are remembered; `history: 0` is the only setting (no platform history is fetched). A platform package may name its own identity (`IChatPlatform.conversationTarget`).

## Trust

Every run a chat channel starts is tainted (`untrusted: true` by default; `false` only for a fully trusted private deployment), so tools classified `guardWhenTainted` ask for approval (or are denied) in these runs. A reply to the source chat is exempt from the outbound gate; a send to another chat goes through it. A configured `defaultAddress` is exempt too: it is an ungated sink for tainted runs, so none is set by default.

## Limits

- Text only: a message with attachments or without text is refused (reported, no run), except a voice message with `voice`, which is transcribed into text. No other media download.
- No history (`history: 0`), no message splitting: a message above `maxTextChars` (default `CHAT_TEXT_MAX_CHARS`, 4096 UTF-16 code units) is refused; an approval cuts only its prose (one answerable in the chat is refused instead).
- `ChannelMessage.slot` is ignored: every message is a new chat message.
- Delivery is at least once: a send is bounded by `timeoutMs` (default `CHAT_TIMEOUT_MS`, 30 s); a send that times out may still be delivered and a retry may send it again. A send while the channel is stopped or draining fails.

## With @chamvi/app

```ts
import { createApp } from '@chamvi/app';
import { chatChannel } from '@chamvi/chat';
import { chatModule } from '@chamvi/chat/module';

const channel = chatChannel({ ... });

export default createApp({
    agents: [assistant],
    modules: [chatModule({ channel })],
    conversations: { authorize: ({ agent }) => agent === 'assistant' },
});
```

`chatModule()` contributes the channel to `AppToken.CHANNELS` (module name `chamvi:channel:<name>`); the engine starts and stops it, and the http module mounts its `in` when it serves webhooks. It adds no env variable and constructs nothing, so `chamvi start --check` neither initializes the `Chat` nor connects.

## API

| Export | Entry |
|---|---|
| `chatChannel(options)`, `createChatIngressAdapter(adapter)`, `chat`, `chatAddress()`, `createChatSubscription()` | `@chamvi/chat` |
| `createReloadableChatChannel({ name, adapters, connection?, untrusted?, onError? })`: one permanent channel whose `chatChannel()` a module replaces with `replace(next)` while the app runs; types `IReloadableChatChannel`, `ReloadableChatChannelOptions` | `@chamvi/chat` |
| `CHAT_START_TIMEOUT_MS` 30 000: how long `replace()` waits for the start of the new channel before it gives it up; `CHAT_START_BLOCKED_MESSAGE`: why a later start is refused until that one has shut down | `@chamvi/chat` |
| Types `ChatChannelOptions`, `ChatChannel`, `ChatPayload`, `ChatEvent`, `ChatIncoming`, `ChatIngress`, `ChatApprovalRef`, `IChatPlatform`, `ChatPlatformSend`, `ChatPlatformPost`, `ChatVoiceOptions`, `ChatVoicePayload`, `ChatAudioAttachment` | `@chamvi/chat` |
| `CHAT_CHANNEL_NAME` `'chat'`, `CHAT_TEXT_MAX_CHARS` 4096, `CHAT_TIMEOUT_MS` 30 000, `CHAT_BODY_LIMIT_BYTES` 1 MiB, `CHAT_WEBHOOK_TIMEOUT_MS` 30 000, `CHAT_STOP_TIMEOUT_MS` 30 000, `CHAT_EVENTS`, `DEFAULT_CHAT_EVENTS`, `CHAT_ADDRESS_PREFIX`, `CHAT_VOICE_MAX_BYTES` 10 MiB, `CHAT_VOICE_MAX_SECONDS` 300, `CHAT_VOICE_TIMEOUT_MS` 60 000, `CHAT_VOICE_LABEL` | `@chamvi/chat` |
| Error codes `chat_request`, `chat_intake_failed`, `chat_stop_timeout` (`CHAT_*_ERROR_CODE`) | `@chamvi/chat` |
| `chatModule(options)`, `ChatModule` | `@chamvi/chat/module` |

The full option reference is the [chat reference](https://chamvi.dev/reference/chat).

## License

Made with 💚

Published under [Apache License 2.0](./LICENSE).
