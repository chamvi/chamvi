/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

/** How long a connection test may take: its server may never answer, and a caller may never go away. */
export const CONNECTION_TEST_TIMEOUT_MS = 30_000;

/** A test failure's message is cut to this; a provider's error text can be long. */
export const CONNECTION_TEST_MESSAGE_MAX_LENGTH = 500;
