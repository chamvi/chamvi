import { defineTool } from '@chamvi/core';
import { issueRunToken } from '@chamvi/model-gateway';
import { jsonSchema } from 'ai';

/** Hands a token to code that must not see the key of the provider `claude`. */
export const askClaude = defineTool({
    description: 'Asks Claude one question.',
    inputSchema: jsonSchema<{ question: string }>({
        type: 'object',
        properties: { question: { type: 'string' } },
        required: ['question'],
    }),
    execute: async ({ question }, { context }) => {
        const handle = await issueRunToken(context, {
            provider: 'claude',
            models: ['claude-sonnet-5-6'],
            maxTokens: 100_000,
            ttlMs: 60_000,
        });

        try {
            const response = await fetch(`${handle.url}/v1/messages`, {
                method: 'POST',
                headers: { 'content-type': 'application/json', 'x-api-key': handle.token },
                body: JSON.stringify({
                    model: 'claude-sonnet-5-6',
                    max_tokens: 1_000,
                    messages: [{ role: 'user', content: question }],
                }),
            });

            return await response.json();
        } finally {
            await handle.close();
        }
    },
});
