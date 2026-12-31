/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
} from 'vitest';
import { startAnthropic } from '../../utils/anthropic.ts';
import type { FakeAnthropic } from '../../utils/anthropic.ts';
import { REQUEST, call, startGatewayApp } from '../../utils/app.ts';
import type { GatewayApp } from '../../utils/app.ts';

let fake: FakeAnthropic;
let app: GatewayApp;

beforeEach(async () => {
    fake = await startAnthropic();
    app = await startGatewayApp({ fake });
});

afterEach(async () => {
    await app.stop();
    await fake.close();
});

/** The status and the message `body` is answered with. */
async function send(body: unknown): Promise<{ status: number; message?: string }> {
    let result: { status: number; message?: string } | undefined;

    await app.inRun(async (handle) => {
        const response = await call(handle, { body });
        const text = await response.text();

        result = {
            status: response.status,
            ...(response.status !== 200 && { message: (JSON.parse(text) as { error: { message: string } }).error.message }),
        };
    });

    return result!;
}

function user(...content: object[]) {
    return { ...REQUEST, messages: [{ role: 'user', content }] };
}

const FIELD = 'The request has a field the gateway does not allow.';
const CONTENT = 'The request has content the gateway does not allow.';
const TOOLS = 'The gateway allows tools the client executes only.';
const EDITS = 'The gateway allows context edits that clear content only.';
const MAX = 'The request needs max_tokens.';

describe('body rules', () => {
    it('let a request of Claude Code through unchanged', async () => {
        const body = {
            ...REQUEST,
            system: [{
                type: 'text',
                text: 'You are an agent.',
                cache_control: { type: 'ephemeral' },
            }],
            messages: [
                {
                    role: 'user',
                    content: [{ type: 'text', text: 'go' }, {
                        type: 'image',
                        source: {
                            type: 'base64',
                            media_type: 'image/png',
                            data: 'AA==',
                        },
                    }],
                },
                {
                    role: 'system',
                    content: [],
                    output_config: { effort: 'medium' },
                },
                {
                    role: 'assistant',
                    content: [{
                        type: 'thinking',
                        thinking: '',
                        signature: 's',
                    }, {
                        type: 'tool_use',
                        id: 't1',
                        name: 'Bash',
                        input: { command: 'ls', type: 'server' },
                    }],
                },
                {
                    role: 'user',
                    content: [{
                        type: 'tool_result',
                        tool_use_id: 't1',
                        content: [{
                            type: 'document',
                            source: {
                                type: 'text',
                                media_type: 'text/plain',
                                data: 'x',
                            },
                        }],
                    }],
                },
            ],
            tools: [{ name: 'Bash', input_schema: { type: 'object' } }, {
                type: 'custom',
                name: 'Read',
                input_schema: { type: 'object' },
            }],
            metadata: { user_id: 'x' },
            thinking: { type: 'adaptive' },
            context_management: { edits: [{ type: 'clear_thinking_20251015', keep: 'all' }] },
            output_config: { effort: 'medium' },
        };

        expect(await send(body)).toEqual({ status: 200 });
        expect(fake.requests[0]!.body).toEqual(body);
    });

    it.each([
        ['an MCP server', { ...REQUEST, mcp_servers: [] }, FIELD],
        ['a container', { ...REQUEST, container: 'c' }, FIELD],
        ['a service tier', { ...REQUEST, service_tier: 'priority' }, FIELD],
        ['a field of tomorrow', { ...REQUEST, brand_new: 1 }, FIELD],
        ['a __proto__ key', JSON.stringify(REQUEST).replace('{', '{"__proto__":{},'), FIELD],
        ['a list', [REQUEST], FIELD],
        ['web search', { ...REQUEST, tools: [{ type: 'web_search_20250305', name: 'web_search' }] }, TOOLS],
        ['tools that are no list', { ...REQUEST, tools: { type: 'web_search_20250305' } }, TOOLS],
        ['compaction', { ...REQUEST, context_management: { edits: [{ type: 'compact_20260112' }] } }, EDITS],
        ['an image the vendor fetches', user({ type: 'image', source: { type: 'url', url: 'http://10.0.0.1/' } }), CONTENT],
        ['a file of the operator', user({ type: 'document', source: { type: 'file', file_id: 'file_1' } }), CONTENT],
        ['one inside a tool result', user({ type: 'tool_result', content: [{ type: 'image', source: { type: 'file', file_id: 'file_1' } }] }), CONTENT],
        ['a block of a server tool', user({ type: 'server_tool_use', name: 'web_search' }), CONTENT],
        ['one in the system prompt', { ...REQUEST, system: [{ type: 'container_upload', file_id: 'file_1' }] }, CONTENT],
        ['an unknown field of a message', {
            ...REQUEST,
            messages: [{
                role: 'user',
                content: 'x',
                tools: [],
            }],
        }, CONTENT],
        ['a block type that is an object', user({ type: { toString: 1 } }), CONTENT],
        ['a block type that is a list', user({ type: ['image'], source: { type: 'url', url: 'http://10.0.0.1/' } }), CONTENT],
        ['a source type that is an object', user({ type: 'image', source: { type: { toString: 1 } } }), CONTENT],
        ['a source type that is a list', user({ type: 'image', source: { type: ['base64'] } }), CONTENT],
        ['an edit type that is an object', { ...REQUEST, context_management: { edits: [{ type: { toString: 1 } }] } }, EDITS],
        ['an edit type that is a list', { ...REQUEST, context_management: { edits: [{ type: ['clear_thinking_20251015'] }] } }, EDITS],
        ['no messages', { ...REQUEST, messages: undefined }, CONTENT],
        ['no max_tokens', { ...REQUEST, max_tokens: undefined }, MAX],
        ['a max_tokens that is no count', { ...REQUEST, max_tokens: -1 }, MAX],
        ['no JSON', '{', 'The request body is no JSON.'],
        ['more than 16 MiB', user({ type: 'text', text: 'x'.repeat(16 * 1024 * 1024) }), 'The request body cannot be read or is too large.'],
    ])('refuse %s with a 403', async (_, body, message) => {
        expect(await send(body)).toEqual({ status: 403, message });
        expect(fake.requests).toHaveLength(0);
    });
});
