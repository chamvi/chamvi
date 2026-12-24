/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type {
    DeclareConnectionFlags,
    DeclaredConnection,
    LoadedConnectionRow,
    ResolvedConnection,
} from './types.ts';

/**
 * How a module's connection appears in the dashboard, with the revision and
 * generation of the stored row this process loaded. The caller adds the
 * `account` of a multi-instance type and a `test` of its own.
 */
export function declareConnection(
    name: string,
    resolved: ResolvedConnection,
    row: LoadedConnectionRow | undefined,
    flags: DeclareConnectionFlags,
): DeclaredConnection {
    return {
        name,
        editable: flags.editable,
        deletable: flags.deletable,
        resolved,
        ...(row && { loadedRevision: row.revision, loadedGeneration: row.id }),
    };
}
