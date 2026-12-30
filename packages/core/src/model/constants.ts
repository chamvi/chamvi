/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { defineContextKey } from '../context/module.ts';
import type { ModelContext } from './types.ts';

/** The engine's models for resolveModel(); set by the engine itself, never through provide(). */
export const MODEL_CONTEXT = defineContextKey<ModelContext>('model');

/** What the providers of `PROVIDER_*` (@chamvi/app) and Amazon Bedrock say to an input above the context window. */
export const CONTEXT_OVERFLOW_PATTERNS: readonly RegExp[] = [
    // OpenAI's code, also behind a gateway
    /context_length_exceeded/,
    // Anthropic: the input alone, then input plus max_tokens
    /prompt is too long/i,
    /exceed context limit/i,
    // OpenAI (Responses, Chat Completions, a project's own limit); Mistral and vLLM share the second wording
    /exceeds the context window/i,
    /maximum context length/i,
    /input tokens exceed the configured limit/i,
    // Google
    /input token count.*exceeds the maximum number of tokens/i,
    // xAI
    /maximum prompt length is \d/i,
    // llama.cpp, Ollama
    /exceeds the available context size/i,
    /input length exceeds the context length/i,
    // Amazon Bedrock
    /input is too long for requested model/i,
];

/** A limit over time, whatever else the message names. */
export const RATE_LIMIT_PATTERN = /rate[_ ]limit|too many requests|(?:tokens|requests) per (?:min|hour|day)/i;
