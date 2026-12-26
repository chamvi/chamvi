/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { isDeclaredConnectionDeleted } from './declared.ts';
import type { IConnectionTypeProvider } from '../../types.ts';
import type { ConnectionConfigServiceContext } from '../types.ts';
import type { ConnectionTarget } from './types.ts';

/** Whether the last start loaded `name`: the process holds it until a restart, whatever the store says now. */
export function isConnectionLoaded(ctx: ConnectionConfigServiceContext, name: string): boolean {
    return ctx.types().some((provider) => provider.connections().some((connection) => connection.name === name));
}

export async function findDeclaredTarget(ctx: ConnectionConfigServiceContext, name: string): Promise<ConnectionTarget | undefined> {
    for (const provider of ctx.types()) {
        const declared = provider.connections().find((connection) => connection.name === name);

        if (declared) {
            const row = declared.deletable ? await ctx.connectionService?.findOne(name) : undefined;

            return isDeclaredConnectionDeleted(declared, row, ctx.configs !== undefined) ?
                undefined :
                {
                    name,
                    definition: provider.definition,
                    declared,
                };
        }
    }

    return undefined;
}

export function findCreatableProvider(ctx: ConnectionConfigServiceContext, type: string): IConnectionTypeProvider | undefined {
    return ctx.types().find((provider) => provider.definition.type === type && provider.creatable());
}

/** The declared connection, else a stored account of a creatable type (created after the start). */
export async function findConnectionTarget(ctx: ConnectionConfigServiceContext, name: string): Promise<ConnectionTarget | undefined> {
    const declared = await findDeclaredTarget(ctx, name);

    if (declared) {
        return declared;
    }

    const row = ctx.configs ? await ctx.connectionService?.findOne(name) : undefined;
    const provider = row && findCreatableProvider(ctx, row.type);

    return provider ? { name, definition: provider.definition } : undefined;
}

/** The declared connections and the accounts created after the start, whoever may read them. */
export async function listConnectionTargets(ctx: ConnectionConfigServiceContext): Promise<ConnectionTarget[]> {
    const hasStore = ctx.configs !== undefined;
    const targets: ConnectionTarget[] = [];
    const declaredNames = new Set<string>();
    const rows = hasStore && ctx.types().length > 0 ? await ctx.connectionService?.find() ?? [] : [];
    const rowsByName = new Map(rows.map((row) => [row.name, row]));

    for (const provider of ctx.types()) {
        for (const declared of provider.connections()) {
            if (isDeclaredConnectionDeleted(declared, rowsByName.get(declared.name), hasStore)) {
                continue;
            }

            declaredNames.add(declared.name);
            targets.push({
                name: declared.name,
                definition: provider.definition,
                declared,
            });
        }
    }

    for (const row of rows) {
        const provider = !declaredNames.has(row.name) && findCreatableProvider(ctx, row.type);

        if (provider) {
            targets.push({ name: row.name, definition: provider.definition });
        }
    }

    return targets;
}

export function isConnectionEditable(target: ConnectionTarget, hasStore: boolean): boolean {
    return hasStore && (target.declared?.editable ?? true);
}

export function isConnectionDeletable(target: ConnectionTarget, hasStore: boolean): boolean {
    return hasStore && (target.declared?.deletable ?? target.definition.multiple);
}
