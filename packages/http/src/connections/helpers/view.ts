/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { storedConnectionAccount } from '@chamvi/core';
import type { ConnectionTarget, IConnectionHandle, IConnectionTypeProvider } from '@chamvi/core';
import type { ConnectionTypeView, ConnectionView } from '@chamvi/core-kit';
import type { ConnectionConfigHttpServiceContext, ConnectionHttpServiceContext } from '../types.ts';

export function serializeConnection(handle: IConnectionHandle): ConnectionView {
    return {
        name: handle.name,
        type: handle.type,
        status: handle.status(),
    };
}

export function serializeType(ctx: Pick<ConnectionConfigHttpServiceContext, 'connectionConfigs'>, provider: IConnectionTypeProvider): ConnectionTypeView {
    const { definition } = provider;

    return {
        type: definition.type,
        label: definition.label,
        multiple: definition.multiple,
        creatable: ctx.connectionConfigs !== undefined && definition.multiple && provider.creatable(),
        testable: definition.test !== undefined,
        fields: definition.fields.map((field) => ({
            key: field.key,
            label: field.label,
            kind: field.kind,
            ...(field.required !== undefined && { required: field.required }),
            ...(field.description !== undefined && { description: field.description }),
            ...(field.options !== undefined && { options: field.options }),
            ...(field.multiline !== undefined && { multiline: field.multiline }),
            ...(field.bindsSecrets !== undefined && { bindsSecrets: field.bindsSecrets }),
        })),
    };
}

/** What a listing shows of a connection's configuration: read from the store, as the form does. */
export async function configurationOf(ctx: ConnectionHttpServiceContext, target: ConnectionTarget): Promise<Pick<ConnectionView, 'state' | 'missing' | 'reason' | 'editable' | 'deletable'>> {
    const {
        state,
        missing,
        reason,
        editable,
        deletable,
    } = await ctx.connectionConfig.describe(target);

    return {
        state,
        ...(missing && { missing }),
        ...(reason !== undefined && { reason }),
        editable,
        deletable,
    };
}

/**
 * The handles, the declared connections (a handle's status joins its
 * declaration) and the accounts created after the start, unfiltered.
 */
export async function listConnections(ctx: ConnectionHttpServiceContext): Promise<ConnectionView[]> {
    const views = new Map<string, ConnectionView>(ctx.connections().map((handle) => [handle.name, serializeConnection(handle)]));

    for (const target of await ctx.connectionConfig.getTargets()) {
        const {
            name, 
            definition, 
            declared, 
        } = target;
        const account = declared ? declared.account : storedConnectionAccount(definition.type, name);

        views.set(name, {
            ...(views.get(name) ?? {
                name,
                type: definition.type,
                status: 'disconnected',
                live: false,
            }),
            ...(account !== undefined && { account }),
            ...await configurationOf(ctx, target),
        });
    }

    return views.values().toArray();
}
