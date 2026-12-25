/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

/** The bearer token of the demo app's only principal (`*`). */
export const E2E_TOKEN = 'e2e-token-0123456789';

/** The demo server's port; a running one is reused outside CI. */
export const E2E_PORT = 4179;

/** A bot the demo's Bot API knows. */
export const E2E_BOT_TOKEN = '1001:made-up-token-of-a-bot';

/** The bot the demo's second module, `support`, polls from its start. */
export const E2E_SUPPORT_TOKEN = '1002:made-up-token-of-support';

/** A token the demo's Bot API refuses. */
export const E2E_REFUSED_TOKEN = '1003:made-up-token-refused';
