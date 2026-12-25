/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { E2E_REFUSED_TOKEN } from './constants.ts';

function answerRefusal(status: number, description: string): Response {
    return Response.json({
        ok: false,
        error_code: status,
        description,
    }, { status });
}

/**
 * The Bot API as the demo's `fetch`, so no request leaves the machine: a bot
 * per token but the refused one, and long polls that end with their caller.
 */
export const demoBotApi: typeof fetch = async (target, init) => {
    const match = /^\/bot((\d+):[^/]+)\/(\w+)$/.exec(new URL(String(target)).pathname);

    if (!match) {
        return answerRefusal(404, 'Not Found');
    }

    const [, token, id, method] = match;

    if (token === E2E_REFUSED_TOKEN) {
        return answerRefusal(401, 'Unauthorized');
    }

    switch (method) {
        case 'getMe':
            return Response.json({
                ok: true,
                result: {
                    id: Number(id),
                    is_bot: true,
                    first_name: 'demo',
                    username: `demo_${id}_bot`,
                },
            });
        case 'getUpdates': {
            // a first start asks for the last update without waiting
            const payload = JSON.parse(String(init?.body)) as { timeout?: number };

            if (!payload.timeout) {
                return Response.json({ ok: true, result: [] });
            }

            return new Promise((_resolve, reject) => {
                init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true });
            });
        }
        default:
            return answerRefusal(404, 'Not Found: method not found');
    }
};
