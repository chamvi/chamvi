import type { LanguageModel } from 'ai';
import { Chat } from 'chat';
import type { Adapter, StateAdapter } from 'chat';
import { z } from 'zod';
import { createApp } from '@chamvi/app';
import { cron } from '@chamvi/channel-cron';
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
import { chatChannel, createChatIngressAdapter } from '@chamvi/chat';
import type { IChatPlatform } from '@chamvi/chat';
import { chatModule } from '@chamvi/chat/module';
import { createDiscordChat } from '@chamvi/chat-discord';
import { discordModule } from '@chamvi/chat-discord/module';
import { chatDiscordUiModule } from '@chamvi/chat-discord-ui/module';
import { createTelegramChat } from '@chamvi/chat-telegram';
import { telegramModule } from '@chamvi/chat-telegram/module';
import { chatTelegramUiModule } from '@chamvi/chat-telegram-ui/module';
import { createWhatsAppChat } from '@chamvi/chat-whatsapp';
import type { IWhatsAppAuthProvider } from '@chamvi/chat-whatsapp';
import { whatsappModule } from '@chamvi/chat-whatsapp/module';
import { chatWhatsappUiModule } from '@chamvi/chat-whatsapp-ui/module';
import { uiModule } from '@chamvi/ui/module';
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

declare const model: LanguageModel;
// an exclusive session store of your own (or whatsappModule's, below)
declare const auth: IWhatsAppAuthProvider;
// a Chat SDK state adapter
declare const state: StateAdapter;
// any Chat SDK adapter of a webhook platform
declare const platformAdapter: Adapter;
// a platform client of your own
declare const client: { connected: boolean; send(threadId: string, text: string, messageId: string, signal: AbortSignal): Promise<void> };
declare function showQr(qr: string): void;
// the bot token from your secret store, read per login and per send
declare function readDiscordToken(): Promise<string>;
// the bot token from your secret store, read per request
declare function readTelegramToken(): Promise<string>;

const approvalUrl = ({ runId, approvalId }: { runId: string; approvalId: string }) => `https://chamvi.example/ui/approvals?run=${encodeURIComponent(runId)}&approval=${encodeURIComponent(approvalId)}`;

// #region generic
const ingress = createChatIngressAdapter(platformAdapter);
const chat = new Chat({
    userName: 'chamvi',
    adapters: { [ingress.name]: ingress },
    state,
    concurrency: 'concurrent',
});

export const channel = chatChannel({
    chat,
    adapters: [ingress],
    // required for every adapter: who may start runs
    allowMessage: ({ message }) => message.author.userId === 'U0123',
    // served at POST /channels/chat/<adapter>
    webhooks: [ingress.name],
    approvalUrl,
});
// #endregion generic

// #region platform
// passed as chatChannel({ ..., platform }) by a platform package
export const platform: IChatPlatform = {
    // sends go out only while the client is connected
    online: () => client.connected,
    // the client posts itself, with a message id derived from the message key;
    // the signal aborts at the send's deadline or when the channel stops waiting
    prepare: ({
        threadId,
        text,
        key,
    }) => (signal) => client.send(threadId, text, key, signal),
    // the conversation of a message for an agent with `conversation`
    conversationTarget: (_incoming, payload) => ({
        account: 'team',
        chat: payload.threadId,
        audience: `room:${payload.channelId}`,
        text: payload.message.text,
    }),
};
// #endregion platform

// #region agent
/** A reply on the channel `name`; on the run's source channel it answers the source chat. */
const replyOn = (name: string) => defineTool({
    description: 'Reply in the chat the message came from.',
    inputSchema: z.object({ text: z.string() }),
    execute: async ({ text }, { context }) => {
        // the source chat: no address, and no outbound gate in a tainted run
        await context.channels.findOneOrFail(name).emit({ body: text });

        return 'sent';
    },
});
const reply = replyOn('chat');

export const assistant = defineModelAgent({
    name: 'assistant',
    model,
    instructions: 'Answer with the reply tool.',
    // one memory per direct chat and one per group
    conversation: true,
    // direct messages and group mentions (events: ['direct', 'mention'])
    channels: [channel.on()],
    tools: { reply },
});

// runs, steps, checkpoints, effects, artifacts, state and conversations in memory, gone with the process: @chamvi/app keeps them in PostgreSQL
const registry = new MemoryRegistry();
const runs = new MemoryRunRepository({ registry });
const locks = new MemoryLockRepository({ registry });
export const engine = new Engine({
    runService: new RunService({ repository: runs, clock: systemClock }),
    stepService: new StepService({ repository: new MemoryStepRepository({ registry }) }),
    checkpointService: new CheckpointService({ repository: new MemoryCheckpointRepository({ registry }) }),
    effectService: new EffectService({ repository: new MemoryEffectRepository({ registry }) }),
    agentRevisionService: new AgentRevisionService({ repository: new MemoryAgentRevisionRepository({ registry }) }),
    artifactService: new ArtifactService({ repository: new MemoryArtifactRepository({ registry }) }),
    stateService: new StateService({
        repository: new MemoryStateRepository({ registry }),
        documentRepository: new MemoryStateDocumentRepository({ registry }),
    }),
    lockService: new LockService({ repository: locks, clock: systemClock }),
    idempotencyService: new IdempotencyService({ repository: new MemoryIdempotencyRepository({ registry }), clock: systemClock }),
    conversationService: new ConversationService({ repository: new MemoryConversationRepository({ registry }), clock: systemClock }),
    agents: [assistant],
    channels: [channel],
    conversations: { authorize: ({ agent }) => agent === 'assistant' },
});
// #endregion agent

// #region module
export default createApp({
    agents: [assistant],
    modules: [chatModule({ channel })],
    conversations: { authorize: ({ agent }) => agent === 'assistant' },
});
// #endregion module

// #region whatsapp
const whatsapp = createWhatsAppChat({
    // a non-secret alias of the account (the conversation account)
    account: 'assistant',
    auth,
    state,
    // placeholder jids: phone number jids, no device suffix; groups need a mention by default
    policy: { senders: ['491701111111@s.whatsapp.net'], groups: ['120363000000000001@g.us'] },
    // undefined denies the message
    resolveInvoker: (identity) => ({
        id: identity.sender,
        kind: 'whatsapp',
        bindings: [],
    }),
    approvalUrl,
    // render the QR for the phone; never log it
    onPairing: ({ qr }) => showQr(qr),
});
// #endregion whatsapp

// #region whatsapp-module
export const whatsappAssistant = defineModelAgent({
    name: 'assistant',
    model,
    instructions: 'Answer with the reply tool.',
    conversation: true,
    channels: [whatsapp.channel.on()],
    tools: { reply },
});

export const whatsappApp = createApp({
    agents: [whatsappAssistant],
    modules: [chatModule({ channel: whatsapp.channel })],
    conversations: { authorize: ({ agent }) => agent === 'assistant' },
});
// #endregion whatsapp-module

// #region whatsapp-store
// the session lives sealed in the app store, under ENCRYPTION_KEYS
const phone = whatsappModule({
    // the connection: its lease, its sealed entries, /connections/whatsapp in the dashboard
    connection: 'whatsapp',
    account: 'assistant',
    state,
    policy: { senders: ['491701111111@s.whatsapp.net'] },
    resolveInvoker: (identity) => ({
        id: identity.sender,
        kind: 'whatsapp',
        bindings: [],
    }),
    // approvalUrl defaults to the dashboard under PUBLIC_URL
});

export const phoneAssistant = defineModelAgent({
    name: 'assistant',
    model,
    instructions: 'Answer with the reply tool.',
    conversation: true,
    channels: [phone.on()],
    // the channel's own name (`chat` unless the options set `name`), not the connection's
    tools: { reply: replyOn(phone.channel.name) },
});

export const phoneApp = createApp({
    agents: [phoneAssistant],
    // no chatModule: whatsappModule contributes the channel and the connection itself;
    // chatWhatsappUiModule serves the page that shows the pairing QR
    // uiModule serves the sign-in a signed-out visitor of the page is sent to
    modules: [phone, uiModule(), chatWhatsappUiModule()],
    conversations: { authorize: ({ agent }) => agent === 'assistant' },
});
// #endregion whatsapp-store

// #region discord
const discord = createDiscordChat({
    // a non-secret alias of the bot (the conversation account)
    account: 'assistant',
    token: readDiscordToken,
    // placeholder snowflakes: the bot's application id, a guild, a channel, users and a role
    applicationId: '100000000000000001',
    state,
    // ids only; guild messages must mention the bot or reply to it by default
    policy: {
        guilds: ['400000000000000001'],
        channels: ['200000000000000001'],
        users: ['500000000000000001'],
        roles: ['800000000000000001'],
        dms: { users: ['500000000000000001'] },
    },
    // undefined denies the message
    resolveInvoker: (identity) => ({
        id: identity.author,
        kind: 'discord',
        bindings: [],
    }),
    approvalUrl,
});
// #endregion discord

// #region discord-module
export const discordAssistant = defineModelAgent({
    name: 'assistant',
    model,
    instructions: 'Answer with the reply tool.',
    // one memory per thread and one per channel's top-level messages
    conversation: true,
    channels: [discord.channel.on()],
    tools: { reply },
});

export const discordApp = createApp({
    agents: [discordAssistant],
    modules: [chatModule({ channel: discord.channel })],
    conversations: { authorize: ({ agent }) => agent === 'assistant' },
});
// #endregion discord-module

// #region discord-app-module
// no token in code: DISCORD_* or the dashboard configure the bot
const discordBot = discordModule({
    state,
    resolveInvoker: (identity) => ({
        id: identity.author,
        kind: 'discord',
        bindings: [],
    }),
});

export const discordBotAssistant = defineModelAgent({
    name: 'assistant',
    model,
    instructions: 'Answer with the reply tool.',
    conversation: true,
    channels: [discordBot.on()],
    // discordModule's channel is named after the module (default `discord`)
    tools: { reply: replyOn('discord') },
});

export const discordBotApp = createApp({
    agents: [discordBotAssistant],
    // no chatModule: discordModule contributes the channel itself
    modules: [discordBot, uiModule(), chatDiscordUiModule()],
    conversations: { authorize: ({ agent }) => agent === 'assistant' },
});
// #endregion discord-app-module

// #region discord-cron
export const briefer = defineModelAgent({
    name: 'briefer',
    model,
    instructions: 'Write a short morning briefing and send it with the reply tool.',
    // the cron run joins the conversation, so it needs memory like the chat
    conversation: true,
    channels: [
        // later DMs from the user land in the same conversation and recall the briefing
        discord.channel.on(),
        cron.on('0 7 * * *', {
            timezone: 'Europe/Berlin',
            // the DM with user 500000000000000001: its thread id is discord:@me:<DM channel id>
            conversation: discord.conversation({ threadId: 'discord:@me:600000000000000001', user: '500000000000000001' }),
            // the user turn of each run
            text: 'Send me my morning briefing.',
        }),
    ],
    // the reply goes to the source DM: no outbound approval even in a tainted run
    tools: { reply },
});

export const brieferApp = createApp({
    agents: [briefer],
    modules: [chatModule({ channel: discord.channel })],
    // a cron dispatch has no invoker: allow it by agent (or by access.identity)
    conversations: { authorize: ({ agent }) => agent === 'briefer' },
});
// #endregion discord-cron

// #region telegram
const telegram = createTelegramChat({
    // a non-secret alias of the bot (the conversation account)
    account: 'assistant',
    token: readTelegramToken,
    // persistent: it keeps where the bot stopped reading
    state,
    // placeholder ids: a user and a group; group messages must address the bot by default
    policy: {
        users: ['100000001'],
        chats: ['-1000000000001'],
    },
    // undefined denies the message
    resolveInvoker: (identity) => ({
        id: identity.author,
        kind: 'telegram',
        bindings: [],
    }),
    approvalUrl,
});
// #endregion telegram

// #region telegram-module
export const telegramAssistant = defineModelAgent({
    name: 'assistant',
    model,
    instructions: 'Answer with the reply tool.',
    // one memory per chat, and per topic
    conversation: true,
    channels: [telegram.channel.on()],
    tools: { reply },
});

export const telegramApp = createApp({
    agents: [telegramAssistant],
    modules: [chatModule({ channel: telegram.channel })],
    conversations: { authorize: ({ agent }) => agent === 'assistant' },
});
// #endregion telegram-module

// #region telegram-app-module
// no token in code: TELEGRAM_* or the dashboard configure the bot
const telegramBot = telegramModule({
    state,
    resolveInvoker: (identity) => ({
        id: identity.author,
        kind: 'telegram',
        bindings: [],
    }),
});

export const telegramBotAssistant = defineModelAgent({
    name: 'assistant',
    model,
    instructions: 'Answer with the reply tool.',
    conversation: true,
    channels: [telegramBot.on()],
    // telegramModule's channel is named after the module (default `telegram`)
    tools: { reply: replyOn('telegram') },
});

export const telegramBotApp = createApp({
    agents: [telegramBotAssistant],
    // no chatModule: telegramModule contributes the channel itself
    modules: [telegramBot, uiModule(), chatTelegramUiModule()],
    conversations: { authorize: ({ agent }) => agent === 'assistant' },
});
// #endregion telegram-app-module
