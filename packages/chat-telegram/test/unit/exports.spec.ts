/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { describe, expect, it } from 'vitest';
import * as pkg from '@chamvi/chat-telegram';

describe('public api', () => {
    it('exports exactly the Telegram surface', () => {
        expect(Object.keys(pkg).sort()).toEqual([
            'TELEGRAM_ADAPTER_NAME',
            'TELEGRAM_API_URL',
            'TELEGRAM_AUTH_ERROR_CODE',
            'TELEGRAM_CONNECTION_ERROR_CODE',
            'TELEGRAM_FILE_MAX_BYTES',
            'TELEGRAM_POLL_LOCK_PREFIX',
            'TELEGRAM_POLL_LOCK_TTL_MS',
            'TELEGRAM_RECONNECT',
            'TELEGRAM_SHUTDOWN_TIMEOUT_MS',
            'TELEGRAM_TEXT_MAX_CHARS',
            'createTelegramChat',
        ]);
        expect(pkg.TELEGRAM_API_URL).toBe('https://api.telegram.org');
    });

    it.each([
        'TelegramRequestError',
        'createTelegramApi',
        'createTelegramConnection',
        'identityOf',
        'isAllowed',
        'resolvePolicy',
        'verifyTelegramToken',
    ])('has no %s', (name) => {
        expect(pkg).not.toHaveProperty(name);
    });
});
