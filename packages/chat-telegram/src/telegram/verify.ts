/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { CHAT_REQUEST_ERROR_CODE } from '@chamvi/chat';
import { ChamviError } from '@chamvi/errors';
import { TelegramRequestError } from '../errors/index.ts';
import { createTelegramApi } from './api.ts';
import { TELEGRAM_API_URL, TELEGRAM_AUTH_ERROR_CODE, TELEGRAM_TOKEN_REFUSED_STATUSES } from './constants.ts';
import type { TelegramTokenVerifyOptions } from './types.ts';

function describeVerifyFailure(error: TelegramRequestError): string {
    if (error.code === TELEGRAM_AUTH_ERROR_CODE) {
        return error.message;
    }

    if (error.status === undefined) {
        return 'Telegram cannot be reached.';
    }

    return TELEGRAM_TOKEN_REFUSED_STATUSES.includes(error.status) ?
        'Telegram refused the bot token.' :
        `Telegram answered with status ${error.status}.`;
}

/**
 * Calls `getMe` with the bot token, bounded by `signal`. A failure is a fixed
 * sentence, never Telegram's text or the token.
 */
export async function verifyTelegramToken(token: string, options: TelegramTokenVerifyOptions): Promise<void> {
    const api = createTelegramApi({
        apiUrl: options.apiUrl ?? TELEGRAM_API_URL,
        token: async () => token,
        fetch: options.fetch ?? fetch,
    });

    try {
        await api.call('getMe', undefined, options.signal);
    } catch (error) {
        if (error instanceof TelegramRequestError) {
            throw new ChamviError({ message: describeVerifyFailure(error), code: CHAT_REQUEST_ERROR_CODE });
        }

        throw error;
    }
}
