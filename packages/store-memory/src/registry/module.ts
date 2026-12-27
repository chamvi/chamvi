/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { MemoryStore } from '@repoly/memory';

/**
 * The rows, locks and references shared by the memory repositories of one
 * process: repoly's store, set to end a transaction with its first refused
 * write, as PostgreSQL does.
 */
export class MemoryRegistry extends MemoryStore {
    constructor() {
        super({ abortOnFailure: true });
    }
}
