/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { createServer } from 'node:http';
import type { IncomingHttpHeaders, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

export type AnthropicRequest = {
    path: string;
    headers: IncomingHttpHeaders;
    body: Record<string, unknown>;
    /** Resolves once the connection of the request closed. */
    closed: Promise<void>;
};

export type FakeAnthropic = {
    /** The base URL of an `anthropic` provider. */
    url: string;
    requests: AnthropicRequest[];
    /** Answers the next requests; default a whole answer (streamed when asked for). */
    answer: (response: ServerResponse, request: AnthropicRequest) => void;
    close(): Promise<void>;
};

export const START_USAGE = {
    input_tokens: 10, 
    cache_creation_input_tokens: 20, 
    cache_read_input_tokens: 30, 
    output_tokens: 1, 
};

export function event(type: string, data: object): string {
    return `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
}

export const START = event('message_start', { message: { role: 'assistant', usage: START_USAGE } });
export const DELTA = event('content_block_delta', { index: 0, delta: { type: 'text_delta', text: 'hällo' } });
export const END = event('message_delta', { delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 7 } }) + event('message_stop', {});

export function answerWhole(response: ServerResponse, { path, body }: AnthropicRequest): void {
    if (path.endsWith('/count_tokens')) {
        response.writeHead(200, { 'content-type': 'application/json' }).end('{"input_tokens":5}');

        return;
    }

    if (body.stream) {
        response.writeHead(200, {
            'content-type': 'text/event-stream; charset=utf-8', 
            'request-id': 'req_1', 
            'x-internal': 'host-7', 
        });
        response.end(START + DELTA + END);

        return;
    }

    response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
        role: 'assistant',
        content: [{ type: 'text', text: 'hi' }],
        usage: { ...START_USAGE, output_tokens: 7 },
    }));
}

/** A local endpoint speaking as much of the Messages API as the gateway reads. */
export async function startAnthropic(): Promise<FakeAnthropic> {
    const server = createServer(async (request, response) => {
        const chunks: Buffer[] = [];

        for await (const chunk of request) {
            chunks.push(chunk as Buffer);
        }

        const entry: AnthropicRequest = {
            path: request.url!,
            headers: request.headers,
            body: JSON.parse(Buffer.concat(chunks).toString()) as Record<string, unknown>,
            closed: new Promise((resolve) => {
                response.once('close', resolve);
            }),
        };

        fake.requests.push(entry);
        fake.answer(response, entry);
    });

    await new Promise<void>((resolve) => {
        server.listen(0, '127.0.0.1', resolve);
    });

    const fake: FakeAnthropic = {
        url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`,
        requests: [],
        answer: answerWhole,
        close: () => new Promise((resolve) => {
            server.close(() => resolve());
            server.closeAllConnections();
        }),
    };

    return fake;
}
