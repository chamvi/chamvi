/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

// Tests never reach WhatsApp: a request to a WhatsApp host (a default version
// lookup or media download a spec did not replace) is refused here.
const WHATSAPP_HOST = /(^|\.)whatsapp\.(com|net)$/;
const originalFetch = fetch;

globalThis.fetch = (input, init) => {
    const url = input instanceof Request ? input.url : String(input);

    if (WHATSAPP_HOST.test(new URL(url).hostname)) {
        return Promise.reject(new Error(`A test reached ${new URL(url).hostname}; pass a fake.`));
    }

    return originalFetch(input, init);
};
