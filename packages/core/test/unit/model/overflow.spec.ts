/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { APICallError, RetryError } from 'ai';
import { describe, expect, it } from 'vitest';
import { isContextOverflow } from '../../../src/model/overflow.ts';

/** The error a provider package builds for a refused request: `message` as its `errorToMessage` reads it from `data`. */
function refused(statusCode: number, message: string, data?: unknown): APICallError {
    return new APICallError({
        message,
        statusCode,
        data,
        url: 'https://provider.test/v1',
        requestBodyValues: {},
    });
}

/** What each provider type of `PROVIDER_*` (@chamvi/app) answers to a prompt above the window. */
const OVERFLOWS: [string, unknown][] = [
    ['anthropic', refused(400, 'prompt is too long: 213462 tokens > 200000 maximum', {
        type: 'error',
        error: { type: 'invalid_request_error', message: 'prompt is too long: 213462 tokens > 200000 maximum' },
    })],
    ['anthropic, input plus max_tokens', refused(400, 'input length and `max_tokens` exceed context limit: 188240 + 21333 > 200000, decrease input length or `max_tokens` and try again')],
    ['openai responses', refused(400, 'Your input exceeds the context window of this model. Please adjust your input and try again.', {
        error: {
            message: 'Your input exceeds the context window of this model. Please adjust your input and try again.',
            type: 'invalid_request_error',
            param: 'input',
            code: 'context_length_exceeded',
        },
    })],
    ['openai chat', refused(400, 'This model\'s maximum context length is 128000 tokens. However, your messages resulted in 134210 tokens. Please reduce the length of the messages.')],
    ['openai configured limit', refused(400, 'Input tokens exceed the configured limit of 272000 tokens. Your messages resulted in 300000 tokens. Please reduce the length of the messages.')],
    ['openai, the code alone', refused(400, 'Bad Request', { error: { message: 'Refused.', code: 'context_length_exceeded' } })],
    ['openai, a frame of the stream', {
        type: 'response.failed',
        sequence_number: 3,
        response: { error: { code: 'context_length_exceeded', message: 'Refused.' } },
    }],
    ['google', refused(400, 'The input token count (1200345) exceeds the maximum number of tokens allowed (1048576).', {
        error: {
            code: 400,
            message: 'The input token count (1200345) exceeds the maximum number of tokens allowed (1048576).',
            status: 'INVALID_ARGUMENT',
        },
    })],
    ['mistral', refused(400, 'Prompt contains 65673 tokens, too large for model with 32768 maximum context length')],
    ['xai', refused(400, 'This model\'s maximum prompt length is 131072 but the request contains 537812 tokens.')],
    ['openai-compatible: vLLM', refused(400, 'This model\'s maximum context length is 8192 tokens. However, your prompt contains 9000 input tokens, which exceeds this limit even without any output tokens. Please reduce the length of the input prompt.')],
    ['openai-compatible: llama.cpp', refused(400, 'request (9000 tokens) exceeds the available context size (8192 tokens), try increasing it')],
    ['openai-compatible: Ollama', refused(413, 'the input length exceeds the context length')],
    ['amazon bedrock', refused(400, 'Input is too long for requested model.')],
    ['gateway', Object.assign(new Error('prompt is too long: 213462 tokens > 200000 maximum'), {
        name: 'GatewayInvalidRequestError',
        statusCode: 400,
        cause: refused(400, 'Bad Request'),
    })],
];

const RATE_LIMIT = 'Request too large for gpt-5 in organization org-1 on tokens per min (TPM): Limit 30000, Requested 45000.';

describe('isContextOverflow', () => {
    it.each(OVERFLOWS)('recognizes %s', (_name, error) => {
        expect(isContextOverflow(error)).toBe(true);
    });

    it('looks through a RetryError and causes', () => {
        const [, error] = OVERFLOWS[0]!;

        expect(isContextOverflow(new RetryError({
            message: 'Failed after 3 attempts.',
            reason: 'maxRetriesExceeded',
            errors: [refused(500, 'Internal'), error],
        }))).toBe(true);
        expect(isContextOverflow(new Error('wrapped', { cause: error }))).toBe(true);
        expect(isContextOverflow('prompt is too long: 2 tokens > 1 maximum')).toBe(true);
    });

    it.each([
        ['an OpenAI token rate limit', refused(429, RATE_LIMIT, {
            error: {
                message: RATE_LIMIT,
                type: 'tokens',
                code: 'rate_limit_exceeded',
            },
        })],
        ['a token rate limit without a status', { error: { message: RATE_LIMIT, code: 'rate_limit_exceeded' } }],
        ['a rate limit that names the window', refused(429, 'This request would exceed the rate limit: maximum context length requests per minute')],
        ['a Bedrock throttle', refused(429, 'Too many tokens, please wait before trying again.')],
        ['an output limit', refused(400, 'max_tokens: 100000 > 64000, which is the maximum allowed number of output tokens for claude')],
        ['another bad request', refused(400, 'messages: text content blocks must be non-empty')],
        ['a request body above its size', refused(413, 'Request exceeds the maximum allowed number of bytes.')],
        ['a server error', refused(500, 'Internal server error')],
        ['nothing', undefined],
    ])('is false for %s', (_name, error) => {
        expect(isContextOverflow(error)).toBe(false);
    });

    it('reads no request of the error, which holds the conversation', () => {
        const error = new APICallError({
            message: 'Bad Request',
            statusCode: 400,
            url: 'https://provider.test/v1',
            requestBodyValues: { messages: ['prompt is too long'] },
            responseBody: 'you sent: prompt is too long',
        });

        expect(isContextOverflow(error)).toBe(false);
    });

    it('ends on an error that is its own cause', () => {
        const error = new Error('loop');

        error.cause = error;

        expect(isContextOverflow(error)).toBe(false);
    });
});
