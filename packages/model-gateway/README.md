<p align="center">
    <img src="https://raw.githubusercontent.com/chamvi/chamvi/master/.github/assets/logo.svg" alt="@chamvi/model-gateway" width="128" height="128" />
</p>

<h1 align="center">@chamvi/model-gateway</h1>

<p align="center">
    <b>Model gateway for chamvi agents.</b><br>
    Code in a sandbox calls a configured model provider with a short-lived token:<br>
    it never holds the key, and spends no more than the token allows.
</p>

<p align="center">
    <a href="https://www.npmjs.com/package/@chamvi/model-gateway"><img src="https://img.shields.io/npm/v/@chamvi/model-gateway" alt="npm version" /></a>
    <a href="https://github.com/chamvi/chamvi/actions/workflows/ci.yml"><img src="https://github.com/chamvi/chamvi/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
    <a href="https://github.com/chamvi/chamvi/blob/master/packages/model-gateway/LICENSE"><img src="https://img.shields.io/npm/l/@chamvi/model-gateway" alt="License" /></a>
</p>

---

## Installation

```bash
npm install @chamvi/model-gateway --save
```

ESM only, Node.js `>=26.0.0`. `@chamvi/core` is a peer dependency, `@chamvi/app` (for `/module`) and `@chamvi/http` (types) are optional ones.

## Usage

Add the module to the app. It needs `ENCRYPTION_KEYS` and the address a sandbox reaches the app at:

```bash
ENCRYPTION_KEYS=k1:<base64 of 32 random bytes>
MODEL_GATEWAY_URL=http://host.docker.internal:3000   # default PUBLIC_URL and BASE_PATH
```

```ts
createApp({ modules: [modelGatewayModule()] }); // from @chamvi/model-gateway/module
```

A tool then issues a token for one provider and hands it to whatever needs the model. [`@chamvi/coding-claude-code`](https://github.com/chamvi/chamvi/tree/master/packages/coding-claude-code) does so for Claude Code:

```typescript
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
```

## What a token opens

`POST <base path>/model-gateway/<provider>/v1/messages` and `.../v1/messages/count_tokens`, for a provider of type `anthropic` from the dashboard, `chamvi.json`, `createApp()` or env. A provider given as an AI SDK object cannot be served: its key is not known.

- The token is good only for its provider and models, while its run is `running`, until it is closed or expires. Any replica with the same `ENCRYPTION_KEYS` accepts it.
- Input and output tokens count against `maxTokens`, across replicas. The last call and parallel ones can pass the limit by at most their own `max_tokens`. A call the client gives up on counts as its input and its whole `max_tokens`.
- The body is checked against allowlists: tools the client executes, inline images and documents, no vendor-side files, URLs, MCP servers or web search.
- Every refusal is a `403`; more than 120 requests a minute with one token get a `429`.

The full page: [chamvi.dev/guide/claude-code](https://chamvi.dev/guide/claude-code).

## License

Made with 💚

Published under [Apache-2.0 License](./LICENSE).
