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
