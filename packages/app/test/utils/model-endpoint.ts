/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { createServer } from 'node:http';
import type { IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';

export type ModelEndpointRequest = {
    path: string;
    headers: IncomingHttpHeaders;
    model?: string;
};

export type ModelEndpoint = {
    /** The base URL of an `openai-compatible` provider. */
    url: string;
    requests: ModelEndpointRequest[];
    /** The status of the next answers; default 200. */
    status: number;
    /** Whether a refusal repeats the credentials it got. */
    echo?: boolean;
    /** Set: every request is redirected there. */
    redirect?: string;
    close(): Promise<void>;
};

/** A local OpenAI-compatible endpoint that answers every call with the text `from <model>`. */
export async function startModelEndpoint(): Promise<ModelEndpoint> {
    const server = createServer((request, response) => {
        const chunks: Buffer[] = [];

        request.on('data', (chunk: Buffer) => {
            chunks.push(chunk);
        });
        request.on('end', () => {
            const body = chunks.length > 0 ? JSON.parse(Buffer.concat(chunks).toString()) as { model: string } : undefined;

            endpoint.requests.push({
                path: request.url!,
                headers: request.headers,
                ...(body && { model: body.model }),
            });

            if (endpoint.redirect) {
                response.writeHead(307, { location: endpoint.redirect }).end();

                return;
            }

            if (endpoint.status !== 200) {
                const { authorization, 'x-auth': header } = request.headers;

                response.writeHead(endpoint.status, { 'content-type': 'application/json' })
                    .end(JSON.stringify({ error: { message: endpoint.echo ? `refused ${authorization} ${header}` : 'refused' } }));

                return;
            }

            if (!body) {
                response.writeHead(200, { 'content-type': 'application/json' }).end('{"data":[]}');

                return;
            }

            const chunk = (choice: object) => `data: ${JSON.stringify({
                id: '1',
                object: 'chat.completion.chunk',
                created: 0,
                model: body.model,
                choices: [{ index: 0, ...choice }],
                usage: {
                    prompt_tokens: 1, 
                    completion_tokens: 1, 
                    total_tokens: 2, 
                },
            })}\n\n`;

            response.writeHead(200, { 'content-type': 'text/event-stream' });
            response.write(chunk({ delta: { role: 'assistant', content: `from ${body.model}` } }));
            response.end(`${chunk({ delta: {}, finish_reason: 'stop' })}data: [DONE]\n\n`);
        });
    });

    await new Promise<void>((resolve) => {
        server.listen(0, '127.0.0.1', resolve);
    });

    const endpoint: ModelEndpoint = {
        url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`,
        requests: [],
        status: 200,
        close: () => new Promise((resolve) => {
            server.close(() => resolve());
            server.closeAllConnections();
        }),
    };

    return endpoint;
}
