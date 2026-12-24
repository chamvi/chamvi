/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { CHAT_REQUEST_ERROR_CODE } from '@chamvi/chat';
import { ChamviError } from '@chamvi/errors';
import type { TelegramRequestErrorOptions } from './types.ts';

/**
 * A Bot API request that failed. It has no `cause`: the token is part of the
 * request URL, and a fetch error may name that URL.
 */
export class TelegramRequestError extends ChamviError {
    readonly method: string;

    /** Undefined: no answer (a network failure), or nothing was sent. */
    readonly status: number | undefined;

    /** Telegram's `parameters.retry_after`: the seconds to wait before the next request. */
    readonly retryAfterSeconds: number | undefined;

    /** Telegram's `parameters.migrate_to_chat_id`: the supergroup the group became. */
    readonly migratedTo: string | undefined;

    constructor(options: TelegramRequestErrorOptions) {
        super({ message: options.message, code: options.code ?? CHAT_REQUEST_ERROR_CODE });
        this.method = options.method;
        this.status = options.status;
        this.retryAfterSeconds = options.retryAfterSeconds;
        this.migratedTo = options.migratedTo;
    }
}
