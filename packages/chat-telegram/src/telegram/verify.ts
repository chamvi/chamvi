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
import { TELEGRAM_API_URL, TELEGRAM_AUTH_ERROR_CODE } from './constants.ts';
import type { TelegramTokenVerifyOptions } from './types.ts';

/**
 * The statuses of a refused token: 401 for an unknown, revoked or malformed
 * one (tdlib/telegram-bot-api, ClientManager::send). (verify) The hosted API
 * is said to answer 404 for a malformed one; the documentation names neither.
 */
const TOKEN_REFUSED_STATUSES: readonly (number | undefined)[] = [401, 404];

function describeVerifyFailure(error: TelegramRequestError): string {
    if (error.code === TELEGRAM_AUTH_ERROR_CODE) {
        return error.message;
    }

    if (error.status === undefined) {
        return 'Telegram cannot be reached.';
    }

    return TOKEN_REFUSED_STATUSES.includes(error.status) ?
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
