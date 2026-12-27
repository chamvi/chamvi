/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { Principal } from '../../auth/types.ts';

/** The identity the MCP extensions bind to: `kind` and `id`, never the SDK's default (the client id alone). */
export function toPrincipalKey(principal: Pick<Principal, 'kind' | 'id'>): string {
    return JSON.stringify([principal.kind, principal.id]);
}
