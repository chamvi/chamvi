/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ValidationError } from '@chamvi/errors';
import { isObject } from 'smob';
import { TelegramRequestError } from '../errors/index.ts';
import { readTelegramBody } from './body.ts';
import { TELEGRAM_ANSWER_MAX_BYTES, TELEGRAM_AUTH_ERROR_CODE } from './constants.ts';
import { untilTelegramAborted } from './helpers.ts';
import type { ITelegramApi, TelegramApiOptions, TelegramFileDownload } from './types.ts';

/** The most characters of Telegram's description an error repeats. */
const DESCRIPTION_MAX_LENGTH = 200;

/** What an error calls a download, which has no method. */
const FILE_METHOD = 'file';

/** A bot token. It is part of the request path, so nothing that could change the URL passes. */
const TOKEN = /^\d+:[\w-]+$/;

/** A `file_path` of getFile: relative, plain segments. An absolute one (a local Bot API server) is refused. */
const FILE_PATH = /^[\w.-]+(?:\/[\w.-]+)*$/;

/** Whether `value` has the form of a bot token: the client sends nothing with another one. */
export function isTelegramToken(value: string): boolean {
    return TOKEN.test(value);
}

function assertTelegramFilePath(filePath: string): void {
    const isRelative = FILE_PATH.test(filePath) &&
        filePath.split('/').every((segment) => !(segment === '.' || segment === '..'));

    if (!isRelative) {
        throw new ValidationError('The Telegram file path is not a relative path; nothing was sent.');
    }
}

/** The description without the token (as sent or percent-encoded), redacted before the cut. */
function describeTelegramRefusal(description: string, token: string): string {
    const text = description
        .replaceAll(token, '[redacted]')
        .replaceAll(encodeURIComponent(token), '[redacted]');

    return text.length > DESCRIPTION_MAX_LENGTH ? `${text.slice(0, DESCRIPTION_MAX_LENGTH)}…` : text;
}

/** The announced length of a body. */
function readTelegramSize(response: Response): number | undefined {
    const length = response.headers.get('content-length');

    return length !== null && /^\d+$/.test(length) ? Number(length) : undefined;
}

/** The error of an answer that is not `ok`; `body` undefined: it was not JSON, or too large to read. */
function telegramRefusalOf(method: string, status: number, body: unknown, token: string): TelegramRequestError {
    const answer = isObject(body) ? body : {};
    const parameters = isObject(answer.parameters) ? answer.parameters : {};
    const { retry_after: retryAfter, migrate_to_chat_id: migratedTo } = parameters;
    const code = typeof answer.error_code === 'number' ? ` (code ${answer.error_code})` : '';
    const description = typeof answer.description === 'string' ?
        `: ${describeTelegramRefusal(answer.description, token)}` :
        '';

    return new TelegramRequestError({
        message: `Telegram answered ${method} with status ${status}${code}${description}`,
        method,
        status,
        ...(typeof retryAfter === 'number' && retryAfter > 0 ? { retryAfterSeconds: retryAfter } : {}),
        ...(Number.isSafeInteger(migratedTo) ? { migratedTo: String(migratedTo) } : {}),
    });
}

/**
 * The Bot API client. The token is part of every URL, so no error carries a
 * URL, a fetch error or a `cause`, a redirect is a failure, never followed,
 * and no Response (its `url`) leaves the client.
 */
export function createTelegramApi(options: TelegramApiOptions): ITelegramApi {
    return createTelegramClient(options, options.apiUrl.replace(/\/+$/, ''));
}

/** With `pin` every request is refused whose token is of another bot than the first one's. */
function createTelegramClient(options: TelegramApiOptions, base: string, pin?: { bot?: string }): ITelegramApi {
    const readToken = async (method: string, signal: AbortSignal): Promise<string> => {
        const refuse = (message: string) => new TelegramRequestError({
            message,
            method,
            code: TELEGRAM_AUTH_ERROR_CODE,
        });
        let token: string;

        signal.throwIfAborted();

        try {
            token = await untilTelegramAborted((async () => options.token())(), signal);
        } catch {
            signal.throwIfAborted();

            throw refuse('The Telegram bot token provider failed; nothing was sent.');
        }

        // the provider may have aborted it
        signal.throwIfAborted();

        if (typeof token !== 'string' || token.length === 0) {
            throw refuse('The Telegram bot token is empty; nothing was sent.');
        }

        if (!isTelegramToken(token)) {
            throw refuse('The Telegram bot token is malformed; nothing was sent.');
        }

        if (pin) {
            const [bot] = token.split(':');

            pin.bot ??= bot;

            if (bot !== pin.bot) {
                throw refuse('The Telegram bot token is of another bot; nothing was sent.');
            }
        }

        return token;
    };

    /** Reaching Telegram and reading its body fail alike: with the abort reason, else a fixed sentence. */
    const exchange = async <T>(method: string, signal: AbortSignal, work: () => Promise<T>): Promise<T> => {
        try {
            // a fetch that ignores the signal is waited for: every caller has its bound, and the poll no second request meanwhile
            return await work();
        } catch {
            signal.throwIfAborted();

            throw new TelegramRequestError({
                message: `The Telegram request ${method} failed before an answer.`,
                method,
            });
        }
    };

    return {
        pinned: () => createTelegramClient(options, base, {}),
        async call<T>(method: string, payload: Record<string, unknown> | undefined, signal: AbortSignal): Promise<T> {
            // outside of exchange(): a payload that is no JSON is a programming error, not a failed request
            const requestBody = JSON.stringify(payload ?? {});
            const token = await readToken(method, signal);
            const { status, bytes } = await exchange(method, signal, async () => {
                const response = await options.fetch(`${base}/bot${token}/${method}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: requestBody,
                    redirect: 'error',
                    signal,
                });

                return {
                    status: response.status,
                    bytes: await readTelegramBody(response.body, TELEGRAM_ANSWER_MAX_BYTES, signal),
                };
            });
            let body: unknown;

            try {
                body = bytes && JSON.parse(new TextDecoder().decode(bytes));
            } catch {
                // not the Bot API's envelope: the status alone names the refusal
            }

            if (status < 200 || status > 299 || !isObject(body) || body.ok !== true) {
                throw telegramRefusalOf(method, status, body, token);
            }

            return body.result as T;
        },
        async file(filePath: string, signal: AbortSignal): Promise<TelegramFileDownload> {
            assertTelegramFilePath(filePath);

            const token = await readToken(FILE_METHOD, signal);
            const response = await exchange(FILE_METHOD, signal, () => options.fetch(`${base}/file/bot${token}/${filePath}`, {
                redirect: 'error',
                signal,
            }));

            if (!response.ok) {
                // only the status counts; not awaited, a cancel may stay pending
                response.body?.cancel().catch(() => undefined);

                throw telegramRefusalOf(FILE_METHOD, response.status, undefined, token);
            }

            const { body } = response;

            return {
                size: readTelegramSize(response),
                read: async ({ maxBytes, signal: readSignal }) => {
                    const bounded = AbortSignal.any([signal, readSignal]);
                    const bytes = await exchange(FILE_METHOD, bounded, () => readTelegramBody(body, maxBytes, bounded));

                    if (!bytes) {
                        throw new TelegramRequestError({
                            message: `The Telegram file is larger than ${maxBytes} bytes.`,
                            method: FILE_METHOD,
                            status: response.status,
                        });
                    }

                    return bytes;
                },
                cancel: () => {
                    body?.cancel().catch(() => undefined);
                },
            };
        },
    };
}
