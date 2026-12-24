/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

// Tests never reach Telegram: a request to a Telegram host (a spec that passed
// no fake) is refused here. The message names the host only: the URL holds the token.
const TELEGRAM_HOST = /(^|\.)telegram\.org$/;
const originalFetch = fetch;

globalThis.fetch = (input, init) => {
    const { hostname } = new URL(input instanceof Request ? input.url : String(input));

    if (TELEGRAM_HOST.test(hostname)) {
        return Promise.reject(new Error(`A test reached ${hostname}; pass a fake.`));
    }

    return originalFetch(input, init);
};
