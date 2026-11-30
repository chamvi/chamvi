/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { BadRequestError, RequestEntityTooLargeError, UnsupportedMediaTypeError } from '@chamvi/errors';
import { assertRequestContentType, isError, matchMediaType } from 'routup';
import type { IAppEvent } from 'routup';
import { JSON_MEDIA_TYPES } from '../constants.ts';
import type { ReadRequestBodyOptions } from '../types.ts';

/** `application/json` or an `application/*+json` media type, parameters ignored; false for a malformed header. */
export function isJsonMediaType(contentType: string | null): boolean {
    if (!contentType) {
        return false;
    }

    return JSON_MEDIA_TYPES.some((pattern) => matchMediaType(contentType, pattern));
}

function bodyTooLarge(limit: number): RequestEntityTooLargeError {
    return new RequestEntityTooLargeError({ message: `The request body exceeds ${limit} bytes.` });
}

/**
 * The request's Content-Type must be one of `mediaTypes` (routup's check,
 * `application/*+json` matches every `application/<x>+json`): 400 for a
 * malformed header, 415 for a missing or another one, as chamvi errors.
 */
export function assertRequestMediaType(event: IAppEvent, mediaTypes: readonly string[]): void {
    try {
        assertRequestContentType(event, [...mediaTypes]);
    } catch (error) {
        if (isError(error)) {
            throw error.status === 400 ?
                new BadRequestError({ message: error.message }) :
                new UnsupportedMediaTypeError({ message: error.message });
        }

        throw error;
    }
}

/**
 * Discards the rest of a refused body, at most `max` bytes, so a keep-alive
 * connection can serve the next request; false when the body is longer
 * (or the read fails) and the connection must close instead.
 */
async function drainRefusedBody(reader: ReadableStreamDefaultReader<Uint8Array>, max: number): Promise<boolean> {
    let size = 0;

    try {
        for (;;) {
            const { done, value } = await reader.read();

            if (done) {
                return true;
            }

            size += value.byteLength;

            if (size > max) {
                await reader.cancel().catch(() => {});

                return false;
            }
        }
    } catch {
        return false;
    }
}

/**
 * Answers with `connection: close`: a refused body left unread would stall
 * the next request on a keep-alive connection.
 */
function closeAfterResponse(event: IAppEvent): void {
    event.response.headers.set('connection', 'close');
}

/**
 * Reads at most `limit` bytes. With `mediaTypes`, the first non-empty chunk
 * checks the Content-Type against them (assertRequestMediaType); without,
 * any type is read. A refused body is drained (at most `limit` more bytes),
 * else the connection closes after the answer.
 */
export async function readBodyBytes(event: IAppEvent, limit: number, mediaTypes?: readonly string[]): Promise<Uint8Array<ArrayBuffer>> {
    const { body } = event.request;

    if (!body) {
        return new Uint8Array(0);
    }

    const reader = body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;

    for (;;) {
        const { done, value } = await reader.read();

        if (done) {
            break;
        }

        const first = size === 0;

        size += value.byteLength;

        try {
            if (first && size > 0 && mediaTypes) {
                assertRequestMediaType(event, mediaTypes);
            }

            if (size > limit) {
                throw bodyTooLarge(limit);
            }
        } catch (error) {
            if (!await drainRefusedBody(reader, limit)) {
                closeAfterResponse(event);
            }

            throw error;
        }

        chunks.push(value);
    }

    return concatChunks(chunks, size);
}

function concatChunks(chunks: readonly Uint8Array[], size: number): Uint8Array<ArrayBuffer> {
    const bytes = new Uint8Array(size);
    let offset = 0;

    for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
    }

    return bytes;
}

/**
 * Reads a channel request's body of at most `limit` bytes: a
 * `content-length` above it is refused unread, a body without one is read
 * until it passes the limit. A refusal is a RequestEntityTooLargeError (413);
 * the channel mount then closes the connection. Media-type checks stay with
 * the caller.
 */
export async function readRequestBody(request: Request, options: ReadRequestBodyOptions): Promise<Uint8Array<ArrayBuffer>> {
    const { limit } = options;
    const length = request.headers.get('content-length');

    if (length !== null && /^\d+$/.test(length) && Number(length) > limit) {
        throw bodyTooLarge(limit);
    }

    if (!request.body) {
        return new Uint8Array(0);
    }

    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;

    try {
        for (;;) {
            const { done, value } = await reader.read();

            if (done) {
                break;
            }

            size += value.byteLength;

            if (size > limit) {
                throw bodyTooLarge(limit);
            }

            chunks.push(value);
        }
    } catch (error) {
        await reader.cancel().catch(() => {});

        throw error;
    } finally {
        reader.releaseLock();
    }

    return concatChunks(chunks, size);
}

/**
 * 413 when `content-length` already exceeds `limit`; the body is left
 * unread, which the server discards itself.
 */
export function assertContentLength(event: IAppEvent, limit: number): void {
    const length = Number(event.request.headers.get('content-length'));

    if (Number.isFinite(length) && length > limit) {
        throw bodyTooLarge(limit);
    }
}

/**
 * Reads a JSON body of at most `limit` bytes: `undefined` when empty, 413
 * when too large, 415 for a missing or another media type, 400 for a
 * malformed Content-Type or an unparsable body. The body middleware calls it
 * after authentication.
 */
export async function readJsonBody(event: IAppEvent, limit: number): Promise<unknown> {
    assertContentLength(event, limit);

    const bytes = await readBodyBytes(event, limit, JSON_MEDIA_TYPES);

    if (bytes.byteLength === 0) {
        return undefined;
    }

    try {
        return JSON.parse(new TextDecoder().decode(bytes));
    } catch {
        throw new BadRequestError({ message: 'The request body is not valid JSON.' });
    }
}
