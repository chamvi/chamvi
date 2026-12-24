/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

export type TelegramApiOptions = {
    /** The base of every request, e.g. TELEGRAM_API_URL. */
    apiUrl: string;
    /** Read per request; its error is never repeated, it could carry the token. */
    token: () => Promise<string>;
    fetch: typeof fetch;
};

/**
 * The Bot API over `fetch`: one request per call, no retry, no timer of its
 * own (the signal bounds it). A failure is a TelegramRequestError; an abort
 * rethrows the signal's reason.
 */
export interface ITelegramApi {
    /** `POST {apiUrl}/bot<token>/<method>` with a JSON body; resolves the answer's `result`. */
    call<T>(method: string, payload: Record<string, unknown> | undefined, signal: AbortSignal): Promise<T>;
    /** `GET {apiUrl}/file/bot<token>/<filePath>` without following a redirect; resolves the 2xx response, unread. */
    file(filePath: string, signal: AbortSignal): Promise<Response>;
}

export type TelegramTokenVerifyOptions = {
    signal: AbortSignal;
    /** Default TELEGRAM_API_URL. */
    apiUrl?: string;
    fetch?: typeof fetch;
};
