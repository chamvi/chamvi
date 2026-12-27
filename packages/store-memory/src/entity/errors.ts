/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { EntityConflictError, EntityDeadlockError, EntityRelationError } from '@chamvi/errors';
import type { MemoryEntityReference as RowReference } from '@repoly/memory';
import { isEntityConflictError, isEntityDeadlockError, isEntityRelationError } from 'repoly';
import type { MemoryEntityReference } from './types.ts';

/** The storage error of each repoly error: a transaction rejects with the error its call rejected with. */
const translated = new WeakMap<object, Error>();

/**
 * The reference as repoly declares it. Its errors name the relation only, so
 * the name carries both entity labels.
 */
export function toRowReference(entity: string, { field, entity: target }: MemoryEntityReference<any>): RowReference<any> {
    return {
        relation: JSON.stringify([entity, target, field]),
        properties: { [field]: 'id' },
        entity: target,
    };
}

/** The storage error of `@chamvi/errors` for an error of repoly, any other error as it is. */
export function toStorageError(error: unknown, entity: string): unknown {
    if (!Error.isError(error)) {
        return error;
    }

    let output = translated.get(error);

    if (output) {
        return output;
    }

    if (isEntityConflictError(error)) {
        output = new EntityConflictError({ entity });
    } else if (isEntityDeadlockError(error)) {
        output = new EntityDeadlockError({ entity });
    } else if (isEntityRelationError(error) && error.relation) {
        const [owner, relation] = JSON.parse(error.relation) as string[];

        output = new EntityRelationError({ entity: owner!, relation: relation! });
    } else {
        return error;
    }

    translated.set(error, output);

    return output;
}
