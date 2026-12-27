/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { MemoryEntityRepository } from '@repoly/memory';

/** One transaction of the registry, as a repository's `bind()` gets it. */
export type MemoryTransaction = {
    /** The repository repoly bound to the transaction: others join through it. */
    rows: MemoryEntityRepository<any>;
    /** What a rollback undoes outside the rows. */
    undo: (() => void)[];
    /** Rejected with the error of the first refused write. */
    aborted: PromiseWithResolvers<never>;
    ended?: boolean;
    rolledBack?: boolean;
};
