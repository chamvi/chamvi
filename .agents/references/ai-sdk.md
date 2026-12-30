# Reference: AI SDK provider packages

- **Project:** [vercel/ai](https://github.com/vercel/ai). Provider behaviour chamvi relies on beyond the `ai` types.
- **Verified against:** `@ai-sdk/anthropic` 4.0.120 (installed), `@ai-sdk/amazon-bedrock` 5.0.172 (npm tarball, not a dependency), read 2026-12-24. Paths are relative to each package's `dist/`.

## Prompt cache breakpoints

chamvi side: `packages/core/src/engine/execute/prompt-cache/`.

| External | chamvi | Notes |
|---|---|---|
| anthropic `index.js` `createAnthropic()`: provider `anthropic.messages`, or its `name` option | `isAnthropicProvider()`, `isAnthropicModel()` (`packages/core/src/model/provider.ts`), read by `resolveCacheBreakpoint()` | A renamed provider is not detected: `promptCache: true`. |
| anthropic `index.js` `getCacheControl()`: `providerOptions.anthropic.cacheControl` (or `cache_control`) on tools, system messages, message parts, and a message (applied to its last part) | `ANTHROPIC_CACHE_OPTIONS`, `cacheMarkOf()` | |
| anthropic `index.js` `CacheControlValidator`, `MAX_CACHE_BREAKPOINTS = 4`: counts in the order system, messages, tools and drops a fifth with a warning | `PROMPT_CACHE_MAX_BREAKPOINTS` | The engine stays within 4 itself. An author's breakpoints in the trigger message or a tool result can exceed it: the engine's tool one is dropped first. |
| bedrock `index.js` `AmazonBedrockChatLanguageModel`: provider `amazon-bedrock` for every model family; `getCachePoint()`: `providerOptions.bedrock.cachePoint` (or `amazonBedrock`) on system messages, messages and parts | `BEDROCK_CACHE_OPTIONS`, detected by `isAnthropicModel()` (`anthropic` or `claude` in the model id) | Its `prepareTools()` reads no cache point, so the engine sets none on a tool; the system one covers the tools. An inference profile ARN names no model: `promptCache: true`. |
| bedrock `anthropic/index.js` `createAmazonBedrockAnthropic()`: provider `bedrock.anthropic.messages`, built on Anthropic's language model | `ANTHROPIC_CACHE_OPTIONS` | Reads `anthropic.cacheControl`, not `bedrock.cachePoint`. |

API rule ([prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching), "Mixing different TTLs"): a 1 hour breakpoint must come before every 5 minute one, so the engine adds none before an author's `ttl: '1h'`.

## Reasoning after a compaction

| External | chamvi | Notes |
|---|---|---|
| Anthropic API, [prefix checks on thinking blocks](https://platform.claude.com/docs/en/build-with-claude/preserved-thinking/prefix-checks): a thinking block sent back after an earlier message, `system` or `tools` changed can be refused with a 400; leaving all of them out is valid, one in between is not. `cache_control` does not count as a change | `withoutReasoning()` (`packages/core/src/engine/execute/compaction/reasoning.ts`) | Applied to every compacted history of an Anthropic model. |
| Proof of a thinking block in `providerOptions`: anthropic `index.js` `anthropic.signature` or `redactedData`; bedrock `index.js` the same and `redactedContent` under `bedrock` and `amazonBedrock` | `hasAnthropicReasoning()` (`packages/core/src/model/provider.ts`) | Covers a model whose names say nothing (an inference profile ARN, an alias). |

## Context overflow

chamvi side: `isContextOverflow()` (`packages/core/src/model/overflow.ts`), `CONTEXT_OVERFLOW_PATTERNS` (`packages/core/src/model/constants.ts`). Read 2026-12-30: `@ai-sdk/openai` 4.0.145, `google` 4.0.150, `mistral` 4.0.107, `xai` 5.0.70 (npm tarballs). Every package puts the provider's message into `APICallError.message` and the parsed body into `data` (`*-error.ts`, `errorToMessage`).

| Provider | Wording | Source |
|---|---|---|
| Anthropic | 400 "prompt is too long"; on models before Claude 4.5 input plus `max_tokens` is a validation error ("exceed context limit"), later ones stop with `model_context_window_exceeded` (finish reason `length`, no error) | [Context windows](https://platform.claude.com/docs/en/build-with-claude/context-windows); the second wording from openclaw `packages/ai/src/utils/overflow.ts` |
| OpenAI | 400, code `context_length_exceeded`; in a stream a `response.failed` or `error` frame, a plain object | [Error codes](https://developers.openai.com/api/docs/guides/error-codes); messages from langchainjs `langchain-openai/src/utils/client.ts` |
| Google | 400 `INVALID_ARGUMENT` "The input token count (n) exceeds the maximum number of tokens allowed (n)" | user reports on discuss.ai.google.dev |
| Mistral | 400, code 3051, "Prompt contains n tokens, too large for model with n maximum context length" | user reports on discuss.google.dev |
| xAI | "This model's maximum prompt length is n but the request contains n tokens" | opencode `packages/ai/src/provider-error.ts` and others; not in xAI's docs |
| Gateway | the provider's message in a `GatewayInvalidRequestError` (`create-gateway-error.ts`) | installed package |
| vLLM, llama.cpp, Ollama | "maximum context length is", "exceeds the available context size", "input length exceeds the context length" | their server sources |
| Bedrock | "Input is too long for requested model" | opencode, openclaw |

A token rate limit (429, "tokens per min") is none, even where it says "Request too large".
