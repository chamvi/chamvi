/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ConflictError } from '@chamvi/errors';
import { isDeclaredConnectionDeleted } from '../../declared.ts';
import type { ConnectionConfigView, ConnectionTypeDefinition, ConnectionValues } from '../../types.ts';
import type { ConnectionConfigServiceContext } from '../types.ts';
import type { ConnectionTarget } from './types.ts';

/** The values a test or a duplicate check sees: stored, with env and code winning. */
export function lockedConnectionValues(target: ConnectionTarget): ConnectionValues {
    const { declared } = target;

    if (!declared) {
        return {};
    }

    return Object.fromEntries(Object.entries(declared.resolved.values).filter(([key]) => {
        const kind = declared.resolved.sources[key]?.kind;

        return kind === 'env' || kind === 'code';
    }));
}

/** What a duplicate check compares: the stored settings, with env and code winning. */
export function connectionIdentityValues(target: ConnectionTarget, settings: ConnectionConfigView['settings'] | undefined): ConnectionValues {
    return { ...settings as ConnectionValues | undefined, ...lockedConnectionValues(target) };
}

/** Refuses `values` when another connection of the type has their identity; `self` is the account being edited. */
export async function assertConnectionUnique(
    ctx: ConnectionConfigServiceContext,
    definition: ConnectionTypeDefinition,
    values: ConnectionValues,
    self?: string,
): Promise<void> {
    if (!definition.uniqueId) {
        return;
    }

    const wanted = definition.uniqueId(values);
    const conflict = new ConflictError({ message: 'An account with the same identity already exists.' });
    const rows = await ctx.connectionService?.find() ?? [];
    const rowsByName = new Map(rows.map((row) => [row.name, row]));
    const declaredNames = new Set<string>();

    for (const candidate of ctx.types()) {
        if (candidate.definition.type !== definition.type) {
            continue;
        }

        for (const declared of candidate.connections()) {
            if (isDeclaredConnectionDeleted(declared, rowsByName.get(declared.name), ctx.configs !== undefined)) {
                continue;
            }

            declaredNames.add(declared.name);

            if (declared.name === self) {
                continue;
            }

            // a provider's list is the last start's: the store holds any edit since
            const stored = rowsByName.has(declared.name) ? await ctx.configs?.describe(declared.name) : undefined;
            const current = stored ?
                connectionIdentityValues({
                    name: declared.name,
                    definition,
                    declared,
                }, stored.settings) :
                declared.resolved.values;

            if (definition.uniqueId(current) === wanted) {
                throw conflict;
            }
        }
    }

    for (const row of rows) {
        if (row.type !== definition.type || declaredNames.has(row.name) || row.name === self) {
            continue;
        }

        const stored = await ctx.configs?.describe(row.name);

        if (stored && definition.uniqueId(stored.settings as ConnectionValues) === wanted) {
            throw conflict;
        }
    }
}
