/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { Agent as HttpAgent, globalAgent, request as httpRequest } from 'node:http';
import type { AgentOptions, IncomingMessage } from 'node:http';
import { Agent as HttpsAgent, request as httpsRequest } from 'node:https';
import { isIP } from 'node:net';
import { Readable, pipeline } from 'node:stream';
import { constants, createBrotliDecompress, createGunzip } from 'node:zlib';
import { DestinationRefusedError } from '../errors/index.ts';
import { NULL_BODY_STATUSES, PINNED_IDLE_TIMEOUT_MS, REDIRECT_STATUSES } from './constants.ts';
import { pinnedLookup } from './lookup.ts';
import type { GuardedFetchOptions } from './types.ts';

/** `fetch`'s own defaults, for the headers a request does not set. */
const DEFAULT_HEADERS: Readonly<Record<string, string>> = {
    accept: '*/*',
    'accept-encoding': 'gzip, br',
    'accept-language': '*',
    'user-agent': 'node',
};

/** The proxy variables of the process, set under NODE_USE_ENV_PROXY only (Node's types leave an agent's `options` out). */
function processProxyEnv(): AgentOptions['proxyEnv'] {
    return (globalAgent as { options?: AgentOptions }).options?.proxyEnv;
}

/** The body as `fetch` hands it out: decoded from gzip and brotli, any other encoding as it came. */
function decodedBody(message: IncomingMessage): Readable {
    const encoding = message.headers['content-encoding']?.trim().toLowerCase();
    // a body cut off at its end still gives what it held, as with fetch
    const { Z_SYNC_FLUSH, BROTLI_OPERATION_FLUSH } = constants;

    if (encoding === 'gzip' || encoding === 'x-gzip') {
        // the reader sees the error on the decoder
        return pipeline(message, createGunzip({ flush: Z_SYNC_FLUSH, finishFlush: Z_SYNC_FLUSH }), () => undefined);
    }

    if (encoding === 'br') {
        return pipeline(
            message,
            createBrotliDecompress({ flush: BROTLI_OPERATION_FLUSH, finishFlush: BROTLI_OPERATION_FLUSH }),
            () => undefined,
        );
    }

    return message;
}

function toResponse(message: IncomingMessage, method: string, url: string): Response {
    const status = message.statusCode ?? 0;
    const headers = new Headers();

    for (let index = 0; index < message.rawHeaders.length; index += 2) {
        headers.append(message.rawHeaders[index]!, message.rawHeaders[index + 1]!);
    }

    const isBodiless = method === 'HEAD' || NULL_BODY_STATUSES.includes(status);

    if (isBodiless) {
        message.resume();
    }

    const response = new Response(isBodiless ? null : Readable.toWeb(decodedBody(message)) as ReadableStream, {
        status,
        statusText: message.statusMessage,
        headers,
    });

    // a constructed Response has none; Octokit and others read it
    Object.defineProperty(response, 'url', { value: url });

    return response;
}

/**
 * One request to `addresses` whatever the URL's name resolves to, over
 * node:http(s): `fetch` takes no lookup without undici's Agent, which Node
 * does not export. The name stays the `Host` and the TLS server name. A
 * socket is never shared or kept, so none opened elsewhere is reused. Follows
 * no redirect (`error` refuses one); the body is sent buffered.
 */
export function createPinnedFetch(addresses: readonly string[], options: GuardedFetchOptions = {}): typeof fetch {
    if (addresses.length === 0) {
        throw new DestinationRefusedError('unresolved');
    }

    return async (input, init) => {
        const request = new Request(input, init);
        const { method, signal } = request;
        const url = new URL(request.url);
        const body = request.body ? Buffer.from(await request.arrayBuffer()) : undefined;
        const headers = new Headers({ ...DEFAULT_HEADERS, ...Object.fromEntries(request.headers) });
        const isTls = url.protocol === 'https:';
        const agentOptions = { keepAlive: false, proxyEnv: options.proxyEnv ?? processProxyEnv() };

        url.hash = '';
        // node sets it from the URL
        headers.delete('host');

        if (body) {
            headers.set('content-length', String(body.length));
        }

        signal.throwIfAborted();

        return new Promise<Response>((resolve, reject) => {
            let message: IncomingMessage | undefined;
            const outgoing = (isTls ? httpsRequest : httpRequest)(url, {
                method,
                headers: Object.fromEntries(headers),
                agent: isTls ? new HttpsAgent(agentOptions) : new HttpAgent(agentOptions),
                lookup: pinnedLookup(addresses),
                timeout: PINNED_IDLE_TIMEOUT_MS,
                ...(isTls && isIP(url.hostname.replace(/^\[|\]$/g, '')) === 0 && { servername: url.hostname }),
            });
            const onAbort = () => {
                message?.destroy(signal.reason);
                outgoing.destroy(signal.reason);
            };
            const fail = (cause: unknown) => {
                outgoing.destroy();
                reject(signal.aborted ? signal.reason : new TypeError('fetch failed', { cause }));
            };

            signal.addEventListener('abort', onAbort, { once: true });
            outgoing.once('close', () => signal.removeEventListener('abort', onAbort));
            outgoing.on('error', fail);
            outgoing.once('timeout', () => fail(new TypeError('the connection was idle for too long')));
            outgoing.once('response', (answer) => {
                message = answer;
                // the reader of the body sees it; without a body nobody would
                answer.on('error', () => undefined);

                if (request.redirect === 'error' && REDIRECT_STATUSES.includes(answer.statusCode ?? 0)) {
                    fail(new TypeError('unexpected redirect'));

                    return;
                }

                try {
                    resolve(toResponse(answer, method, url.href));
                } catch (error) {
                    fail(error);
                }
            });
            outgoing.end(body);
        });
    };
}
