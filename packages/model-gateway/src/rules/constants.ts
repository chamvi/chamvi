/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

/** The provider types the gateway speaks, with the paths a token opens below `<provider>`. */
export const GATEWAY_PATHS: Readonly<Record<string, readonly string[]>> = { anthropic: ['/v1/messages', '/v1/messages/count_tokens'] };

export const COUNT_TOKENS_PATH = '/v1/messages/count_tokens';

/** No `mcp_servers`, `container` or `service_tier`: they reach further, or cost more, than the tokens counted. */
export const BODY_KEYS: readonly string[] = [
    'cache_control',
    'context_management',
    'max_tokens',
    'messages',
    'metadata',
    'model',
    'output_config',
    'stop_sequences',
    'stream',
    'system',
    'temperature',
    'thinking',
    'tool_choice',
    'tools',
    'top_k',
    'top_p',
];

export const MESSAGE_KEYS: readonly string[] = ['content', 'output_config', 'role'];

/** No block of a server tool, no `container_upload`. */
export const BLOCK_TYPES: readonly string[] = [
    'document',
    'image',
    'redacted_thinking',
    'text',
    'thinking',
    'tool_result',
    'tool_use',
];

/** No `file` (the operator's files) and no `url` (fetched by the vendor). */
export const SOURCE_TYPES: readonly string[] = ['base64', 'text'];

/** Clearing drops content of the request; compacting would be a model call of its own. */
export const CONTEXT_EDIT_PREFIX = 'clear_';

/** What Claude Code 2.1.358 sends. Others are dropped: a beta can turn on what the body rules do not know. */
export const BETAS: readonly string[] = [
    'claude-code-20250219',
    'context-management-2025-06-27',
    'effort-2025-11-24',
    'interleaved-thinking-2025-05-14',
    'per-turn-control-2026-07-01',
    'thinking-token-count-2026-05-13',
];

export const REQUEST_HEADERS: readonly string[] = ['accept', 'anthropic-version', 'content-type'];

export const RESPONSE_HEADERS: readonly string[] = [
    'content-type',
    'request-id',
    'retry-after',
    'retry-after-ms',
    'x-should-retry',
];
