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
import { Duplex, Readable, pipeline } from 'node:stream';
import {
    constants,
    createBrotliDecompress,
    createGunzip,
    createInflate,
    createInflateRaw,
    createZstdDecompress,
} from 'node:zlib';
import type { Inflate, InflateRaw } from 'node:zlib';
import { DestinationRefusedError } from '../errors/index.ts';
import {
    MAX_CONTENT_CODINGS,
    NULL_BODY_STATUSES,
    PINNED_IDLE_TIMEOUT_MS,
    REDIRECT_STATUSES,
} from './constants.ts';
import { pinnedLookup } from './lookup.ts';
import type { GuardedFetchOptions } from './types.ts';

/** The proxy variables of the process, set under NODE_USE_ENV_PROXY only (Node's types leave an agent's `options` out). */
function processProxyEnv(): AgentOptions['proxyEnv'] {
    return (globalAgent as { options?: AgentOptions }).options?.proxyEnv;
}

/**
 * `deflate` as servers send it: with the zlib header the standard asks for,
 * or raw. The first byte tells. zlib is paused while the reader is behind, so
 * a small body that decodes to gigabytes is decoded only as far as it is read.
 */
function createDeflateDecoder(): Duplex {
    const options = { flush: constants.Z_SYNC_FLUSH, finishFlush: constants.Z_SYNC_FLUSH };
    let inflate: Inflate | InflateRaw | undefined;
    let isEnded = false;
    let waiting: (() => void) | undefined;
    const proceed = () => {
        const next = waiting;

        waiting = undefined;
        next?.();
    };

    return new Duplex({
        read() {
            inflate?.resume();
        },
        write(chunk: Buffer, _encoding, callback) {
            if (isEnded) {
                callback();

                return;
            }

            if (!inflate) {
                inflate = (chunk[0]! & 0x0F) === 0x08 ? createInflate(options) : createInflateRaw(options);
                inflate.on('data', (data) => {
                    if (!this.push(data)) {
                        inflate?.pause();
                    }
                });
                inflate.on('error', (error) => this.destroy(error));
                // zlib ends early, without answering the write, when bytes follow the compressed data
                inflate.once('end', () => {
                    isEnded = true;
                    this.push(null);
                    proceed();
                });
            }

            waiting = callback;
            inflate.write(chunk, proceed);
        },
        final(callback) {
            if (inflate) {
                inflate.end();
            } else {
                this.push(null);
            }

            callback();
        },
        destroy(error, callback) {
            inflate?.destroy();
            callback(error);
        },
    });
}

/** A decoder per content coding, lenient on a body cut off at its end, as `fetch` is. */
const DECODERS: Readonly<Record<string, () => Duplex>> = {
    gzip: () => createGunzip({ flush: constants.Z_SYNC_FLUSH, finishFlush: constants.Z_SYNC_FLUSH }),
    deflate: createDeflateDecoder,
    br: () => createBrotliDecompress({ flush: constants.BROTLI_OPERATION_FLUSH, finishFlush: constants.BROTLI_OPERATION_FLUSH }),
    zstd: () => createZstdDecompress({ flush: constants.ZSTD_e_continue, finishFlush: constants.ZSTD_e_end }),
};

/** `fetch`'s own defaults, for the headers a request does not set; every coding asked for is decoded. */
const DEFAULT_HEADERS: Readonly<Record<string, string>> = {
    accept: '*/*',
    'accept-encoding': Object.keys(DECODERS).join(', '),
    'accept-language': '*',
    'user-agent': 'node',
};

/**
 * The body as `fetch` hands it out: decoded from every coding of
 * `content-encoding`, the last applied first. With one it does not know (a
 * server that names a charset there) the body stays as it came.
 */
function decodedBody(message: IncomingMessage): Readable {
    const codings = (message.headers['content-encoding'] ?? '')
        .toLowerCase()
        .split(',')
        .map((coding) => coding.trim().replace(/^x-gzip$/, 'gzip'));

    if (codings.length > MAX_CONTENT_CODINGS) {
        throw new TypeError('too many content encodings');
    }

    const isDecodable = codings.every((coding) => Object.hasOwn(DECODERS, coding));

    if (!isDecodable) {
        return message;
    }

    const decoders = codings.reverse().map((coding) => DECODERS[coding]!());

    // the reader sees an error on the last decoder
    return pipeline([message, ...decoders], () => undefined) as unknown as Readable;
}

function toResponse(message: IncomingMessage, method: string, url: string): Response {
    const status = message.statusCode ?? 0;
    const headers = new Headers();

    for (let index = 0; index < message.rawHeaders.length; index += 2) {
        headers.append(message.rawHeaders[index]!, message.rawHeaders[index + 1]!);
    }

    // `fetch` answers any status, the constructor takes these only
    const isConstructible = status >= 200 && status <= 599;
    const isBodiless = method === 'HEAD' || NULL_BODY_STATUSES.includes(status);

    if (isBodiless) {
        message.resume();
    }

    const response = new Response(isBodiless ? null : Readable.toWeb(decodedBody(message)) as ReadableStream, {
        status: isConstructible ? status : 200,
        statusText: message.statusMessage,
        headers,
    });

    if (!isConstructible) {
        Object.defineProperties(response, { status: { value: status }, ok: { value: false } });
    }

    // a constructed Response has none; Octokit and others read it
    Object.defineProperty(response, 'url', { value: url });

    return response;
}

/** The body of `request`, read whole; `signal` ends the read of one that stalls and cancels its stream. */
export async function readRequestBody(request: Request, signal: AbortSignal): Promise<ArrayBuffer | undefined> {
    return request.body ?
        new Response(request.body.pipeThrough(new TransformStream(), { signal })).arrayBuffer() :
        undefined;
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
        const content = await readRequestBody(request, signal);
        const body = content && Buffer.from(content);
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
            outgoing.once('close', () => {
                signal.removeEventListener('abort', onAbort);
                // node reports neither a response nor an error for a 101 (it closes the socket); else this is settled
                reject(signal.aborted ? signal.reason : new TypeError('fetch failed', { cause: new TypeError('the connection closed without an answer') }));
            });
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
