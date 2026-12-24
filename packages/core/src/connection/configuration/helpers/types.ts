/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ConnectionTypeDefinition, DeclaredConnection } from '../../types.ts';

/**
 * What a configuration operation addresses: a declared connection, or a
 * stored account no process loaded yet. `declared` holds env and code secrets
 * in plaintext, so a target never leaves the service.
 */
export type ConnectionTarget = {
    name: string;
    definition: ConnectionTypeDefinition;
    declared?: DeclaredConnection;
};

/** The form a save or create turns into a store update. */
export type ConnectionFormInput = {
    settings?: Record<string, unknown>;
    /** The secrets to set. */
    set?: Record<string, unknown>;
    /** The names of the secrets to clear. */
    clear?: readonly string[];
};
