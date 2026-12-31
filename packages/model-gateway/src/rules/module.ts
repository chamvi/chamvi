/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { isObject } from 'smob';
import {
    BETAS,
    BLOCK_TYPES,
    BODY_KEYS,
    CONTEXT_EDIT_PREFIX,
    COUNT_TOKENS_PATH,
    MESSAGE_KEYS,
    REQUEST_HEADERS,
    RESPONSE_HEADERS,
    SOURCE_TYPES,
} from './constants.ts';
import type { RequestCheck } from './types.ts';

type Values = Record<string, unknown>;

function hasOnly(value: Values, keys: readonly string[]): boolean {
    return Object.keys(value).every((key) => keys.includes(key));
}

/** Whether `list` is absent or an array whose every entry is an object `test` accepts. */
function isListOf(list: unknown, test: (entry: Values) => boolean): boolean {
    return list === undefined || (Array.isArray(list) && list.every((entry) => isObject(entry) && test(entry)));
}

function isOneOf(value: unknown, allowed: readonly string[]): boolean {
    return typeof value === 'string' && allowed.includes(value);
}

function isContent(content: unknown): boolean {
    return typeof content === 'string' || isListOf(content, isBlock);
}

function isBlock(block: Values): boolean {
    if (!isOneOf(block.type, BLOCK_TYPES)) {
        return false;
    }

    if (block.type === 'image' || block.type === 'document') {
        return isObject(block.source) && isOneOf(block.source.type, SOURCE_TYPES);
    }

    return block.type !== 'tool_result' || isContent(block.content);
}

/** A tool the client executes: a server tool (web search, code execution, ...) has a dated type. */
function isClientTool({ type }: Values): boolean {
    return type === undefined || type === 'custom';
}

function isContextManagement(value: unknown): boolean {
    return value === undefined || (
        isObject(value) &&
        hasOnly(value, ['edits']) &&
        isListOf(value.edits, ({ type }) => typeof type === 'string' && type.startsWith(CONTEXT_EDIT_PREFIX))
    );
}

/**
 * Checks a request body against allowlists: what they do not name is
 * refused, since a new field of the vendor's API could reach the operator's
 * resources or spend beyond the tokens counted.
 */
export function checkRequest(path: string, bytes: Uint8Array, models: readonly string[]): RequestCheck {
    let body: unknown;

    try {
        body = JSON.parse(Buffer.from(bytes).toString());
    } catch {
        return { problem: 'The request body is no JSON.' };
    }

    if (!isObject(body) || !hasOnly(body, BODY_KEYS)) {
        return { problem: 'The request has a field the gateway does not allow.' };
    }

    if (typeof body.model !== 'string' || !models.includes(body.model)) {
        return { problem: 'The run token does not allow this model.' };
    }

    if (!isListOf(body.tools, isClientTool)) {
        return { problem: 'The gateway allows tools the client executes only.' };
    }

    if (!isContextManagement(body.context_management)) {
        return { problem: 'The gateway allows context edits that clear content only.' };
    }

    if (
        !Array.isArray(body.messages) ||
        !isListOf(body.messages, (message) => hasOnly(message, MESSAGE_KEYS) && isContent(message.content)) ||
        !isContent(body.system)
    ) {
        return { problem: 'The request has content the gateway does not allow.' };
    }

    const isCount = path === COUNT_TOKENS_PATH;
    const maxTokens = isCount ? 0 : body.max_tokens;

    if (typeof maxTokens !== 'number' || !Number.isSafeInteger(maxTokens) || maxTokens < (isCount ? 0 : 1)) {
        return { problem: 'The request needs max_tokens.' };
    }

    // sent as it was read: of a duplicate key the vendor could read the other value
    return { body: JSON.stringify(body), maxTokens };
}

function pickHeaders(headers: Headers, names: readonly string[]): Headers {
    return new Headers(names.flatMap((name) => {
        const value = headers.get(name);

        return value === null ? [] : [[name, value] as [string, string]];
    }));
}

export function toUpstreamHeaders(headers: Headers): Headers {
    const picked = pickHeaders(headers, REQUEST_HEADERS);
    const betas = (headers.get('anthropic-beta') ?? '').split(',')
        .map((beta) => beta.trim())
        .filter((beta) => BETAS.includes(beta));

    if (betas.length > 0) {
        picked.set('anthropic-beta', betas.join(','));
    }

    return picked;
}

export function toClientHeaders(headers: Headers): Record<string, string> {
    return Object.fromEntries(pickHeaders(headers, RESPONSE_HEADERS));
}
