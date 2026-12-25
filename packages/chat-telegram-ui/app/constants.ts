/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ConnectionTypeWire } from '@chamvi/http-kit';

/**
 * The accounts column's view of the type, before `GET /connection-types`
 * answered. One bot per module: nothing to add here.
 */
export const TELEGRAM_TYPE: ConnectionTypeWire = {
    type: 'telegram',
    label: 'Telegram bot',
    multiple: false,
    creatable: false,
    testable: false,
    fields: [],
};

/**
 * The permission the live status needs (`Permission.CONNECTION_WRITE` of
 * `@chamvi/access`, named here so the page bundles no access code).
 */
export const CONNECTION_WRITE = 'chamvi_connection_write';
