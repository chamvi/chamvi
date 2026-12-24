/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { CHAT_REQUEST_ERROR_CODE } from '@chamvi/chat';
import { ChamviError } from '@chamvi/errors';
import { isObject } from 'smob';
import { DISCORD_API_URL } from './constants.ts';

function failure(message: string): ChamviError {
    return new ChamviError({ message, code: CHAT_REQUEST_ERROR_CODE });
}

/**
 * Where only the status counts: releases the connection instead of leaving the body to the garbage collector.
 * Not awaited: a cancel stays pending while a clone of the response is unread.
 */
function releaseBody(response: Response): void {
    response.body?.cancel().catch(() => undefined);
}

/**
 * `GET {apiUrl}/users/@me` with the bot token and, with `applicationId`,
 * `GET {apiUrl}/applications/@me`, whose id must be that one. Bounded by
 * `signal`. The token is only in the header; a failure is a fixed sentence,
 * never Discord's text.
 */
export async function verifyDiscordToken(
    token: string,
    options: {
        signal: AbortSignal;
        applicationId?: string;
        apiUrl?: string;
        fetch?: typeof fetch;
    },
): Promise<void> {
    const { applicationId, signal } = options;
    const base = (options.apiUrl ?? DISCORD_API_URL).replace(/\/+$/, '');
    const send = options.fetch ?? fetch;

    /** What `read` makes of an accepted answer; reaching Discord and reading its body fail alike. */
    const request = async <T>(path: string, read: (response: Response) => Promise<T>): Promise<T> => {
        signal.throwIfAborted();

        let response: Response;

        try {
            response = await send(`${base}${path}`, { headers: { authorization: `Bot ${token}` }, signal });

            if (response.ok) {
                return await read(response);
            }
        } catch {
            signal.throwIfAborted();

            throw failure('Discord cannot be reached.');
        }

        releaseBody(response);

        if (response.status === 401 || response.status === 403) {
            throw failure('Discord refused the bot token.');
        }

        throw failure(`Discord answered with status ${response.status}.`);
    };

    await request('/users/@me', async (response) => releaseBody(response));

    if (applicationId === undefined) {
        return;
    }

    const application: unknown = await request('/applications/@me', (response) => response.json());

    if (!isObject(application) || application.id !== applicationId) {
        throw failure('The application ID is not the one of this bot token.');
    }
}
